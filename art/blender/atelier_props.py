"""Craft artisan miniature 3D props for Adieu 2026 in Blender:
  1. Vintage mechanical typewriter (typewriter.blend + typewriter.glb)
  2. Windows 95 era vintage CRT workstation (computer.blend + computer.glb)
  3. Isometric cozy MiniRoom diorama (miniroom.blend + miniroom.glb)

All geometry, materials, bevels, and interactive pivot hierarchies are created
procedurally in Blender to match the handcrafted miniature studio aesthetic.

Run with:
  blender --background --factory-startup --python-exit-code 1 --python art/blender/atelier_props.py
"""
import math
from math import sin, cos, pi, radians as rad
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2]
ART_DIR = ROOT / 'art' / 'blender'
OUT_DIR = ROOT / 'public' / 'atelier' / 'models'
OUT_DIR.mkdir(parents=True, exist_ok=True)
TAU = 2 * pi

scene = None
group = None


def choose(obj, attr, desired):
    keys = obj.bl_rna.properties[attr].enum_items.keys()
    return next(k for k in keys if k.lower() == desired.lower())


def rgba(h):
    return tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)) + (1.0,)


def pigment(name, hexcode, rough=0.62, metal=0.0, emit=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bs = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = rgba(hexcode)
    mat.diffuse_color = c
    bs.inputs['Base Color'].default_value = c
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    if emit:
        if 'Emission Color' in bs.inputs:
            bs.inputs['Emission Color'].default_value = c
        elif 'Emission' in bs.inputs:
            bs.inputs['Emission'].default_value = c
        if 'Emission Strength' in bs.inputs:
            bs.inputs['Emission Strength'].default_value = emit
    return mat


def part(name, loc=(0, 0, 0), data=None, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    ob = bpy.data.objects.new(name, data)
    group.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    ob.rotation_euler = rot
    ob.scale = scale
    return ob


def geom(name, verts, faces, mat, smooth=False):
    g = bpy.data.meshes.new(name)
    g.from_pydata(verts, [], faces)
    g.update()
    if mat:
        g.materials.append(mat)
    if smooth:
        g.polygons.foreach_set('use_smooth', [True] * len(g.polygons))
    return g


def bevel(ob, r, seg=2):
    if r > 0:
        m = ob.modifiers.new('Soft cut', type='BEVEL')
        m.width = r
        m.segments = seg
    return ob


def box(name, loc, dims, mat, r=0.012, p=None, rot=(0, 0, 0)):
    a, b, c = [x * 0.5 for x in dims]
    v = [(i * a, j * b, k * c) for k in (-1, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    return bevel(part(name, loc, geom(name, v, f, mat), p, rot), r)


def turned(name, loc, profile, mat, p=None, n=24, rot=(0, 0, 0)):
    v = [(r * cos(TAU * j / n), r * sin(TAU * j / n), z) for r, z in profile for j in range(n)]
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
         for i in range(len(profile) - 1) for j in range(n)]
    f.extend([tuple(range(n - 1, -1, -1)), tuple(range(len(v) - n, len(v)))])
    return part(name, loc, geom(name, v, f, mat, True), p, rot)


def cyl(name, loc, r, h, mat, p=None, n=24, rot=(0, 0, 0)):
    a = min(0.012, r * 0.16, h * 0.16)
    return turned(name, loc, [(r - a, -h / 2), (r, -h / 2 + a), (r, h / 2 - a), (r - a, h / 2)], mat, p, n, rot)


def ball(name, loc, s, mat, p=None, n=14):
    h = max(6, n // 2 + 1)
    o = turned(name, loc, [(max(0.002, sin(pi * j / h)), -cos(pi * j / h)) for j in range(h + 1)], mat, p, n)
    o.scale = s if isinstance(s, tuple) else (s, s, s)
    return o


def wire(name, pts, w, mat, p=None, loop=False):
    curve = bpy.data.curves.new(name, type='CURVE')
    curve.dimensions = choose(curve, 'dimensions', '3D')
    curve.bevel_depth = w
    curve.bevel_resolution = 2
    sp = curve.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for po, v in zip(sp.points, pts):
        po.co = (*v, 1)
    sp.use_cyclic_u = loop
    curve.materials.append(mat)
    return part(name, (0, 0, 0), curve, p)


def label(text, loc, size, mat, p, rot=(pi / 2, 0, 0)):
    d = bpy.data.curves.new(text, type='FONT')
    d.align_x = choose(d, 'align_x', 'CENTER')
    d.align_y = choose(d, 'align_y', 'CENTER')
    d.body = text
    d.size = size
    d.space_character = 1.12
    d.extrude = 0.004
    d.bevel_depth = 0.001
    d.resolution_u = 4
    d.materials.append(mat)
    return part(text, loc, d, p, rot)


def uv_quad(name, loc, w, h, mat, p=None, rot=(0, 0, 0)):
    hw, hh = w * 0.5, h * 0.5
    v = [(-hw, 0, -hh), (hw, 0, -hh), (hw, 0, hh), (-hw, 0, hh)]
    f = [(0, 1, 2, 3)]
    mesh = geom(name, v, f, mat, False)
    uv = mesh.uv_layers.new(name='UVMap')
    coords = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for loop_idx, uv_co in enumerate(coords):
        uv.data[loop_idx].uv = uv_co
    return part(name, loc, mesh, p, rot)


def new_scene(name):
    global scene, group
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = name
    group = scene.collection
    return scene


def merge_group(root_obj, preserve_children=()):
    preserve = set(preserve_children)

    def collect(obj, out):
        for ch in list(obj.children):
            if ch in preserve:
                continue
            collect(ch, out)
            if ch.type in ('MESH', 'CURVE', 'FONT'):
                out.append(ch)

    targets = []
    collect(root_obj, targets)
    if not targets:
        return
    bpy.ops.object.select_all(action='DESELECT')
    meshes = []
    for ob in targets:
        if ob.type in ('CURVE', 'FONT'):
            bpy.context.view_layer.objects.active = ob
            ob.select_set(True)
            bpy.ops.object.convert(target='MESH')
            ob.select_set(False)
            meshes.append(bpy.context.view_layer.objects.active)
        elif ob.type == 'MESH':
            if ob.modifiers:
                ob.data = ob.data.copy()
                bpy.context.view_layer.objects.active = ob
                for mod in list(ob.modifiers):
                    try:
                        bpy.ops.object.modifier_apply(modifier=mod.name)
                    except Exception:
                        pass
            meshes.append(ob)

    for ob in meshes:
        if ob.data and ob.data.users > 1:
            ob.data = ob.data.copy()

    if meshes:
        bpy.context.view_layer.update()
        target_mesh = bpy.data.meshes.new(root_obj.name + '_Mesh')
        target_obj = bpy.data.objects.new(root_obj.name + '_Mesh', target_mesh)
        group.objects.link(target_obj)
        target_obj.matrix_world = root_obj.matrix_world.copy()
        bpy.context.view_layer.update()

        bpy.ops.object.select_all(action='DESELECT')
        for ob in meshes:
            ob.select_set(True)
        target_obj.select_set(True)
        bpy.context.view_layer.objects.active = target_obj
        bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.parent = root_obj
        joined.matrix_parent_inverse = root_obj.matrix_world.inverted()
        joined.matrix_world = root_obj.matrix_world.copy()

    def prune(obj):
        for ch in list(obj.children):
            if ch in preserve:
                continue
            prune(ch)
            if ch.type == 'EMPTY' and len(ch.children) == 0:
                bpy.data.objects.remove(ch, do_unlink=True)

    prune(root_obj)


def save_and_export(name, texcoords=False):
    bpy.ops.wm.save_as_mainfile(filepath=str(ART_DIR / (name + '.blend')), copy=True, compress=True)
    filepath = str(OUT_DIR / (name + '.glb'))
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_materials='EXPORT',
        export_yup=True,
        export_normals=True,
        export_texcoords=texcoords,
        export_cameras=False,
        export_lights=False,
    )
    size_kb = (OUT_DIR / (name + '.glb')).stat().st_size / 1024
    print(f'Saved {name}.blend & exported {name}.glb ({size_kb:.1f} KB)')


# ---------------------------------------------------------------------------
# 1. VINTAGE MECHANICAL TYPEWRITER (Artisan enamel & brass)
# ---------------------------------------------------------------------------
def build_typewriter():
    new_scene('typewriter')
    enamel = pigment('Forest Enamel', '214c42', 0.28, 0.16)
    enamel_dark = pigment('Deep Enamel', '15332d', 0.34, 0.14)
    brass = pigment('Brushed Brass', 'e9b55c', 0.26, 0.72)
    chrome = pigment('Polished Steel', 'cfd6d8', 0.18, 0.85)
    rubber = pigment('Platen Rubber', '202226', 0.78, 0.05)
    ivory = pigment('Ivory Keycap', 'f9eed7', 0.42, 0.04)
    terracotta = pigment('Enter Enamel', 'b93920', 0.3, 0.12)
    paper = pigment('Letter Paper', 'fff7e4', 0.86)
    ink = pigment('Silk Ribbon', '1a1c20', 0.82)
    feet_mat = pigment('Rubber Foot', '1c1a18', 0.88)

    root = part('Typewriter_Root')

    # Feet
    for x in (-1.36, 1.36):
        for y in (-0.98, 0.72):
            cyl('Foot', (x, y, 0.05), 0.12, 0.10, feet_mat, root, 14)

    # Lower cast-iron chassis & curved side cheeks
    box('Base deck', (0, -0.14, 0.24), (3.08, 2.08, 0.30), enamel, 0.07, root)
    box('Front bezel', (0, -1.04, 0.22), (3.06, 0.36, 0.24), enamel, 0.055, root, (rad(12), 0, 0))
    # Key well recess
    box('Key well', (0, -0.58, 0.38), (2.76, 0.94, 0.12), enamel_dark, 0.025, root)
    # Upper body / spool cowling
    box('Upper cowling', (0, 0.34, 0.58), (2.94, 1.12, 0.56), enamel, 0.09, root)
    box('Front hood', (0, -0.02, 0.76), (2.78, 0.56, 0.26), enamel, 0.06, root, (rad(26), 0, 0))
    # Brass trim frame & Adieu 26 emblem
    box('Brass trim bar', (0, -0.25, 0.72), (2.56, 0.045, 0.045), brass, 0.012, root)
    box('Emblem plate', (0, -0.27, 0.64), (0.98, 0.04, 0.16), enamel_dark, 0.014, root, (rad(22), 0, 0))
    label('ADIEU 26', (0, -0.295, 0.642), 0.115, brass, root, (rad(68), 0, 0))

    # Recessed spool wells & open ribbon guide
    for side in (-1, 1):
        cyl('Spool well', (side * 0.86, 0.24, 0.84), 0.38, 0.08, enamel_dark, root, 24)
        box('Side cheek', (side * 1.46, 0.10, 0.52), (0.16, 1.72, 0.52), enamel, 0.045, root)
        box('Brass pinstripe', (side * 1.545, 0.10, 0.44), (0.02, 1.48, 0.035), brass, 0.006, root)

    # Ribbon ribbon path + center vibrator guide
    box('Vibrator guide', (0, 0.42, 0.90), (0.26, 0.08, 0.18), brass, 0.01, root)
    wire('Ink ribbon', [(-0.78, 0.24, 0.89), (-0.18, 0.40, 0.91), (0.18, 0.40, 0.91), (0.78, 0.24, 0.89)],
         0.012, ink, root)

    # Typebasket arc & fanned static steel typebars (tucked neatly behind the hood lip)
    for i in range(13):
        ang = rad(-62 + i * (124 / 12))
        rx = sin(ang) * 0.42
        ry = 0.24 - cos(ang) * 0.16
        box('Static typebar', (rx, ry, 0.72), (0.018, 0.28, 0.012), chrome, 0.003, root, (rad(34), 0, -ang))

    # Animated Spools
    spool_l = part('Spool_L', (-0.86, 0.24, 0.89), parent=root)
    spool_r = part('Spool_R', (0.86, 0.24, 0.89), parent=root)
    for sp in (spool_l, spool_r):
        cyl('Spool bottom', (0, 0, -0.025), 0.31, 0.018, brass, sp, 22)
        cyl('Ribbon coil', (0, 0, 0.0), 0.25, 0.042, ink, sp, 20)
        cyl('Spool top ring', (0, 0, 0.026), 0.31, 0.014, brass, sp, 22)
        cyl('Spool hub', (0, 0, 0.02), 0.08, 0.07, chrome, sp, 14)
        for k in range(3):
            a = k * TAU / 3
            box('Spoke', (0.15 * cos(a), 0.15 * sin(a), 0.028), (0.26, 0.036, 0.012), brass, 0.003, sp, (0, 0, a))

    # Animated Center Typebar Hammer (pivots up along X to strike the platen!)
    hammer = part('Typebar_Hammer', (0, 0.28, 0.72), parent=root)
    box('Hammer arm', (0, 0.14, 0.05), (0.03, 0.32, 0.016), chrome, 0.004, hammer, (rad(22), 0, 0))
    box('Hammer slug', (0, 0.30, 0.12), (0.052, 0.042, 0.042), brass, 0.006, hammer)

    # Animated Sliding Carriage Assembly
    carriage = part('Carriage_Group', (0, 0.58, 1.02), parent=root)
    box('Carriage rail', (0, -0.02, -0.11), (3.16, 0.14, 0.08), chrome, 0.015, carriage)
    cyl('Platen roller', (0, 0, 0.06), 0.21, 2.86, rubber, carriage, 28, (0, pi / 2, 0))
    for side in (-1, 1):
        cyl('Platen shaft', (side * 1.56, 0, 0.06), 0.055, 0.34, chrome, carriage, 14, (0, pi / 2, 0))
        turned('Platen knob', (side * 1.72, 0, 0.06),
               [(0.06, -0.09), (0.16, -0.07), (0.17, 0.06), (0.13, 0.09), (0.03, 0.10)],
               brass, carriage, 20, (0, side * pi / 2, 0))
        box('End plate', (side * 1.46, 0.02, 0.08), (0.09, 0.44, 0.36), enamel, 0.022, carriage)
    # Paper table & brass ruler bar
    box('Paper table', (0, 0.24, 0.34), (2.74, 0.05, 0.52), enamel, 0.014, carriage, (rad(-24), 0, 0))
    box('Paper bail', (0, -0.18, 0.18), (2.78, 0.032, 0.032), brass, 0.008, carriage)
    for x in (-0.82, 0.82):
        cyl('Pinch roller', (x, -0.18, 0.18), 0.044, 0.14, rubber, carriage, 14, (0, pi / 2, 0))
    # Red margin pointer
    box('Margin pointer', (0, -0.21, 0.01), (0.05, 0.04, 0.11), terracotta, 0.006, carriage)

    # Gently curved cream paper sheet rising out of the platen
    pw, ph = 2.02, 1.38
    segs = 10
    pverts, pfaces = [], []
    for i in range(segs + 1):
        t = i / segs
        py = 0.12 + 0.34 * t + 0.08 * (t ** 2)
        pz = 0.12 + ph * t - 0.10 * (t ** 2)
        pverts.extend([(-pw / 2, py, pz), (pw / 2, py, pz)])
    for i in range(segs):
        a = i * 2
        pfaces.append((a, a + 1, a + 3, a + 2))
    part('Paper_Sheet', (0, 0, 0), geom('Paper_Sheet', pverts, pfaces, paper, True), carriage)

    # Return Lever pivoted on left side of carriage
    ret_lever = part('Return_Lever', (-1.42, -0.05, 0.22), parent=carriage)
    wire('Lever stem', [(0, 0, 0), (-0.18, -0.22, 0.09), (-0.06, -0.50, 0.10), (0.14, -0.58, 0.09)],
         0.022, chrome, ret_lever)
    box('Lever paddle', (0.17, -0.60, 0.09), (0.16, 0.06, 0.12), brass, 0.015, ret_lever, (0, 0, rad(24)))

    # Stepped circular brass-rimmed vintage keys (cleanly visible above key well!)
    rows = [
        ('QWERTYUIOP', -0.42, 0.56, 0.215),
        ('ASDFGHJKL', -0.62, 0.51, 0.215),
        ('ZXCVBNM', -0.82, 0.46, 0.215),
    ]
    key_nodes = []
    for r_idx, (letters, y_pos, z_pos, step) in enumerate(rows):
        count = len(letters)
        start_x = -(count - 1) * step * 0.5 - (0.06 if r_idx == 0 else 0.02 if r_idx == 1 else 0.0)
        for idx, ch in enumerate(letters):
            kx = start_x + idx * step
            kn = part('Key_' + ch, (kx, y_pos, z_pos), parent=root)
            cyl('Stem', (0, 0, -0.07), 0.022, 0.14, chrome, kn, 8)
            cyl('Rim', (0, 0, 0.0), 0.084, 0.032, brass, kn, 16)
            cyl('Cap', (0, 0, 0.012), 0.072, 0.020, ivory, kn, 16)
            key_nodes.append(kn)
        if r_idx == 0:
            kn = part('Key_Backspace', (start_x + count * step + 0.04, y_pos, z_pos), parent=root)
            cyl('Stem', (0, 0, -0.07), 0.022, 0.14, chrome, kn, 8)
            cyl('Rim', (0, 0, 0.0), 0.088, 0.032, brass, kn, 16)
            cyl('Cap', (0, 0, 0.012), 0.075, 0.020, ivory, kn, 16)
            key_nodes.append(kn)
        if r_idx == 1:
            kn = part('Key_Enter', (start_x + count * step + 0.06, y_pos, z_pos), parent=root)
            cyl('Stem', (0, 0, -0.07), 0.024, 0.14, chrome, kn, 8)
            cyl('Rim', (0, 0, 0.0), 0.094, 0.034, brass, kn, 16)
            cyl('Cap', (0, 0, 0.012), 0.080, 0.022, terracotta, kn, 16)
            key_nodes.append(kn)

    # Spacebar
    space = part('Key_Space', (0, -1.03, 0.43), parent=root)
    for sx in (-0.42, 0.42):
        box('Space arm', (sx, 0.04, -0.06), (0.04, 0.16, 0.10), chrome, 0.006, space)
    box('Space bar', (0, 0, 0.012), (1.32, 0.16, 0.052), ivory, 0.016, space)
    box('Space trim', (0, 0, -0.012), (1.34, 0.17, 0.018), brass, 0.006, space)
    key_nodes.append(space)

    preserve = [spool_l, spool_r, hammer, carriage] + key_nodes
    for k in key_nodes:
        merge_group(k)
    merge_group(spool_l)
    merge_group(spool_r)
    merge_group(hammer)
    merge_group(ret_lever)
    merge_group(carriage, preserve_children=[ret_lever])
    merge_group(root, preserve_children=preserve)

    save_and_export('typewriter')


# ---------------------------------------------------------------------------
# 2. WINDOWS 95 ERA VINTAGE CRT WORKSTATION
# ---------------------------------------------------------------------------
def build_computer():
    new_scene('computer')
    beige = pigment('Retro Beige', 'e4dcc6', 0.54)
    beige_mid = pigment('Bezel Beige', 'cfc4ab', 0.58)
    beige_dark = pigment('Recess Plastic', '9b927d', 0.68)
    desk_wood = pigment('Walnut Desk', '6c3e26', 0.72)
    screen_glass = pigment('CRT Glass', '112222', 0.16, 0.08)
    led_green = pigment('Power LED', '3be87a', 0.25, emit=3.0)
    led_amber = pigment('HDD LED', 'ff9d2e', 0.25, emit=2.4)
    key_ivory = pigment('Key Ivory', 'f2ecdb', 0.46)
    key_mod = pigment('Key Gray', 'b6af9d', 0.52)
    key_esc = pigment('Key Coral', 'c74b32', 0.42)
    pad_green = pigment('Wool Pad', '235347', 0.88)
    mug_clay = pigment('Ceramic Mug', 'f5ecd8', 0.36)
    cocoa = pigment('Warm Cocoa', '4e2a17', 0.28)
    paper = pigment('Airmail Paper', 'fff4d9', 0.84)
    wax_red = pigment('Wax Red', 'c92d1b', 0.34, 0.1)
    brass = pigment('Badge Brass', 'e9b456', 0.3, 0.65)
    cable = pigment('Cable Gray', '6f6b62', 0.64)

    root = part('Computer_Root')

    # Desk slab
    box('Desk surface', (0, 0.05, -0.08), (4.6, 2.8, 0.16), desk_wood, 0.025, root)

    # Desktop horizontal PC case
    box('PC Tower', (0, 0.22, 0.32), (2.28, 1.82, 0.62), beige, 0.035, root)
    box('PC Front fascia', (0, -0.68, 0.32), (2.22, 0.08, 0.56), beige_mid, 0.02, root)
    # Front intake louvers
    for i in range(6):
        box('Louver', (-0.72, -0.725, 0.18 + i * 0.052), (0.58, 0.02, 0.02), beige_dark, 0.004, root)
    # 3.5" Floppy drive + eject button
    box('Floppy bay', (0.36, -0.715, 0.42), (0.64, 0.04, 0.15), beige, 0.008, root)
    box('Floppy slot', (0.36, -0.736, 0.42), (0.48, 0.02, 0.028), beige_dark, 0.004, root)
    box('Floppy eject', (0.56, -0.736, 0.37), (0.09, 0.03, 0.038), beige_dark, 0.005, root)
    # CD-ROM bay
    box('CD bay', (0.36, -0.715, 0.22), (0.68, 0.04, 0.14), beige, 0.008, root)
    box('CD seam', (0.36, -0.736, 0.24), (0.58, 0.015, 0.014), beige_dark, 0.002, root)
    # Power button & LEDs
    box('Power button', (0.90, -0.72, 0.34), (0.14, 0.05, 0.14), key_ivory, 0.012, root)
    box('Badge', (-0.84, -0.722, 0.51), (0.28, 0.02, 0.08), brass, 0.006, root)
    label('95', (-0.84, -0.735, 0.51), 0.055, beige_dark, root)

    pwr_led = part('Power_LED', (0.90, -0.73, 0.47), parent=root)
    cyl('Power LED dot', (0, 0, 0), 0.024, 0.02, led_green, pwr_led, 12, (pi / 2, 0, 0))
    hdd_led = part('HDD_LED', (0.78, -0.73, 0.47), parent=root)
    cyl('HDD LED dot', (0, 0, 0), 0.020, 0.02, led_amber, hdd_led, 12, (pi / 2, 0, 0))

    # Monitor swivel stand
    turned('Monitor stand', (0, 0.18, 0.63), [(0.54, 0), (0.48, 0.06), (0.28, 0.14), (0.36, 0.20)], beige_mid, root, 24)

    # CRT Monitor housing (classic deep tapered rear!)
    box('CRT Front shell', (0, 0.02, 1.56), (2.06, 0.72, 1.56), beige, 0.075, root)
    box('CRT Mid shell', (0, 0.46, 1.56), (1.72, 0.56, 1.28), beige_mid, 0.07, root)
    box('CRT Rear tube', (0, 0.86, 1.54), (1.16, 0.46, 0.88), beige_mid, 0.065, root)
    # Top ventilation slots
    for i in range(6):
        box('Vent', (-0.55 + i * 0.22, 0.28, 2.34), (0.11, 0.32, 0.025), beige_dark, 0.004, root)
    # Front inner bezel around CRT glass
    box('Bezel frame', (0, -0.34, 1.58), (1.84, 0.06, 1.34), beige_mid, 0.03, root)
    box('Bezel recess', (0, -0.36, 1.58), (1.64, 0.05, 1.18), beige_dark, 0.02, root)
    # Monitor chin controls
    label('ADIEU 95', (0, -0.365, 0.88), 0.072, beige_dark, root)
    box('Monitor power', (0.74, -0.36, 0.88), (0.11, 0.04, 0.07), key_ivory, 0.01, root)
    for dx in (0.42, 0.56):
        cyl('Dial', (dx, -0.36, 0.88), 0.035, 0.03, beige_dark, root, 12, (pi / 2, 0, 0))

    # Dedicated UV-mapped CRT screen mesh (faces -Y toward camera)
    crt_screen = part('CRT_Screen', (0, -0.388, 1.58), parent=root)
    uv_quad('CRT_Glass_Quad', (0, 0, 0), 1.56, 1.12, screen_glass, crt_screen)

    # Vintage Mechanical Keyboard
    kb = part('Keyboard', (-0.18, -1.16, 0.08), parent=root, rot=(rad(7), 0, 0))
    box('KB Base', (0, 0, 0), (1.92, 0.66, 0.12), beige, 0.025, kb)
    box('KB Well', (0, -0.02, 0.05), (1.80, 0.54, 0.04), beige_mid, 0.012, kb)
    for r in range(4):
        cols = 13 if r < 3 else 7
        for c in range(cols):
            kw = 0.62 if (r == 3 and c == 3) else 0.105
            kx = (-0.78 + c * 0.125) if r < 3 else (-0.68 + c * 0.22)
            ky = 0.16 - r * 0.115
            mat = key_esc if (r == 0 and c == 0) else (key_mod if c in (0, cols - 1) else key_ivory)
            box('Key', (kx, ky, 0.09), (kw, 0.088, 0.055), mat, 0.008, kb)
    wire('KB Cable', [(-0.18, -0.82, 0.08), (-0.12, -0.62, 0.04), (0.0, -0.45, 0.08)], 0.016, cable, root)

    # Wool Mousepad & Retro Mouse
    box('Mousepad', (1.42, -1.14, 0.015), (0.74, 0.72, 0.026), pad_green, 0.008, root)
    mouse = part('Mouse', (1.40, -1.12, 0.07), parent=root, rot=(0, 0, rad(8)))
    box('Mouse body', (0, 0, 0), (0.24, 0.36, 0.10), beige, 0.045, mouse)
    box('Mouse seam', (0, 0.09, 0.05), (0.012, 0.14, 0.012), beige_dark, 0.002, mouse)
    wire('Mouse cable', [(1.38, -0.94, 0.07), (1.30, -0.65, 0.04), (1.05, -0.42, 0.06)], 0.012, cable, root)

    # Cozy Ceramic Mug & Airmail Envelope on left of desk
    mug = part('Coffee_Mug', (-1.62, -0.92, 0.0), parent=root)
    turned('Mug body', (0, 0, 0), [(0.15, 0), (0.165, 0.06), (0.17, 0.34), (0.155, 0.37), (0.135, 0.35), (0.135, 0.30)],
           mug_clay, mug, 20)
    cyl('Cocoa top', (0, 0, 0.31), 0.138, 0.02, cocoa, mug, 18)
    wire('Mug handle', [(0.16, 0, 0.28), (0.26, 0, 0.25), (0.27, 0, 0.15), (0.16, 0, 0.10)], 0.022, mug_clay, mug)

    env = part('Desk_Envelope', (-1.56, -0.32, 0.018), parent=root, rot=(0, 0, rad(-16)))
    box('Env sheet', (0, 0, 0), (0.54, 0.36, 0.022), paper, 0.005, env)
    cyl('Env wax', (0, 0, 0.014), 0.045, 0.012, wax_red, env, 14)

    preserve = [crt_screen, pwr_led, hdd_led]
    merge_group(pwr_led)
    merge_group(hdd_led)
    merge_group(root, preserve_children=preserve)

    save_and_export('computer', texcoords=True)


# ---------------------------------------------------------------------------
# 3. ISOMETRIC COZY 3D MINIROOM DIORAMA
# ---------------------------------------------------------------------------
def build_miniroom():
    new_scene('miniroom')
    floor_wood = pigment('Oak Floor', 'b87c4a', 0.66)
    floor_dark = pigment('Oak Seam', '8e5830', 0.72)
    wall_cream = pigment('Warm Plaster', 'efe2c6', 0.82)
    wall_sage = pigment('Sage Wainscot', '557568', 0.76)
    trim = pigment('Cream Molding', 'faf0da', 0.62)
    walnut = pigment('Walnut Furniture', '6d3e24', 0.62)
    rug_outer = pigment('Rug Terracotta', 'b54732', 0.88)
    rug_inner = pigment('Rug Cream', 'f5e3c1', 0.88)
    beige = pigment('Retro Beige', 'e6dec8', 0.5)
    crt_glow = pigment('CRT Teal', '269696', 0.22, emit=1.6)
    vinyl = pigment('Vinyl Black', '1c1e22', 0.28, 0.12)
    vinyl_lbl = pigment('Vinyl Label', 'd95c39', 0.55)
    brass = pigment('Warm Brass', 'e8b354', 0.28, 0.72)
    lamp_shade = pigment('Linen Shade', 'ffdfa0', 0.65, emit=1.8)
    curtain = pigment('Linen Curtain', 'd9b88c', 0.86)
    leaf = pigment('Plant Green', '2e694a', 0.68)
    pot = pigment('Clay Pot', 'b85d3b', 0.76)

    # Mini-me & Pet ceramic/wood-toy pigments
    skin = pigment('Toy Peach', 'f6cfb2', 0.56)
    hair = pigment('Toy Hair', '3a2720', 0.64)
    sweater = pigment('Toy Cream', 'f5ead5', 0.76)
    pants = pigment('Toy Denim', '36506e', 0.74)
    scarf_red = pigment('Scarf Red', 'c93524', 0.78)
    overall_green = pigment('Overall Green', '2b6b4f', 0.74)
    bear_brown = pigment('Bear Hat', '8b5734', 0.82)
    beret_blue = pigment('Beret Blue', '2d5b8e', 0.76)
    cat_orange = pigment('Cheese Cat', 'e89643', 0.72)
    cat_cream = pigment('Cat Belly', 'fae5c4', 0.74)
    dog_white = pigment('Dog Cream', 'f5ede0', 0.74)
    dog_spot = pigment('Dog Spot', '4c382a', 0.76)
    bunny_snow = pigment('Snow Bunny', 'fbfcff', 0.7)
    bunny_pink = pigment('Bunny Ear', 'f2b4b8', 0.72)
    eye_dark = pigment('Eye Ink', '1d1a1a', 0.2)

    root = part('MiniRoom_Root')

    # Floor & cutaway walls (room spans x: -3.2..3.2, y: -2.2..2.2, z: 0..3.2)
    box('Floor base', (0, 0, -0.14), (6.5, 4.5, 0.28), floor_dark, 0.03, root)
    for i in range(9):
        box('Plank', (0, -1.92 + i * 0.48, 0.01), (6.36, 0.44, 0.05), floor_wood, 0.008, root)

    # Back wall (y = +2.15) with real open window cutout around x in [-1.25, 1.25], z in [1.05, 2.72]
    box('Back lower', (0, 2.18, 0.525), (6.5, 0.24, 1.05), wall_sage, 0.016, root)
    box('Back upper', (0, 2.18, 2.98), (6.5, 0.24, 0.52), wall_cream, 0.016, root)
    box('Back left', (-2.25, 2.18, 1.88), (2.0, 0.24, 1.68), wall_cream, 0.016, root)
    box('Back right', (2.25, 2.18, 1.88), (2.0, 0.24, 1.68), wall_cream, 0.016, root)
    box('Back wainscot L', (-2.25, 2.05, 0.52), (2.0, 0.04, 1.02), wall_sage, 0.008, root)
    box('Back wainscot R', (2.25, 2.05, 0.52), (2.0, 0.04, 1.02), wall_sage, 0.008, root)
    box('Back chair rail', (0, 2.04, 1.04), (6.38, 0.08, 0.07), trim, 0.01, root)
    box('Back baseboard', (0, 2.04, 0.12), (6.38, 0.06, 0.22), trim, 0.008, root)

    # Left cutaway wall (x = -3.18)
    box('Left wall', (-3.18, 0, 1.62), (0.24, 4.5, 3.24), wall_cream, 0.018, root)
    box('Left wainscot', (-3.05, 0, 0.52), (0.04, 4.3, 1.02), wall_sage, 0.008, root)
    box('Left chair rail', (-3.04, 0, 1.04), (0.08, 4.3, 0.07), trim, 0.01, root)
    box('Left baseboard', (-3.04, 0, 0.12), (0.06, 4.3, 0.22), trim, 0.008, root)

    # Picture Window frame, mullions, sill & cozy curtains
    box('Win sill', (0, 2.02, 1.03), (2.78, 0.34, 0.09), trim, 0.014, root)
    box('Win top', (0, 2.08, 2.74), (2.72, 0.20, 0.10), trim, 0.014, root)
    for sx in (-1.28, 1.28):
        box('Win jamb', (sx, 2.08, 1.88), (0.11, 0.22, 1.72), trim, 0.012, root)
        # Soft pleated curtains
        for k in range(3):
            cyl('Curtain fold', (sx - (0.16 if sx > 0 else -0.16) * (k * 0.45), 1.94, 1.88),
                0.085, 1.62, curtain, root, 10)
    box('Win mullion V', (0, 2.12, 1.88), (0.055, 0.08, 1.66), trim, 0.008, root)
    box('Win mullion H', (0, 2.12, 1.94), (2.52, 0.08, 0.055), trim, 0.008, root)
    # Little potted plant on window sill
    turned('Pot', (-0.82, 1.96, 1.08), [(0.09, 0), (0.13, 0.18), (0.14, 0.21), (0.11, 0.21)], pot, root, 14)
    for a in range(5):
        ang = a * TAU / 5
        ball('Leaf', (-0.82 + 0.08 * cos(ang), 1.96 + 0.08 * sin(ang), 1.32), (0.09, 0.06, 0.11), leaf, root, 8)

    # Wall shelf with tiny books on left wall
    box('Shelf', (-2.88, -0.35, 1.92), (0.36, 1.36, 0.06), walnut, 0.01, root)
    for i, m in enumerate([rug_outer, wall_sage, beret_blue, brass]):
        box('Mini book', (-2.88, -0.78 + i * 0.12, 2.11), (0.24, 0.09, 0.30 + (i % 2) * 0.05), m, 0.008, root)
    # Framed winter postcard on back-left wall
    box('Frame', (-2.18, 2.03, 1.98), (0.68, 0.05, 0.84), walnut, 0.012, root)
    box('Postcard', (-2.18, 2.00, 1.98), (0.54, 0.02, 0.68), rug_inner, 0.004, root)
    ball('Card moon', (-2.06, 1.985, 2.14), (0.06, 0.015, 0.06), brass, root, 10)

    # Braided oval rug on floor
    cyl('Rug outer', (0.15, -0.25, 0.04), 1.48, 0.035, rug_outer, root, 32)
    cyl('Rug inner', (0.15, -0.25, 0.052), 1.12, 0.028, rug_inner, root, 32)

    # --- INTERACTIVE TURNTABLE (Left side) ---
    turntable = part('Interactive_Turntable', (-2.28, 0.92, 0.0), parent=root)
    box('Cabinet', (0, 0, 0.44), (1.16, 0.92, 0.82), walnut, 0.028, turntable)
    for sx in (-0.48, 0.48):
        for sy in (-0.36, 0.36):
            cyl('Cab leg', (sx, sy, 0.06), 0.045, 0.12, brass, turntable, 10)
    box('Speaker grille', (0, -0.465, 0.42), (0.94, 0.03, 0.52), rug_inner, 0.01, turntable)
    box('Deck plinth', (0, 0, 0.91), (0.94, 0.74, 0.12), beige, 0.02, turntable)
    platter = part('Vinyl_Platter', (-0.08, 0.0, 0.99), parent=turntable)
    cyl('Vinyl disc', (0, 0, 0), 0.30, 0.025, vinyl, platter, 28)
    cyl('Vinyl label', (0, 0, 0.014), 0.10, 0.01, vinyl_lbl, platter, 18)
    cyl('Spindle', (0, 0, 0.03), 0.015, 0.04, brass, platter, 10)
    tonearm = part('Turntable_Tonearm', (0.34, 0.22, 1.02), parent=turntable)
    cyl('Arm base', (0, 0, 0), 0.055, 0.06, brass, tonearm, 14)
    wire('Arm tube', [(0, 0, 0.03), (-0.06, -0.24, 0.03), (-0.16, -0.34, 0.02)], 0.014, brass, tonearm)
    box('Cartridge', (-0.18, -0.36, 0.015), (0.06, 0.08, 0.04), vinyl, 0.006, tonearm)

    # --- INTERACTIVE COMPUTER DESK (Right side) ---
    comp = part('Interactive_Computer', (1.72, 1.15, 0.0), parent=root)
    box('Desk top', (0, 0, 0.88), (1.68, 1.02, 0.08), walnut, 0.02, comp)
    for sx in (-0.74, 0.74):
        for sy in (-0.42, 0.42):
            box('Desk leg', (sx, sy, 0.44), (0.09, 0.09, 0.86), walnut, 0.012, comp)
    # Mini desktop tower + CRT monitor on desk
    box('Mini PC', (0.04, 0.08, 1.02), (0.94, 0.66, 0.20), beige, 0.02, comp)
    box('Mini CRT', (0.04, 0.10, 1.44), (0.86, 0.68, 0.64), beige, 0.045, comp)
    box('Computer_Screen', (0.04, -0.25, 1.46), (0.68, 0.03, 0.48), crt_glow, 0.01, comp)
    box('Mini KB', (0.0, -0.34, 0.95), (0.76, 0.24, 0.05), beige, 0.01, comp, (rad(6), 0, 0))
    box('Mini Mouse', (0.56, -0.34, 0.94), (0.11, 0.16, 0.045), beige, 0.016, comp)
    # Cozy wooden chair tucked by desk
    box('Chair seat', (0.0, -0.78, 0.50), (0.64, 0.58, 0.07), walnut, 0.018, comp)
    for sx in (-0.25, 0.25):
        for sy in (-0.22, 0.22):
            cyl('Chair leg', (sx, -0.78 + sy, 0.25), 0.032, 0.48, walnut, comp, 10)

    # --- INTERACTIVE FLOOR LAMP (Far right) ---
    flamp = part('Interactive_Lamp', (2.78, 1.45, 0.0), parent=root)
    cyl('Lamp base', (0, 0, 0.04), 0.28, 0.07, brass, flamp, 20)
    cyl('Lamp pole', (0, 0, 1.02), 0.032, 1.96, brass, flamp, 12)
    shade = part('Lamp_Shade', (0, 0, 2.02), parent=flamp)
    turned('Shade mesh', (0, 0, 0), [(0.38, -0.24), (0.24, 0.26), (0.22, 0.26), (0.35, -0.24)],
           lamp_shade, shade, 24)

    # --- INTERACTIVE MINI-ME CHARACTER (walks on floor, waves, 4 looks!) ---
    minime = part('MiniMe_Root', (-0.1, -0.15, 0.05), parent=root)
    leg_l = part('MiniMe_Leg_L', (-0.11, 0, 0.24), parent=minime)
    cyl('Leg L', (0, 0, -0.12), 0.08, 0.24, pants, leg_l, 14)
    leg_r = part('MiniMe_Leg_R', (0.11, 0, 0.24), parent=minime)
    cyl('Leg R', (0, 0, -0.12), 0.08, 0.24, pants, leg_r, 14)
    # Torso & head
    turned('Torso', (0, 0, 0.22), [(0.22, 0), (0.24, 0.14), (0.20, 0.44), (0.14, 0.50)], sweater, minime, 20)
    ball('Head', (0, 0, 0.94), (0.28, 0.26, 0.27), skin, minime, 18)
    ball('Hair dome', (0, 0.03, 1.00), (0.295, 0.275, 0.25), hair, minime, 18)
    for sx in (-0.09, 0.09):
        ball('Eye', (sx, -0.245, 0.93), 0.028, eye_dark, minime, 10)
        ball('Cheek', (sx * 1.55, -0.225, 0.88), (0.042, 0.02, 0.025), bunny_pink, minime, 8)
    # Left resting arm + Right waving arm
    cyl('Arm L', (-0.27, 0, 0.52), 0.065, 0.28, sweater, minime, 12, (0, rad(18), 0))
    arm_r = part('MiniMe_Arm_R', (0.23, 0, 0.62), parent=minime)
    cyl('Arm R mesh', (0.06, 0, -0.11), 0.065, 0.28, sweater, arm_r, 12, (0, rad(-18), 0))
    ball('Hand R', (0.11, 0, -0.24), 0.06, skin, arm_r, 10)

    # 4 Swappable Look Accessories!
    look0 = part('Look_0', (0, 0, 0), parent=minime)  # 빨간 목도리
    cyl('Scarf wrap', (0, 0, 0.69), 0.22, 0.11, scarf_red, look0, 20)
    box('Scarf tail', (0.12, -0.19, 0.53), (0.10, 0.06, 0.28), scarf_red, 0.02, look0, (rad(-10), 0, rad(10)))

    look1 = part('Look_1', (0, 0, 0), parent=minime)  # 초록 멜빵
    turned('Overall bib', (0, 0, 0.23), [(0.235, 0), (0.252, 0.14), (0.215, 0.36)], overall_green, look1, 20)
    for sx in (-0.11, 0.11):
        box('Strap', (sx, -0.13, 0.55), (0.055, 0.06, 0.26), overall_green, 0.01, look1)
        ball('Button', (sx, -0.18, 0.48), 0.028, brass, look1, 8)

    look2 = part('Look_2', (0, 0, 0), parent=minime)  # 곰돌이 모자
    ball('Bear cap', (0, 0.01, 1.04), (0.31, 0.29, 0.24), bear_brown, look2, 18)
    for sx in (-0.21, 0.21):
        ball('Bear ear', (sx, 0.0, 1.24), (0.095, 0.07, 0.095), bear_brown, look2, 12)

    look3 = part('Look_3', (0, 0, 0), parent=minime)  # 파란 베레모
    ball('Beret dome', (-0.03, 0.02, 1.18), (0.33, 0.31, 0.13), beret_blue, look3, 18)
    cyl('Beret stem', (-0.04, 0.02, 1.31), 0.022, 0.06, beret_blue, look3, 8)

    # --- INTERACTIVE PETS (3 companions on the rug!) ---
    pets_root = part('Interactive_Pet', (1.15, -0.55, 0.06), parent=root)

    # Pet 0: 치즈 고양이
    pet0 = part('Pet_0', (0, 0, 0), parent=pets_root)
    ball('Cat body', (0, 0, 0.16), (0.24, 0.30, 0.18), cat_orange, pet0, 16)
    ball('Cat belly', (0, -0.12, 0.14), (0.15, 0.15, 0.13), cat_cream, pet0, 12)
    ball('Cat head', (0, -0.22, 0.34), (0.18, 0.17, 0.16), cat_orange, pet0, 16)
    for sx in (-0.10, 0.10):
        ball('Cat ear', (sx, -0.21, 0.49), (0.055, 0.045, 0.08), cat_orange, pet0, 10)
        ball('Cat eye', (sx * 0.6, -0.37, 0.35), 0.02, eye_dark, pet0, 8)
    wire('Cat tail', [(0, 0.24, 0.14), (0.12, 0.36, 0.24), (0.18, 0.30, 0.42)], 0.038, cat_orange, pet0)

    # Pet 1: 바둑이
    pet1 = part('Pet_1', (0, 0, 0), parent=pets_root)
    ball('Dog body', (0, 0, 0.18), (0.24, 0.32, 0.19), dog_white, pet1, 16)
    ball('Dog spot', (0.12, 0.06, 0.24), (0.12, 0.14, 0.10), dog_spot, pet1, 12)
    ball('Dog head', (0, -0.24, 0.36), (0.19, 0.19, 0.17), dog_white, pet1, 16)
    ball('Dog muzzle', (0, -0.40, 0.32), (0.09, 0.08, 0.065), dog_white, pet1, 12)
    ball('Dog nose', (0, -0.47, 0.34), 0.03, eye_dark, pet1, 8)
    for sx in (-0.17, 0.17):
        ball('Dog ear', (sx, -0.22, 0.34), (0.06, 0.08, 0.13), dog_spot, pet1, 10)
        ball('Dog eye', (sx * 0.42, -0.40, 0.39), 0.022, eye_dark, pet1, 8)
    wire('Dog tail', [(0, 0.26, 0.18), (0.04, 0.40, 0.32)], 0.042, dog_white, pet1)

    # Pet 2: 눈토끼
    pet2 = part('Pet_2', (0, 0, 0), parent=pets_root)
    ball('Bunny body', (0, 0, 0.16), (0.23, 0.28, 0.20), bunny_snow, pet2, 16)
    ball('Bunny head', (0, -0.20, 0.35), (0.17, 0.17, 0.16), bunny_snow, pet2, 16)
    ball('Bunny tail', (0, 0.27, 0.14), 0.075, bunny_snow, pet2, 10)
    for sx in (-0.07, 0.07):
        ball('Bunny ear', (sx, -0.18, 0.59), (0.048, 0.04, 0.16), bunny_snow, pet2, 10)
        ball('Bunny ear in', (sx, -0.21, 0.58), (0.028, 0.02, 0.11), bunny_pink, pet2, 8)
        ball('Bunny eye', (sx * 0.95, -0.35, 0.36), 0.02, eye_dark, pet2, 8)

    # Merge clean semantic groups while preserving animated sub-pivots
    merge_group(platter)
    merge_group(tonearm)
    merge_group(turntable, preserve_children=[platter, tonearm])
    merge_group(comp)
    merge_group(shade)
    merge_group(flamp, preserve_children=[shade])
    for part_node in (leg_l, leg_r, arm_r, look0, look1, look2, look3):
        merge_group(part_node)
    merge_group(minime, preserve_children=[leg_l, leg_r, arm_r, look0, look1, look2, look3])
    for pet_node in (pet0, pet1, pet2):
        merge_group(pet_node)
    merge_group(root, preserve_children=[turntable, comp, flamp, minime, pets_root])

    save_and_export('miniroom')


if __name__ == '__main__':
    build_typewriter()
    build_computer()
    build_miniroom()
