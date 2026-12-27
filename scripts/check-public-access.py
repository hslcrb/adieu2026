"""Check the live site's public documents using Python's default HTTP client.

Run after deployment. This is an accessibility probe, not a search engine login
or an impersonation of a verified bot. No API credentials are required.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from xml.etree import ElementTree

SITE = "https://adieu2026.rhee.life"
SITEMAP = SITE + "/sitemap.xml"
PROVIDERS = ("google", "naver")


class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.canonical = None
        self.assets = {}

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "meta":
            self.meta[fields.get("name")] = fields.get("content", "")
        if tag == "link" and fields.get("rel") == "canonical":
            self.canonical = fields.get("href")
        if tag in ("link", "script"):
            url = fields.get("href") or fields.get("src") or ""
            if url.startswith(("/_next/static/", "/fonts/")):
                self.assets.setdefault(Path(url).suffix, url)


def fetch(path, method="GET"):
    try:
        with urlopen(Request(SITE + path, method=method), timeout=20) as response:
            if response.status != 200 or response.geturl() != SITE + path:
                raise RuntimeError(f"{path} unexpected status or redirect")
            if "noindex" in response.headers.get("X-Robots-Tag", "").lower():
                raise RuntimeError(f"{path} marked noindex")
            return response.read()
    except HTTPError as error:
        reason = " (Cloudflare 1010)" if b"1010" in error.read(200) else ""
        raise RuntimeError(f"{method} {path} returned HTTP {error.code}{reason}") from error


def main():
    robots = fetch("/robots.txt").decode()
    if "Sitemap: " + SITEMAP not in robots:
        raise RuntimeError("Sitemap absent from robots.txt")
    for prefix in ("api", "roll", "home", "result"):
        if f"Disallow: /{prefix}/" not in robots:
            raise RuntimeError(f"Missing robots exclusion for {prefix}")
    fetch("/sitemap.xml", "HEAD")
    locations = ElementTree.fromstring(fetch("/sitemap.xml")).findall("{*}url/{*}loc")
    expected = {SITE + "/"}.union(SITE + p for p in (
        "/help", "/security", "/security/math", "/terms", "/privacy", "/design-system",
        "/guides/review", "/guides/rolling-paper", "/guides/letters",
    ))
    if {loc.text for loc in locations} != expected or len(locations) != len(expected):
        raise RuntimeError("Unexpected public URLs in sitemap")
    for url in sorted(expected):
        path = url[len(SITE):]
        doc = Document()
        doc.feed(fetch(path).decode())
        if doc.canonical != url or "noindex" in doc.meta.get("robots", "").lower():
            raise RuntimeError(f"Invalid canonical or robots directive for {path}")
        if path == "/":
            for key in PROVIDERS:
                present = bool(doc.meta.get(key + "-site-verification"))
                print(key, "HTML tag present" if present else "HTML tag absent")
            for suffix in (".css", ".js", ".woff2"):
                fetch(doc.assets[suffix])
    for path in ("/llms.txt", "/year.webp", "/atelier/station.webp"):
        fetch(path)
    print(f"{len(expected)} public pages, robots, sitemap and sample assets accessible")


if __name__ == "__main__":
    main()
