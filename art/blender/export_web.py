"""Export Adieu 2026 Blender atelier scenes to web-optimized GLB models.
Preserves the exact miniature geometry, proportions, and palette from atelier.py
while organizing interactive hierarchies (door pivot, postbox, keepsake book,
lanterns, chimney, fir trees) and merging static parts per material for 60fps WebGL.

Run with:
  blender --background --factory-startup --python-exit-code 1 --python art/blender/export_web.py
"""
import math
import random
from math import sin, cos, pi, radians as rad
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'public' / 'atelier' / 'models'
OUT_DIR.mkdir(parents=True, exist_ok=True)
TAU = 2 * pi
R = random.Random(2026)

scene = None
group = None
cache = {}


def choose(obj, attr, desired):
    keys = obj.bl_rna.properties[attr].enum_items.keys()
    return next(k for k in keys if k.lower() == desired.lower())


def rgba(h):
    return tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)) + (1.0,)


def pigment(name, hexcode, rough=0.65, metal=0.0, emit=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bs = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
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


def paints():
    global snow, spruce, leaf, wood, tar, pine, cream, copper, red, scarlet
    global brass, coal, green, glow, bulb, window, amber, paper, ribbon, blue
    global spine, cloth, white, track, interior_glow
    snow = pigment('Powdered snow', 'f4faff', 0.78)
    spruce = pigment('Blue spruce', '133c38', 0.68)
    leaf = pigment('New needles', '326045', 0.66)
    wood = pigment('Fir boards', '824326', 0.76)
    tar = pigment('Tarred roof', '352a30', 0.72)
    pine = pigment('Station green', '1e514b', 0.62)
    cream = pigment('Buttermilk paint', 'fae2b8', 0.58)
    copper = pigment('Chimney brick', '9e4230', 0.83)
    red = pigment('Post red', 'd42a18', 0.32, 0.12)
    scarlet = pigment('Dark enamel', '9b1f12', 0.31, 0.18)
    brass = pigment('Pressed brass', 'f2b452', 0.31, 0.55)
    coal = pigment('Black iron', '23252a', 0.42, 0.43)
    green = pigment('Evergreen velvet', '214d38', 0.84)
    glow = pigment('Lamp light', 'ffbc53', 0.4, emit=2.6)
    bulb = pigment('Fairy light', 'ffdf97', 0.4, emit=3.4)
    window = pigment('Warm glass', 'ffad46', 0.24, emit=1.9)
    amber = pigment('Tungsten', 'ff822c', 0.32, emit=2.2)
    paper = pigment('Correspondence', 'ffefca', 0.86)
    ribbon = pigment('Tartan silk', 'c13317', 0.52)
    blue = pigment('Midnight', '16405a', 0.65)
    spine = pigment('Cloth spine', '581e19', 0.9)
    cloth = pigment('Red linen', 'a2311e', 0.9)
    white = pigment('Fresh snow', 'fffcf2', 0.72)
    track = pigment('Ice', '829db9', 0.65)
    interior_glow = pigment('Interior warmth', 'ffb85c', 0.5, emit=2.4)


def part(name, loc, data=None, parent=None, rot=(0, 0, 0)):
    ob = bpy.data.objects.new(name, data)
    group.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    ob.rotation_euler = rot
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


def bevel(ob, r):
    if r > 0:
        m = ob.modifiers.new('Soft cut', type='BEVEL')
        m.width = r
        m.segments = 1
    return ob


def box(name, loc, dims, mat, r=0.01, p=None, rot=(0, 0, 0)):
    key = ('box', tuple(round(d, 4) for d in dims), mat.name)
    if key not in cache:
        a, b, c = [x * 0.5 for x in dims]
        v = [(i * a, j * b, k * c) for k in (-1, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
        cache[key] = geom(name, v, f, mat)
    return bevel(part(name, loc, cache[key], p, rot), r)


def turned(name, loc, profile, mat, p=None, n=24, rot=(0, 0, 0)):
    key = ('turned', tuple((round(a, 4), round(b, 4)) for a, b in profile), n, mat.name)
    if key not in cache:
        v = [(r * cos(TAU * j / n), r * sin(TAU * j / n), z) for r, z in profile for j in range(n)]
        f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
             for i in range(len(profile) - 1) for j in range(n)]
        f.extend([tuple(range(n - 1, -1, -1)), tuple(range(len(v) - n, len(v)))])
        cache[key] = geom(name, v, f, mat, True)
    return part(name, loc, cache[key], p, rot)


def cyl(name, loc, r, h, mat, p=None, n=24, rot=(0, 0, 0)):
    a = min(0.015, r * 0.18, h * 0.16)
    return turned(name, loc, [(r - a, -h / 2), (r, -h / 2 + a), (r, h / 2 - a), (r - a, h / 2)], mat, p, n, rot)


def ball(name, loc, s, mat, p=None, n=10):
    h = max(4, n // 2 + 1)
    o = turned(name, loc, [(max(0.003, sin(pi * j / h)), -cos(pi * j / h)) for j in range(h + 1)], mat, p, n)
    o.scale = s if isinstance(s, tuple) else (s, s, s)
    return o


def wire(name, pts, w, mat, p=None, loop=False):
    curve = bpy.data.curves.new(name, type='CURVE')
    curve.dimensions = choose(curve, 'dimensions', '3D')
    curve.bevel_depth = w
    curve.bevel_resolution = 1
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
    d.bevel_depth = 0.0012
    d.bevel_resolution = 1
    d.resolution_u = 4
    d.materials.append(mat)
    return part(text, loc, d, p, rot)


def postbox(loc, angle=0, name='Interactive_Postbox', with_envelope=False):
    p = part(name, loc, rot=(0, 0, angle))
    turned('Cast base', (0, 0, 0),
           [(0.55, 0), (0.59, 0.12), (0.59, 0.18), (0.54, 0.24), (0.51, 0.26), (0.5, 0.48), (0.47, 0.52)],
           coal, p, 32)
    cyl('Painted body', (0, 0, 1.19), 0.476, 1.54, red, p, 32)
    for z, r, h, m in ((0.48, 0.51, 0.09, scarlet), (1.45, 0.49, 0.04, scarlet),
                       (1.93, 0.5, 0.071, scarlet), (2.025, 0.569, 0.13, red)):
        cyl('Rolled edge', (0, 0, z), r, h, m, p, 32)
    turned('Cap', (0, 0, 2.05),
           [(0.6, 0), (0.62, 0.054), (0.58, 0.114), (0.42, 0.19), (0.22, 0.237), (0.02, 0.269)],
           red, p, 32)
    turned('Snow cap', (0, 0, 2.13),
           [(0.58, 0), (0.625, 0.045), (0.617, 0.1), (0.54, 0.18), (0.34, 0.246), (0.1, 0.288), (0.007, 0.29)],
           snow, p, 32)
    for i in range(7):
        a = i * 0.83
        ball('Snow drip', (0.55 * sin(a), -0.55 * cos(a), 2.19), (0.1, 0.1, R.uniform(0.065, 0.14)), snow, p, 10)
    box('Aperture', (0, -0.474, 1.673), (0.705, 0.16, 0.25), scarlet, 0.032, p)
    box('Letter slot', (0, -0.56, 1.67), (0.6, 0.04, 0.116), coal, 0.015, p)
    box('Rain cover', (0, -0.55, 1.826), (0.8, 0.34, 0.065), red, 0.022, p, (0.14, 0, 0))
    box('Dusting', (0, -0.54, 1.864), (0.76, 0.29, 0.055), snow, 0.022, p, (0.14, 0, 0))
    box('Door', (0, -0.463, 0.996), (0.613, 0.116, 0.849), scarlet, 0.045, p)
    box('Door panel', (0, -0.51, 0.996), (0.555, 0.06, 0.79), red, 0.038, p)
    label('POST', (0, -0.546, 1.252), 0.148, cream, p)
    box('Plate', (0, -0.553, 0.985), (0.426, 0.033, 0.279), brass, 0.014, p)
    box('Plate insert', (0, -0.572, 0.985), (0.387, 0.007, 0.238), paper, 0, p)
    label('ADIEU', (0, -0.579, 1.025), 0.074, coal, p)
    label('2026', (0, -0.579, 0.94), 0.071, coal, p)
    cyl('Keyhole', (0.19, -0.547, 0.715), 0.043, 0.044, brass, p, 16, (pi / 2, 0, 0))
    for i in range(9):
        a = i * TAU / 9
        ball('Drift', (0.51 * sin(a), 0.5 * cos(a), 0.05), (0.24, 0.22, R.uniform(0.09, 0.24)), snow, p, 10)
    if with_envelope:
        env = part('Interactive_Postbox_Envelope', (0, -0.78, 1.67), parent=p, rot=(rad(12), 0, 0))
        box('Envelope body', (0, 0, 0), (0.44, 0.30, 0.026), paper, 0.006, env)
        box('Envelope trim', (0, 0.02, 0.015), (0.38, 0.018, 0.006), scarlet, 0.002, env)
        cyl('Wax seal', (0, 0.01, 0.018), 0.048, 0.014, red, env, 16)
        cyl('Wax rim', (0, 0.01, 0.021), 0.036, 0.008, brass, env, 16)
    return p


def book(loc=(0, 0, 0.02), rot=(0, 0, rad(-14)), scale=1.0, name='Interactive_Book', hinged=False):
    p = part(name, loc, rot=rot)
    p.scale = (scale, scale, scale)
    for j in range(10):
        box('Folio', (0.015, 0, 0.087 + j * 0.036), (2.05, 2.72, 0.034), paper, 0.008, p)
    box('Linen board bottom', (0, 0, 0.047), (2.21, 2.83, 0.088), cloth, 0.036, p)
    box('Binding', (-1.01, 0, 0.25), (0.23, 2.84, 0.517), spine, 0.075, p)
    for y in (-1.05, -0.985, 0.985, 1.05):
        box('Band', (-1.012, y, 0.26), (0.236, 0.029, 0.528), brass, 0.012, p)
    box('Bookmark', (0.48, -1.493, 0.13), (0.155, 0.56, 0.026), pine, 0.006, p, (0, 0, -0.15))
    box('Elastic', (0.801, 0, 0.25), (0.086, 2.862, 0.55), spine, 0.024, p)

    cover_parent = part('Interactive_Book_Cover', (-1.01, 0, 0.47), parent=p) if hinged else p
    ox = 1.01 if hinged else 0.0
    oz = 0.0 if hinged else 0.47
    box('Linen board top', (ox, 0, oz), (2.21, 2.83, 0.088), cloth, 0.036, cover_parent)
    for w, h in ((0.908, 1.255), (0.86, 1.205)):
        wire('Gilded line', [(ox + 0.08 + i * w, j * h, oz + 0.049) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]],
             0.009, brass, cover_parent, True)
    label('2026', (ox + 0.08, 0, oz + 0.052), 0.475, brass, cover_parent, (0, 0, 0))
    label('A D I E U', (ox + 0.08, 0.39, oz + 0.051), 0.138, cream, cover_parent, (0, 0, 0))
    for x, y, r in [(0.08, -0.575, 0.245), (-0.246, -0.575, 0.085), (0.406, -0.575, 0.085), (0.08, 0.855, 0.11)]:
        wire('Gold leaf',
             [(ox + x + cos(i * pi / 4) * r * (0.24 if i % 2 else 1),
               y + sin(i * pi / 4) * r * (0.24 if i % 2 else 1), oz + 0.055) for i in range(8)],
             0.013, brass, cover_parent, True)
    return p


def pane(parent, x, z, w=1, h=1.34, curtain=True):
    p = part('Sash', (x, -1.58, z), parent=parent)
    box('Recess', (0, 0.01, 0), (w + 0.18, 0.1, h + 0.21), wood, 0.028, p)
    box('Light', (0, -0.05, 0), (w, 0.08, h), window, 0.02, p)
    for i in (-1, 1):
        box('Jamb', (i * w / 2, -0.095, 0), (0.094, 0.15, h + 0.2), cream, 0.01, p)
        box('Jamb', (0, -0.09, i * h / 2), (w + 0.15, 0.146, 0.091), cream, 0.01, p)
    for a in (-0.166, 0.166):
        box('Mullion', (w * a, -0.106, 0), (0.042, 0.106, h), wood, 0.008, p)
    box('Rail', (0, -0.12, h * 0.08), (w, 0.09, 0.059), wood, 0.008, p)
    box('Sill', (0, -0.177, -h / 2 - 0.02), (w + 0.32, 0.34, 0.12), wood, 0.012, p)
    ball('Sill frost', (0, -0.23, -h / 2 + 0.04), (w * 0.62, 0.154, 0.075), snow, p, 10)
    if curtain:
        for a in (-1, 1):
            box('Shutter', (a * (w * 0.5 + 0.21), -0.062, 0), (0.253, 0.084, h * 0.99), scarlet, 0.016, p)
            for b in (-1, 1):
                box('Hinge', (a * (w * 0.5 + 0.21), -0.109, 0.41 * b), (0.24, 0.039, 0.067), coal, 0.01, p)
        for i in range(4):
            a = R.uniform(-0.36, 0.36)
            h2 = R.uniform(0.12, 0.35)
            cyl('Candle', (a, -0.22, -h / 2 + h2 / 2), 0.044, h2, cream, p, 10)
            ball('Flame', (a, -0.22, -h / 2 + h2), (0.025, 0.025, 0.061), bulb, p, 8)


def garland(p, a, b, y, z, sag):
    for i in range(46):
        t = i / 45
        x = a + (b - a) * t
        zd = z - sag * 4 * t * (1 - t)
        ball('Cedar', (x, y + R.random() * 0.04, zd), (0.102, 0.09, 0.092 + R.random() * 0.045),
             R.choice([green, leaf, spruce]), p, 8)
        if i % 3 == 1:
            ball('Bauble', (x, y - 0.09, zd - 0.043), 0.056, red if i % 2 else brass, p, 8)
        if i % 2 == 0:
            ball('Festoon', (x, y - 0.103, zd + 0.018), 0.038, bulb, p, 8)


def house(loc, angle=0, name='Interactive_PostOffice', hinged_door=True):
    p = part(name, loc, rot=(0, 0, angle))
    box('Stone plinth', (0, 0, 0.122), (5.41, 3.35, 0.34), tar, 0.04, p)
    box('Shell', (0, 0, 1.45), (5.2, 3.1, 2.69), wood, 0.025, p)
    for j in range(15):
        z = 0.3 + j * 0.17
        box('Lap siding', (0, 0, z), (5.24, 3.16, 0.18), pine, 0.018, p)
    for x in (-2.575, 2.575):
        for y in (-1.54, 1.54):
            box('Corner batten', (x, y, 1.45), (0.159, 0.18, 2.55), cream, 0.012, p)
    for x in (-1.661, 1.661):
        pane(p, x, 1.42)
    for side in (-1, 1):
        q = part('End wall', (side * 1.055, 0, 0), parent=p, rot=(0, 0, side * pi / 2))
        pane(q, 0, 1.43, 1.37, 1.35, False)
    for i in (-1, 1):
        slope = (rad(-34) * i, 0, 0)
        box('Roof boards', (0, i * 0.94, 3.239), (5.888, 2.41, 0.235), tar, 0.034, p, slope)
        box('Snow blanket', (0, i * 0.98, 3.407), (5.99, 2.444, 0.237), snow, 0.09, p, slope)
        for j in range(28):
            ball('Eave snow', (-2.86 + j * (5.72 / 27), i * 1.92, 2.754), (0.19, 0.15, R.uniform(0.09, 0.18)), snow, p, 8)
        box('Eave', (0, i * 1.9, 2.582), (5.945, 0.153, 0.16), cream, 0.02, p)
        for side in (-1, 1):
            box('Barge board', (side * 2.885, i * 0.94, 3.207), (0.14, 2.51, 0.24), cream, 0.03, p, slope)
    ball('Snow ridge', (0, 0, 4.041), (3.03, 0.18, 0.15), snow, p, 24)
    for s in (-1, 1):
        g = geom('Gable', [(s * 2.59, y, z) for y, z in [(-1.64, 2.6), (1.64, 2.6), (0, 3.85)]], [(0, 1, 2)], pine)
        part('Gable', (0, 0, 0), g, p)
    for j in range(12):
        z = 2.37 + j * 0.129
        box('Porch gable', (0, -1.584, z), (max(0.12, 2.44 - j * 0.203), 0.793, 0.145), pine, 0.01, p)
    for i in (-1, 1):
        e = (0, rad(49) * i, 0)
        box('Porch roof', (0.691 * i, -1.51, 3.169), (2.26, 1.53, 0.16), wood, 0.024, p, e)
        box('Gable snow', (0.713 * i, -1.517, 3.307), (2.294, 1.56, 0.194), snow, 0.068, p, e)
        box('Verge', (0.692 * i, -2.28, 3.18), (2.287, 0.085, 0.167), cream, 0.012, p, e)
        box('Timber post', (0.93 * i, -1.977, 1.369), (0.163, 0.185, 2.501), wood, 0.014, p)
        for z in (0.38, 2.25):
            box('Capital', (0.93 * i, -1.977, z), (0.25, 0.232, 0.109), cream, 0.014, p)
    for j in range(3):
        box('Step', (0, -2.53 + j * 0.23, 0.052 + j * 0.085), (2.29 - j * 0.09, 0.56, 0.148), wood, 0.026, p)
    box('Door trim', (0, -1.679, 1.274), (1.253, 0.212, 2.155), cream, 0.022, p)
    # Glowing interior doorway backing visible when door swings open!
    box('Door interior glow', (0, -1.61, 1.25), (1.02, 0.06, 2.04), interior_glow, 0.0, p)

    door_pivot = part('Interactive_PostOffice_Door', (-0.538, -1.761, 1.247), parent=p) if hinged_door else p
    dx = 0.538 if hinged_door else 0.0
    dy = 0.0 if hinged_door else -1.761
    dz = 0.0 if hinged_door else 1.247
    box('Door', (dx, dy, dz), (1.076, 0.163, 2.112), scarlet, 0.014, door_pivot)
    box('Door glass', (dx, dy - 0.092, dz + 0.415), (0.82, 0.04, 0.924), window, 0.01, door_pivot)
    for i in (-1, 1):
        box('Bar', (dx + 0.167 * i, dy - 0.134, dz + 0.415), (0.034, 0.039, 0.927), wood, 0.004, door_pivot)
        box('Rail', (dx, dy - 0.128, dz + 0.415 + i * 0.156), (0.846, 0.044, 0.04), wood, 0.004, door_pivot)
        box('Panel', (dx + 0.223 * i, dy - 0.090, dz - 0.512), (0.351, 0.055, 0.688), red, 0.018, door_pivot)
    ball('Brass handle', (dx + 0.416, dy - 0.172, dz - 0.148), 0.071, brass, door_pivot, 12)
    for i in range(24):
        a = i * TAU / 24
        ball('Wreath', (dx + 0.292 * cos(a), dy - 0.206, dz + 0.357 + 0.29 * sin(a)),
             (0.088, 0.08, 0.096), green if i % 2 else leaf, door_pivot, 8)
        if i % 3 == 0:
            ball('Berry', (dx + 0.286 * cos(a), dy - 0.286, dz + 0.357 + 0.29 * sin(a)), 0.047, red, door_pivot, 8)
    for i in (-1, 1):
        ball('Bow', (dx + 0.086 * i, dy - 0.323, dz + 0.065), (0.113, 0.066, 0.088), ribbon, door_pivot, 8)

    box('Gilt border', (0, -2.162, 2.604), (2.203, 0.167, 0.532), brass, 0.045, p)
    box('Name board', (0, -2.25, 2.604), (2.12, 0.06, 0.447), scarlet, 0.036, p)
    label('POST OFFICE', (0, -2.288, 2.606), 0.249, cream, p)
    cyl('Round window', (0, -2.009, 3.228), 0.289, 0.09, cream, p, 28, (pi / 2, 0, 0))
    cyl('Glowing rosette', (0, -2.069, 3.228), 0.236, 0.068, glow, p, 28, (pi / 2, 0, 0))
    for i in range(2):
        box('Crossbar', (0, -2.116, 3.228), (0.468, 0.038, 0.04), wood, 0.004, p, (0, i * pi / 2, 0))
    for s in (-1, 1):
        garland(p, s * 1.15, s * 2.89, -2.018, 2.526, 0.178)
        for j in range(11):
            ball('Roof lights', (s * (j * 0.13 + 0.045), -2.341, 3.861 - j * 0.149), 0.039, bulb, p, 8)

    chim = part('Interactive_Chimney', (1.794, -0.156, 3.552), parent=p)
    for i in range(11):
        box('Chimney', (0, 0, i * 0.107), (0.575, 0.624, 0.105), copper, 0.01, chim)
    box('Chimney cap', (0, 0, 1.147), (0.721, 0.75, 0.166), tar, 0.012, chim)
    box('Chimney snow', (0, 0, 1.269), (0.74, 0.77, 0.156), snow, 0.058, chim)
    return p


def fir(x, y, h, lit=False, covered=True, parent=None):
    p = part('Fir tree', (x, y, 0), parent=parent)
    p.scale = (h, h, h)
    cyl('Trunk', (0, 0, 0.28), 0.026, 0.56, wood, p, 8)
    for row in range(7):
        r = 0.246 * (1 - row * 0.115)
        z = 0.115 + row * 0.117
        lobes = max(5, 11 - row)
        n = lobes * 2
        phi = R.random() * TAU
        pts = []
        for i in range(n):
            a = TAU * i / n
            lobe = cos(a * lobes)
            t = r * (0.93 + 0.096 * lobe + R.uniform(-0.045, 0.045))
            drop = -0.061 * r * lobe + R.uniform(-0.025, 0.022) * r
            pts.append((cos(a + phi) * t, sin(a + phi) * t, drop))
        for s in range(2 if covered else 1):
            v = []
            path = ([(0.02, 0.22), (0.82, 0.05), (1.0, 0.0), (0.62, 0.45), (0.04, 1.09)]
                    if not s else
                    [(0.58, 0.26), (0.91, 0.21), (0.82, 0.36), (0.50, 0.65), (0.04, 1.12)])
            for k, w in path:
                for dx, dy, dz in pts:
                    v.append((dx * k, dy * k, z + w * (0.267 - 0.011 * row) + dz * k * 2))
            f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
                 for i in range(len(path) - 1) for j in range(n)]
            part('Snow' if s else 'Bough', (0, 0, 0),
                 geom('Branch', v, f, snow if s else (spruce if row % 2 == 0 else green), True), p)
        if lit:
            for i in range(13 - row):
                a = i * TAU / (13 - row) + phi
                o = (cos(a) * r * 0.94, sin(a) * r * 0.94, z + 0.046 + sin(a * 2) * 0.028)
                ball('Light', o, 0.009, bulb if i % 4 else amber, p, 6)
    if covered:
        ball('Snow tuft', (0, 0, 0.995), (0.014, 0.014, 0.028), snow, p, 8)
    return p


def lamp(x, y, height=3.25, name='Interactive_Lantern'):
    p = part(name, (x, y, 0))
    p.scale = (height / 3.25,) * 3
    turned('Foot', (0, 0, 0),
           [(0.19, 0), (0.205, 0.14), (0.148, 0.18), (0.119, 0.49), (0.069, 0.66), (0.049, 2.55)],
           coal, p, 16)
    for z in (0.55, 2.32, 2.46):
        cyl('Ring', (0, 0, z), 0.092, 0.064, brass, p, 16)
    turned('Frame', (0, 0, 2.48), [(0.08, 0), (0.254, 0.11), (0.25, 0.16)], coal, p, 8)
    turned('Milk glass', (0, 0, 2.63), [(0.174, 0), (0.258, 0.42)], glow, p, 8)
    for j in range(4):
        a = j * pi / 2 + pi / 4
        wire('Ironwork', [(0.2 * cos(a), 0.2 * sin(a), 2.596), (0.284 * cos(a), 0.284 * sin(a), 3.074)], 0.019, coal, p)
    turned('Lid', (0, 0, 3.039), [(0.32, 0), (0.354, 0.041), (0.127, 0.19), (0.041, 0.21)], coal, p, 8)
    turned('Snow', (0, 0, 3.063), [(0.348, 0.038), (0.33, 0.112), (0.135, 0.239), (0.024, 0.26)], snow, p, 12)
    ball('Finial', (0, 0, 3.36), 0.063, brass, p, 8)
    ball('Drift', (0.068, 0, 0.09), (0.48, 0.47, 0.19), snow, p, 10)
    return p


def fence(x, y, n, ang, parent):
    p = part('Garden fence', (x, y, 0), parent=parent, rot=(0, 0, ang))
    w = (n - 1) * 0.36
    for h in (0.317, 0.736):
        box('Rail', (w / 2, 0, h), (w, 0.105, 0.129), wood, 0.014, p)
    for i in range(n):
        h = R.uniform(0.85, 1)
        box('Picket', (i * 0.36, -0.078, h * 0.5), (0.219, 0.089, h), wood, 0.016, p, (0, R.uniform(-0.03, 0.03), 0))
        ball('Picket snow', (i * 0.36, -0.078, h), (0.157, 0.144, 0.087), snow, p, 8)
    for i in range(n // 3):
        ball('Fence drift', (i * 1.064 + 0.14, -0.108, 0.06), (0.72, 0.447, R.uniform(0.15, 0.323)), snow, p, 10)
    return p


def terrain(parent):
    nx, ny = 81, 51
    v = []
    for j in range(ny):
        y = -23 + j * (32.76 / (ny - 1))
        for i in range(nx):
            x = -17.5 + i * (35.0 / (nx - 1))
            slope = max(0, min(1, (abs(x) - 2.65) * 0.288))
            z = 0.042 * sin(x * 2.4 + y * 0.812) * cos(y * 1.438) + 0.025 * sin(y * 3.13 + x * 1.6)
            z += slope * (0.13 + 0.143 * cos(x * 1.3) * sin(y * 0.7) + 0.07 * sin(y * 2.004))
            if y > 1:
                z += 0.056 * (y - 1) * (1.5 + sin(x * 0.69))
            if y < -5:
                z += max(0, (-5 - y) * 0.041)
            v.append((x, y, z))
    f = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i)
         for j in range(ny - 1) for i in range(nx - 1)]
    part('Valley', (0, 0, -0.054), geom('Valley', v, f, snow, True), parent)
    for s in (-1, 1):
        for j in range(24):
            a = R.uniform(0.32, 1.1)
            x = R.uniform(3.9, 13.8) * s
            y = R.uniform(-7.35, 4.3)
            ball('Bank', (x, y, 0.062), (a * 1.56, a, 0.51 * a), snow, parent, 12)
    for j in range(13):
        x = -0.03 - 0.066 * j + 0.526 * sin(j * 0.48) + (0.134 if j % 2 else -0.134)
        y = -2.895 - j * 0.413
        ob = ball('Boot print', (x, y, -0.014), (0.084, 0.181, 0.028), track, parent, 10)
        ob.rotation_euler.z = cos(j * 0.48) * 0.4 + (0.153 if j % 2 else -0.153)


