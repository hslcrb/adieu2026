"""Regenerate the local UI subset with fonttools[woff]. Run at the repo root."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

font = TTFont("public/fonts/gov.woff2", recalcTimestamp=False)
chars = set(range(32, 127))
for base in ("app", "components", "lib"):
    for path in Path(base).rglob("*.ts*"):
        chars.update(map(ord, path.read_text(encoding="utf8")))

options = subset.Options()
options.name_IDs += [13, 14]
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=chars.intersection(font.getBestCmap()))
subsetter.subset(font)
# The original OFL reserves its family name. Keep the license and attribution.
names = font["name"]
for entry in names.names:
    if entry.nameID in (1, 3, 4, 6, 16, 25):
        entry.string = ("AdieuUI" if entry.nameID in (3, 6, 25) else "Adieu UI").encode(entry.getEncoding())
font.save("public/fonts/adieu-ui.woff2")

# Keep the first-view character set of the regular weight, plus new menu labels.
bold = TTFont("public/fonts/gowun-700.woff2", recalcTimestamp=False)
first = TTFont("public/fonts/gowun-first-400.woff2")
labels = set(map(ord, Path("components/Hero.tsx").read_text(encoding="utf8")))
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=set(first.getBestCmap()) | (labels & bold.getBestCmap().keys()))
subsetter.subset(bold)
bold.save("public/fonts/gowun-first-700.woff2")

# Handwritten messages contain arbitrary user input, so retain every glyph.
hand = TTFont("public/fonts/gaegu-400.ttf", recalcTimestamp=False)
hand.flavor = "woff2"
hand.save("public/fonts/gaegu-400.woff2")
