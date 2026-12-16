"""Render the web plates from the editable studio using Blender and FFmpeg."""
from pathlib import Path
import subprocess
import bpy

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / ".scratch" / "atelier"
WEB = ROOT / "public" / "atelier"
RAW.mkdir(exist_ok=True, parents=True)
WEB.mkdir(exist_ok=True, parents=True)


def render(name, percentage, samples):
    scene = bpy.data.scenes[name]
    scene.render.resolution_percentage = percentage
    scene.cycles.samples = samples
    png = RAW / (name + ".png")
    scene.render.filepath = str(png)
    result = bpy.ops.render.render(scene=scene.name, write_still=True)
    if "FINISHED" not in result:
        raise RuntimeError("Rendering failed for " + name)
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(png),
        "-q:v", "92", "-c:v", "libwebp", str(WEB / (name + ".webp")),
    ], check=True)


if __name__ == "__main__":
    for prop in ("mail", "house", "book"):
        render(prop, 100, 10)
    render("station", 90, 8)