def convert_and_merge_group(root_obj, preserve_children=()):
    """Convert all Curve/Font objects under root_obj to meshes and join all
    direct mesh descendants (except preserved sub-roots) into a single clean
    multi-material mesh under root_obj for blazing-fast WebGL rendering."""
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

    # Convert curves/fonts and apply modifiers
    bpy.ops.object.select_all(action='DESELECT')
    mesh_objs = []
    for ob in targets:
        if ob.type in ('CURVE', 'FONT'):
            bpy.context.view_layer.objects.active = ob
            ob.select_set(True)
            bpy.ops.object.convert(target='MESH')
            ob.select_set(False)
            mesh_objs.append(bpy.context.view_layer.objects.active)
        elif ob.type == 'MESH':
            if ob.modifiers:
                ob.data = ob.data.copy()
                bpy.context.view_layer.objects.active = ob
                for mod in list(ob.modifiers):
                    try:
                        bpy.ops.object.modifier_apply(modifier=mod.name)
                    except Exception:
                        pass
            mesh_objs.append(ob)

    # Make single-user mesh data before join so shared caches aren't corrupted
    for ob in mesh_objs:
        if ob.data and ob.data.users > 1:
            ob.data = ob.data.copy()

    if len(mesh_objs) >= 1:
        # Join into a clean identity-transform target mesh located at root_obj
        # so no child's scale/rotation distorts the combined geometry!
        bpy.context.view_layer.update()
        target_mesh = bpy.data.meshes.new(root_obj.name + '_Mesh')
        target_obj = bpy.data.objects.new(root_obj.name + '_Mesh', target_mesh)
        group.objects.link(target_obj)
        target_obj.matrix_world = root_obj.matrix_world.copy()
        bpy.context.view_layer.update()

        bpy.ops.object.select_all(action='DESELECT')
        for ob in mesh_objs:
            ob.select_set(True)
        target_obj.select_set(True)
        bpy.context.view_layer.objects.active = target_obj
        bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.parent = root_obj
        joined.matrix_parent_inverse = root_obj.matrix_world.inverted()
        joined.matrix_world = root_obj.matrix_world.copy()

    # Clean up empty intermediate containers (excluding preserved sub-roots)
    def prune_empties(obj):
        for ch in list(obj.children):
            if ch in preserve:
                continue
            prune_empties(ch)
            if ch.type == 'EMPTY' and len(ch.children) == 0:
                bpy.data.objects.remove(ch, do_unlink=True)

    prune_empties(root_obj)


