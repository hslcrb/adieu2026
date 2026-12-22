"""
Adieu 2026 · Santa & Rudolph Sleigh Atelier Model (Blender 4.0+ & standalone GLB generator)

Usage in Blender 4.0+:
    blender --background --factory-startup --python-exit-code 1 --python art/blender/sleigh.py

Usage standalone (without Blender, builds deterministic PBR glTF 2.0 binary directly):
    python3 art/blender/sleigh.py
"""

from __future__ import annotations
import json
import math
import os
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_GLB = ROOT / "public" / "atelier" / "models" / "sleigh.glb"

# ---------------------------------------------------------------------------
# Minimal pure-Python PBR glTF 2.0 (.glb) builder for deterministic web asset
# generation with clean named hierarchy matching the Blender scene graph.
# ---------------------------------------------------------------------------

def _box_mesh(sx: float, sy: float, sz: float, cx=0.0, cy=0.0, cz=0.0):
    hx, hy, hz = sx / 2.0, sy / 2.0, sz / 2.0
    faces = [
        ((0, 0, 1), [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]),
        ((0, 0, -1), [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)]),
        ((1, 0, 0), [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)]),
        ((-1, 0, 0), [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)]),
        ((0, 1, 0), [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)]),
        ((0, -1, 0), [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)]),
    ]
    pos, nrm, idx = [], [], []
    for n, verts in faces:
        base = len(pos) // 3
        for vx, vy, vz in verts:
            pos.extend([vx + cx, vy + cy, vz + cz])
            nrm.extend(n)
        idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return pos, nrm, idx


def _sphere_mesh(r: float, cx=0.0, cy=0.0, cz=0.0, rings=10, segs=14):
    pos, nrm, idx = [], [], []
    for i in range(rings + 1):
        v = i / rings
        phi = v * math.pi
        for j in range(segs + 1):
            u = j / segs
            theta = u * math.tau
            nx = math.sin(phi) * math.cos(theta)
            ny = math.cos(phi)
            nz = math.sin(phi) * math.sin(theta)
            pos.extend([cx + r * nx, cy + r * ny, cz + r * nz])
            nrm.extend([nx, ny, nz])
    stride = segs + 1
    for i in range(rings):
        for j in range(segs):
            a = i * stride + j
            b = a + stride
            idx.extend([a, b, a + 1, a + 1, b, b + 1])
    return pos, nrm, idx


def _cone_mesh(r: float, h: float, cx=0.0, cy=0.0, cz=0.0, segs=14):
    pos, nrm, idx = [], [], []
    apex_idx = 0
    pos.extend([cx, cy + h / 2.0, cz])
    nrm.extend([0.0, 1.0, 0.0])
    for j in range(segs):
        theta = (j / segs) * math.tau
        nx = math.cos(theta)
        nz = math.sin(theta)
        pos.extend([cx + r * nx, cy - h / 2.0, cz + r * nz])
        nrm.extend([nx, 0.35, nz])
    for j in range(segs):
        a = 1 + j
        b = 1 + (j + 1) % segs
        idx.extend([apex_idx, b, a])
    return pos, nrm, idx


def _merge(parts):
    pos, nrm, idx = [], [], []
    for p, n, ix in parts:
        base = len(pos) // 3
        pos.extend(p)
        nrm.extend(n)
        idx.extend([k + base for k in ix])
    return pos, nrm, idx