def new_scene(name):
    global scene, group, cache
    R.seed(2026)
    cache = {}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = name
    group = scene.collection
    paints()
    return scene


def export_glb(filename):
    filepath = str(OUT_DIR / filename)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_materials='EXPORT',
        export_yup=True,
        export_normals=True,
        export_texcoords=False,
        export_cameras=False,
        export_lights=False,
    )
    size_kb = (OUT_DIR / filename).stat().st_size / 1024
    print(f'Exported {filename}: {size_kb:.1f} KB')


def build_keepsakes():
    new_scene('mail')
    pb = postbox((0, 0, 0), with_envelope=True)
    env = next(c for c in pb.children if c.name == 'Interactive_Postbox_Envelope')
    convert_and_merge_group(env)
    convert_and_merge_group(pb, preserve_children=[env])
    export_glb('mail.glb')

    new_scene('book')
    bk = book(loc=(0, 0, 0.02), rot=(0, 0, rad(-14)), hinged=True)
    cov = next(c for c in bk.children if c.name == 'Interactive_Book_Cover')
    convert_and_merge_group(cov)
    convert_and_merge_group(bk, preserve_children=[cov])
    export_glb('book.glb')

    new_scene('house')
    hs = house((0, 0, 0), hinged_door=True)
    door = next(c for c in hs.children if c.name == 'Interactive_PostOffice_Door')
    chim = next(c for c in hs.children if c.name == 'Interactive_Chimney')
    convert_and_merge_group(door)
    convert_and_merge_group(chim)
    convert_and_merge_group(hs, preserve_children=[door, chim])
    export_glb('house.glb')


def build_station():
    new_scene('station')
    env_root = part('Environment_Valley', (0, 0, 0))
    terrain(env_root)

    hs = house((0.47, 0.54, 0), rad(-9), hinged_door=True)
    pb = postbox((-3.36, -2.55, 0.029), rad(21), with_envelope=True)

    # Cozy snow-dusted wooden reading post & gold-foil Adieu 2026 album on the right foreground
    bench = part('Interactive_Book_Bench', (3.05, -2.72, 0.0), rot=(0, 0, rad(-18)))
    cyl('Stump', (0, 0, 0.34), 0.44, 0.68, wood, bench, 18)
    cyl('Stump top', (0, 0, 0.69), 0.46, 0.06, cream, bench, 18)
    for i in range(6):
        a = i * TAU / 6
        ball('Stump snow', (0.42 * cos(a), 0.42 * sin(a), 0.06), (0.2, 0.18, 0.12), snow, bench, 8)
    bk = book(loc=(0.0, -0.02, 0.72), rot=(rad(16), rad(-4), rad(-12)), scale=0.33, name='Interactive_Book', hinged=True)
    bk.parent = bench

    lamp_r = lamp(3.77, -1.711, 3.48, name='Interactive_Lantern_R')
    lamp_l = lamp(-5.91, -0.38, 2.82, name='Interactive_Lantern_L')

    fence(4.22, -2.2, 12, 0.295, env_root)
    fence(-7.63, -0.52, 11, -0.218, env_root)

    trees_l = part('Interactive_Trees_L', (0, 0, 0))
    trees_r = part('Interactive_Trees_R', (0, 0, 0))
    for s in (-1, 1):
        for j in range(7):
            x = (0.34 + j * 1.92 + R.uniform(-0.3, 0.3)) * s
            y = R.uniform(4, 6.12)
            fir(x, y, R.uniform(1.8, 3.32), parent=trees_l if x < 0 else trees_r)
    for x, y, h, lit in [
        (-10.9, 1, 6.18, 0), (-8.44, 1.3, 4.31, 0), (-7.23, -0.2, 5.59, 1),
        (-4.89, 0.97, 4.15, 1), (-3.21, 1.81, 3.34, 0), (3.97, 2.9, 4.26, 0),
        (5.51, 0.74, 5.77, 1), (7.81, 1.72, 4.07, 0), (9.72, -0.185, 6.241, 1),
        (-8.44, -4.71, 3.516, 0), (8.47, -4.1, 3.992, 0),
        (6.32, -3.53, 1.53, 0), (-5.26, -3.413, 1.49, 0),
    ]:
        fir(x, y, h, lit, parent=trees_l if x < 0 else trees_r)
        ball('Forest floor', (x, y, 0.09), (1.52, 1.14, 0.361), snow, env_root, 10)

    for s in (-1, 1):
        x = s * 7.49
        cyl('Telegraph', (x, -1.31, 2.84), 0.063, 5.667, wood, env_root, 12)
        box('Crossarm', (x, -1.324, 5.11), (0.966, 0.081, 0.104), wood, 0.01, env_root)
        for b in (-1, 1):
            cyl('Insulator', (x + b * 0.358, -1.32, 5.24), 0.043, 0.182, coal, env_root, 10)
        points = []
        for j in range(41):
            t = j / 40
            points.append((x + (s * 2.65 + 0.44 - x) * t, -1.33 + 0.44 * t, 5.34 - 2.68 * t - 1.066 * 4 * t * (1 - t)))
        wire('Festoon cable', points, 0.014, coal, env_root)
        for j in range(1, 40, 3):
            a, b, z = points[j]
            cyl('Base', (a, b, z - 0.069), 0.023, 0.119, coal, env_root, 6)
            ball('Bulb', (a, b, z - 0.15), (0.048, 0.048, 0.069), bulb, env_root, 8)
        for z in (5.24, 5.51):
            wire('Telegraph line', [(x + s * i * 0.25, -1.27, z - 0.261 * sin(i * pi / 20)) for i in range(28)],
                 0.014, coal, env_root)

    for x in (-2.181, 2.589):
        ball('Doorstep drift', (x, -1.86, 0.011), (0.772, 0.34, 0.192), snow, env_root, 10)

    # Merge each interactive semantic unit cleanly while preserving pivots
    door = next(c for c in hs.children if c.name == 'Interactive_PostOffice_Door')
    chim = next(c for c in hs.children if c.name == 'Interactive_Chimney')
    convert_and_merge_group(door)
    convert_and_merge_group(chim)
    convert_and_merge_group(hs, preserve_children=[door, chim])

    pb_env = next(c for c in pb.children if c.name == 'Interactive_Postbox_Envelope')
    convert_and_merge_group(pb_env)
    convert_and_merge_group(pb, preserve_children=[pb_env])

    bk_cov = next(c for c in bk.children if c.name == 'Interactive_Book_Cover')
    convert_and_merge_group(bk_cov)
    convert_and_merge_group(bk, preserve_children=[bk_cov])
    convert_and_merge_group(bench, preserve_children=[bk])

    convert_and_merge_group(lamp_r)
    convert_and_merge_group(lamp_l)
    convert_and_merge_group(trees_l)
    convert_and_merge_group(trees_r)
    convert_and_merge_group(env_root)

    export_glb('station.glb')


if __name__ == '__main__':
    build_keepsakes()
    build_station()