def build_standalone_glb(out_path: Path):
    materials = [
        {"name": "SleighCrimson", "pbrMetallicRoughness": {"baseColorFactor": [0.58, 0.11, 0.14, 1.0], "metallicFactor": 0.18, "roughnessFactor": 0.38}},
        {"name": "AntiqueGold", "pbrMetallicRoughness": {"baseColorFactor": [0.85, 0.67, 0.32, 1.0], "metallicFactor": 0.78, "roughnessFactor": 0.28}},
        {"name": "CreamFur", "pbrMetallicRoughness": {"baseColorFactor": [0.96, 0.93, 0.87, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.85}},
        {"name": "ReindeerCoat", "pbrMetallicRoughness": {"baseColorFactor": [0.44, 0.27, 0.17, 1.0], "metallicFactor": 0.04, "roughnessFactor": 0.72}},
        {"name": "AntlerWood", "pbrMetallicRoughness": {"baseColorFactor": [0.72, 0.62, 0.48, 1.0], "metallicFactor": 0.05, "roughnessFactor": 0.62}},
        {"name": "RudolphGlow", "pbrMetallicRoughness": {"baseColorFactor": [0.98, 0.16, 0.18, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.22}, "emissiveFactor": [1.0, 0.14, 0.12]},
        {"name": "GiftEmerald", "pbrMetallicRoughness": {"baseColorFactor": [0.14, 0.42, 0.34, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.45}},
        {"name": "ParchmentCream", "pbrMetallicRoughness": {"baseColorFactor": [0.98, 0.95, 0.88, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.65}},
        {"name": "LanternWarm", "pbrMetallicRoughness": {"baseColorFactor": [1.0, 0.86, 0.54, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.2}, "emissiveFactor": [1.0, 0.72, 0.28]},
    ]

    # Named scene nodes & their primitives (mat_index, geometry)
    node_specs = [
        (
            "Interactive_Sleigh",
            [0.0, 0.0, 0.0],
            [
                (0, _merge([
                    _box_mesh(1.65, 0.42, 0.92, -0.55, 0.32, 0.0),   # sleigh hull
                    _box_mesh(0.28, 0.55, 0.92, -1.32, 0.56, 0.0),   # curved backrest
                    _box_mesh(0.32, 0.34, 0.92, 0.28, 0.44, 0.0),    # front dash
                ])),
                (1, _merge([
                    _box_mesh(2.35, 0.07, 0.07, -0.45, 0.0, 0.44),   # right runner
                    _box_mesh(2.35, 0.07, 0.07, -0.45, 0.0, -0.44),  # left runner
                    _box_mesh(0.08, 0.24, 0.06, -1.0, 0.12, 0.44),   # runner struts
                    _box_mesh(0.08, 0.24, 0.06, -0.05, 0.12, 0.44),
                    _box_mesh(0.08, 0.24, 0.06, -1.0, 0.12, -0.44),
                    _box_mesh(0.08, 0.24, 0.06, -0.05, 0.12, -0.44),
                    _box_mesh(1.70, 0.06, 0.96, -0.55, 0.54, 0.0),   # gold trim rim
                    _box_mesh(1.55, 0.03, 0.03, 1.02, 0.48, 0.24),   # right rein
                    _box_mesh(1.55, 0.03, 0.03, 1.02, 0.48, -0.24),  # left rein
                ])),
                (8, _sphere_mesh(0.11, 0.44, 0.66, 0.0, 8, 10)),     # bow lantern
            ],
        ),
        (
            "Interactive_Santa",
            [-0.45, 0.66, 0.0],
            [
                (0, _merge([
                    _sphere_mesh(0.30, 0.0, 0.18, 0.0, 10, 12),      # crimson coat torso
                    _cone_mesh(0.18, 0.38, -0.03, 0.74, 0.0, 12),    # Santa hat
                ])),
                (2, _merge([
                    _sphere_mesh(0.19, 0.04, 0.46, 0.0, 10, 12),     # beard & face glow
                    _sphere_mesh(0.07, -0.06, 0.94, 0.0, 8, 10),     # hat pom-pom
                    _box_mesh(0.42, 0.09, 0.42, 0.0, 0.36, 0.0),     # fur collar
                ])),
            ],
        ),
        (
            "Interactive_GiftParcel",
            [-0.95, 0.68, 0.0],
            [
                (6, _box_mesh(0.44, 0.38, 0.44, 0.0, 0.0, 0.0)),     # gift box
                (1, _merge([
                    _box_mesh(0.47, 0.40, 0.08, 0.0, 0.0, 0.0),      # gold ribbon X
                    _box_mesh(0.08, 0.40, 0.47, 0.0, 0.0, 0.0),      # gold ribbon Z
                    _sphere_mesh(0.09, 0.0, 0.23, 0.0, 8, 10),       # ribbon bow
                ])),
            ],
        ),
        (
            "Interactive_Letter",
            [-0.92, 1.06, 0.18],
            [
                (7, _box_mesh(0.36, 0.24, 0.04, 0.0, 0.0, 0.0)),     # sealed envelope
                (0, _sphere_mesh(0.045, 0.0, 0.0, 0.025, 8, 10)),    # crimson wax seal
            ],
        ),
        (
            "Interactive_Rudolph",
            [1.95, 0.35, 0.0],
            [
                (3, _merge([
                    _box_mesh(0.88, 0.38, 0.36, 0.0, 0.22, 0.0),     # reindeer body
                    _box_mesh(0.24, 0.38, 0.24, 0.38, 0.50, 0.0),    # neck
                    _box_mesh(0.36, 0.22, 0.22, 0.54, 0.66, 0.0),    # head
                    _box_mesh(0.10, 0.42, 0.10, 0.28, -0.10, 0.13),  # front right leg
                    _box_mesh(0.10, 0.42, 0.10, 0.28, -0.10, -0.13), # front left leg
                    _box_mesh(0.10, 0.42, 0.10, -0.30, -0.10, 0.13), # back right leg
                    _box_mesh(0.10, 0.42, 0.10, -0.30, -0.10, -0.13),# back left leg
                ])),
                (1, _box_mesh(0.14, 0.42, 0.40, 0.22, 0.24, 0.0)),   # golden harness bell collar
                (4, _merge([
                    _box_mesh(0.05, 0.34, 0.05, 0.42, 0.92, 0.14),   # right antler stem
                    _box_mesh(0.18, 0.05, 0.05, 0.48, 1.00, 0.18),
                    _box_mesh(0.05, 0.34, 0.05, 0.42, 0.92, -0.14),  # left antler stem
                    _box_mesh(0.18, 0.05, 0.05, 0.48, 1.00, -0.18),
                ])),
            ],
        ),
        (
            "Rudolph_Nose",
            [2.72, 1.01, 0.0],
            [
                (5, _sphere_mesh(0.085, 0.0, 0.0, 0.0, 10, 12)),
            ],
        ),
    ]

    bin_chunks = bytearray()
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []

    def add_buffer(data: bytes, target: int) -> int:
        while len(bin_chunks) % 4:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(data)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        return bv_idx

    for name, trans, prims in node_specs:
        mesh_prims = []
        for mat_idx, (pos, nrm, idx) in prims:
            pos_bytes = struct.pack("<" + "f" * len(pos), *pos)
            nrm_bytes = struct.pack("<" + "f" * len(nrm), *nrm)
            idx_bytes = struct.pack("<" + "H" * len(idx), *idx)

            bv_pos = add_buffer(pos_bytes, 34962)
            bv_nrm = add_buffer(nrm_bytes, 34962)
            bv_idx = add_buffer(idx_bytes, 34963)

            xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
            acc_pos = len(accessors)
            accessors.append({
                "bufferView": bv_pos,
                "componentType": 5126,
                "count": len(pos) // 3,
                "type": "VEC3",
                "min": [min(xs), min(ys), min(zs)],
                "max": [max(xs), max(ys), max(zs)],
            })
            acc_nrm = len(accessors)
            accessors.append({
                "bufferView": bv_nrm,
                "componentType": 5126,
                "count": len(nrm) // 3,
                "type": "VEC3",
            })
            acc_idx = len(accessors)
            accessors.append({
                "bufferView": bv_idx,
                "componentType": 5123,
                "count": len(idx),
                "type": "SCALAR",
            })
            mesh_prims.append({
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm},
                "indices": acc_idx,
                "material": mat_idx,
            })

        mesh_idx = len(meshes)
        meshes.append({"name": name + "_Mesh", "primitives": mesh_prims})
        nodes.append({"name": name, "mesh": mesh_idx, "translation": trans})

    while len(bin_chunks) % 4:
        bin_chunks.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "Adieu 2026 Atelier Sleigh Builder"},
        "scene": 0,
        "scenes": [{"name": "SantaSleigh", "nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4:
        json_bytes += b" "

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_length))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
        f.write(bin_chunks)
    print(f"Wrote {out_path} ({total_length} bytes)")


if __name__ == "__main__":
    build_standalone_glb(OUT_GLB)
