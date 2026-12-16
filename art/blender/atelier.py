"""Adieu 2026 | miniature of the winter post office
Run with Blender 5.2 in a fresh factory process, see README.md.
All geometry, materials, snow, typography and lighting are built locally.
"""
import os, sys, math, random
from pathlib import Path
import bpy
from mathutils import Vector, Euler
from math import sin, cos, pi, radians as rad

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT/'art'/'blender'
OUT = ROOT/'.scratch'/'atelier'
OUT.mkdir(exist_ok=True, parents=True)
TAU = 2*pi
scene = None
group = None
R = random.Random(2026)
def choose(obj, attr, desired):
    keys = obj.bl_rna.properties[attr].enum_items.keys()
    return next(k for k in keys if k.lower() == desired.lower())

def rgba(h):
    return tuple(((int(h[i:i+2],16)/255 + .055)/1.055)**2.4 for i in (0,2,4))+(1,)

def pigment(name, hexcode, rough=.65, metal=0, emit=0, fibre=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes=True
    nodes,links=mat.node_tree.nodes,mat.node_tree.links
    bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    c=rgba(hexcode)
    mat.diffuse_color=c
    bs.inputs['Base Color'].default_value=c
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    if emit:
        bs.inputs['Emission Color'].default_value=c
        bs.inputs['Emission Strength'].default_value=emit
    if fibre:
        noise=nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value=fibre
        noise.inputs['Detail'].default_value=3
        noise.location=(-530,-240)
        bump=nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value=.24
        bump.inputs['Distance'].default_value=.012
        bump.location=(-220,-250)
        links.new(noise.outputs['Fac'],bump.inputs['Height'])
        links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    return mat

def paints():
    global snow, spruce,leaf, wood,tar, pine, cream,copper,red,scarlet,brass,coal,green,glow,bulb,window,amber, paper,ribbon,blue,spine,cloth,white
    snow=pigment('Powdered snow','f4faff',.78,fibre=90)
    spruce=pigment('Blue spruce','133c38')
    leaf=pigment('New needles','326045')
    wood=pigment('Fir boards','824326',.76,fibre=56)
    tar=pigment('Tarred roof','352a30')
    pine=pigment('Station green','1e514b',.62,fibre=90)
    cream=pigment('Buttermilk paint','fae2b8',.58,fibre=72)
    copper=pigment('Chimney brick','9e4230',.83,fibre=48)
    red=pigment('Post red','d42a18',.32,.12,fibre=125)
    scarlet=pigment('Dark enamel','9b1f12',.31,.18)
    brass=pigment('Pressed brass','f2b452',.31,.55)
    coal=pigment('Black iron','23252a',.42,.43)
    green=pigment('Evergreen velvet','214d38',.84)
    glow=pigment('Lamp light','ffbc53',.4,emit=5)
    bulb=pigment('Fairy light','ffdf97',.4,emit=9)
    window=pigment('Warm glass','ffad46',.24,emit=2.3)
    amber=pigment('Tungsten','ff822c',.32,emit=2)
    paper=pigment('Correspondence','ffefca',.86,fibre=112)
    ribbon=pigment('Tartan silk','c13317',.52)
    blue=pigment('Midnight','16405a')
    spine=pigment('Cloth spine','581e19',.9,fibre=100)
    cloth=pigment('Red linen','a2311e',.9,fibre=120)
    white=pigment('Fresh snow','fffcf2')

def part(name,loc,data=None,parent=None,rot=(0,0,0)):
    ob=bpy.data.objects.new(name,data)
    group.objects.link(ob)
    ob.parent=parent
    ob.location=loc
    ob.rotation_euler=rot
    return ob

def geom(name, verts, faces, mat, smooth=False):
    g=bpy.data.meshes.new(name)
    g.from_pydata(verts,[],faces)
    g.update()
    if mat:g.materials.append(mat)
    if smooth:
        g.polygons.foreach_set('use_smooth',[True]*len(g.polygons))
    return g

def bevel(ob,r):
    if r>0:
        m=ob.modifiers.new('Soft cut',type='BEVEL')
        m.width=r
        m.segments=3
        m.harden_normals=True
        ob.modifiers.new('Weighted normals',type='WEIGHTED_NORMAL')
    return ob

def box(name,loc,dims,mat,r=.01,p=None,rot=(0,0,0)):
    key=('box',tuple(dims),mat.name)
    if key not in cache:
        a,b,c=[x*.5 for x in dims]
        v=[(i*a,j*b,k*c) for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
        f=[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
        cache[key]=geom(name,v,f,mat)
    return bevel(part(name,loc,cache[key],p,rot),r)

def turned(name,loc,profile,mat,p=None,n=32,rot=(0,0,0)):
    key=('turned',tuple(profile),n,mat.name)
    if key not in cache:
        v=[(r*cos(TAU*j/n),r*sin(TAU*j/n),z) for r,z in profile for j in range(n)]
        f=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(profile)-1) for j in range(n)]
        f.extend([tuple(range(n-1,-1,-1)),tuple(range(len(v)-n,len(v)))])
        cache[key]=geom(name,v,f,mat,True)
    return part(name,loc,cache[key],p,rot)

def cyl(name,loc,r,h,mat,p=None,n=32,rot=(0,0,0)):
    a=min(.015,r*.18,h*.16)
    return turned(name,loc,[(r-a,-h/2),(r,-h/2+a),(r,h/2-a),(r-a,h/2)],mat,p,n,rot)

def ball(name,loc,s,mat,p=None,n=12):
    h=n//2+2
    o=turned(name,loc,[(max(.003,sin(pi*j/h)),-cos(pi*j/h)) for j in range(h+1)],mat,p,n)
    o.scale=s if isinstance(s,tuple) else (s,s,s)
    return o

def wire(name,pts,w,mat,p=None,loop=False):
    curve=bpy.data.curves.new(name,type='CURVE')
    curve.dimensions=choose(curve,'dimensions','3D')
    curve.bevel_depth=w
    curve.bevel_resolution=2
    sp=curve.splines.new('POLY')
    sp.points.add(len(pts)-1)
    for po,v in zip(sp.points,pts): po.co=(*v,1)
    sp.use_cyclic_u=loop
    curve.materials.append(mat)
    return part(name,(0,0,0),curve,p)

def label(text,loc,size,mat,p,rot=(pi/2,0,0)):
    d=bpy.data.curves.new(text,type='FONT')
    d.align_x=choose(d,'align_x','CENTER')
    d.align_y=choose(d,'align_y','CENTER')
    d.body=text
    d.size=size
    d.space_character=1.12
    d.extrude=.004
    d.bevel_depth=.0015
    d.materials.append(mat)
    return part(text,loc,d,p,rot)

def light(loc,energy,hue,size=1,p=None,at=None):
    kind='AREA' if at else 'POINT'
    d=bpy.data.lights.new('Practical' if not at else 'Softbox',type=kind)
    d.energy=energy
    d.color=rgba(hue)[:3]
    if at:d.size=size
    else:d.shadow_soft_size=size
    o=part(d.name,loc,d,p)
    if at:o.rotation_euler=(Vector(at)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    return o

def postbox(loc,angle=0):
    p=part('Pillar letter box',loc,rot=(0,0,angle))
    turned('Cast base',(0,0,0),[(.55,0),(.59,.12),(.59,.18),(.54,.24),(.51,.26),(.5,.48),(.47,.52)],coal,p,64)
    cyl('Painted body',(0,0,1.19),.476,1.54,red,p,64)
    for z,r,h,m in ((.48,.51,.09,scarlet),(1.45,.49,.04,scarlet),(1.93,.5,.071,scarlet),(2.025,.569,.13,red)):
        cyl('Rolled edge',(0,0,z),r,h,m,p,64)
    turned('Cap',(0,0,2.05),[(.6,0),(.62,.054),(.58,.114),(.42,.19),(.22,.237),(.02,.269)],red,p,64)
    turned('Snow cap',(0,0,2.13),[(.58,0),(.625,.045),(.617,.1),(.54,.18),(.34,.246),(.1,.288),(.007,.29)],snow,p,64)
    for i in range(7):
        a=i*.83
        ball('Snow drip',(.55*sin(a),-.55*cos(a),2.19),(.1,.1,R.uniform(.065,.14)),snow,p)
    box('Aperture',(0,-.474,1.673),(.705,.16,.25),scarlet,.038,p)
    box('Letter slot',(0,-.56,1.67),(.6,.04,.116),coal,.02,p)
    box('Rain cover',(0,-.55,1.826),(.8,.34,.065),red,.026,p,(.14,0,0))
    box('Dusting',(0,-.54,1.864),(.76,.29,.055),snow,.026,p,(.14,0,0))
    box('Door',(0,-.463,.996),(.613,.116,.849),scarlet,.055,p)
    box('Door panel',(0,-.51,.996),(.555,.06,.79),red,.044,p)
    label('POST',(0,-.546,1.252),.148,cream,p)
    box('Plate',(0,-.553,.985),(.426,.033,.279),brass,.017,p)
    box('Plate insert',(0,-.572,.985),(.387,.007,.238),paper,0,p)
    label('ADIEU',(0,-.579,1.025),.074,coal,p)
    label('2026',(0,-.579,.94),.071,coal,p)
    cyl('Keyhole',(.19,-.547,.715),.043,.044,brass,p,24,(pi/2,0,0))
    for i in range(9):
        a=i*TAU/9
        ball('Drift',(.51*sin(a),.5*cos(a),.05),(.24,.22,R.uniform(.09,.24)),snow,p)
    return p

def book():
    p=part('December album',(0,0,.02),rot=(0,0,rad(-14)))
    for j in range(15):box('Folio',(.015,0,.087+j*.024),(2.05,2.72,.0238),paper,.01,p)
    for z in (.047,.47): box('Linen board',(0,0,z),(2.21,2.83,.088),cloth,.04,p)
    box('Binding',(-1.01,0,.25),(.23,2.84,.517),spine,.083,p)
    for w,h in ((.908,1.255),(.86,1.205)):
        wire('Gilded line',[(.08+i*w,j*h,.519) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]],.009,brass,p,True)
    for y in (-1.05,-.985,.985,1.05):box('Band',(-1.012,y,.26),(.236,.029,.528),brass,.013,p)
    label('2026',(.08,0,.522),.475,brass,p,(0,0,0))
    label('A D I E U',(.08,.39,.521),.138,cream,p,(0,0,0))
    for x,y,r in [(.08,-.575,.245),(-.246,-.575,.085),(.406,-.575,.085),(.08,.855,.11)]:
        wire('Gold leaf',[(x+cos(i*pi/4)*r*(.24 if i%2 else 1), y+sin(i*pi/4)*r*(.24 if i%2 else 1),.525) for i in range(8)],.013,brass,p,True)
    box('Bookmark',(.48,-1.493,.13),(.155,.56,.026),pine,.006,p,(0,0,-.15))
    box('Elastic',(.801,0,.25),(.086,2.862,.55),spine,.03,p)
    return p

def pane(parent,x,z,w=1,h=1.34,curtain=True):
    p=part('Sash',(x,-1.58,z),parent=parent)
    box('Recess',(0,.01,0),(w+.18,.1,h+.21),wood,.032,p)
    box('Light',(0,-.05,0),(w,.08,h),window,.025,p)
    for i in (-1,1):
        box('Jamb',(i*w/2,-.095,0),(.094,.15,h+.2),cream,.012,p)
        box('Jamb',(0,-.09,i*h/2),(w+.15,.146,.091),cream,.012,p)
    for a in (-.166,.166):box('Mullion',(w*a,-.106,0),(.042,.106,h),wood,.009,p)
    box('Rail',(0,-.12,h*.08),(w,.09,.059),wood,.01,p)
    box('Sill',(0,-.177,-h/2-.02),(w+.32,.34,.12),wood,.014,p)
    ball('Sill frost',(0,-.23,-h/2+.04),(w*.62,.154,.075),snow,p)
    if curtain:
        for a in (-1,1):
            box('Shutter',(a*(w*.5+.21),-.062,0),(.253,.084,h*.99),scarlet,.018,p)
            for b in (-1,1):box('Hinge',(a*(w*.5+.21),-.109,.41*b),(.24,.039,.067),coal,.012,p)
        light((0,-.33,0),39,'ff9b3e',.58,p)
        for i in range(4):
            a=R.uniform(-.36,.36)
            h2=R.uniform(.12,.35)
            cyl('Candle',(a,-.22,-h/2+h2/2),.044,h2,cream,p,12)
            ball('Flame',(a,-.22,-h/2+h2),(.025,.025,.061),bulb,p)

def garland(p,a,b,y,z,sag):
    for i in range(85):
        t=i/84
        x=a+(b-a)*t
        zd=z-sag*4*t*(1-t)
        ball('Cedar',(x,y+R.random()*.04,zd),(.096,.087,.088+R.random()*.047),R.choice([green,leaf,spruce]),p,8)
        if i%5==1:
            ball('Bauble',(x,y-.09,zd-.043),.055,red if i%2 else brass,p)
        if i%4==0:
            ball('Festoon',(x,y-.103,zd+.018),.037,bulb,p)

def house(loc,angle=0):
    p=part('Gable | Post Office',loc,rot=(0,0,angle))
    box('Stone plinth',(0,0,.122),(5.41,3.35,.34),tar,.047,p)
    box('Shell',(0,0,1.45),(5.2,3.1,2.69),wood,.03,p)
    for j in range(15):
        z=.3+j*.17
        box('Lap siding',(0,0,z),(5.24,3.16,.18),pine,.021,p)
    for x in (-2.575,2.575):
        for y in (-1.54,1.54):box('Corner batten',(x,y,1.45),(.159,.18,2.55),cream,.013,p)
    for x in (-1.661,1.661):pane(p,x,1.42)
    for side in (-1,1):
        q=part('End wall',(side*1.055,0,0),parent=p,rot=(0,0,side*pi/2))
        pane(q,0,1.43,1.37,1.35,False)
    # Ridge along x. The front dormer intersects the roof cleanly above the sign.
    for i in (-1,1):
        slope=(rad(-34)*i,0,0)
        box('Roof boards',(0,i*.94,3.239),(5.888,2.41,.235),tar,.039,p,slope)
        box('Snow blanket',(0,i*.98,3.407),(5.99,2.444,.237),snow,.104,p,slope)
        for j in range(50):ball('Eave snow',(-2.86+j*.116,i*1.92,2.754),(.15,.14,R.uniform(.09,.18)),snow,p,10)
        box('Eave',(0,i*1.9,2.582),(5.945,.153,.16),cream,.024,p)
        for side in (-1,1):
            box('Barge board',(side*2.885,i*.94,3.207),(.14,2.51,.24),cream,.036,p,slope)
    ball('Snow ridge',(0,0,4.041),(3.03,.18,.15),snow,p,56)
    for s in (-1,1):
        g=geom('Gable',[(s*2.59,y,z) for y,z in [(-1.64,2.6),(1.64,2.6),(0,3.85)]],[(0,1,2)],pine)
        part('Gable',(0,0,0),g,p)
    for j in range(12):
        z=2.37+j*.129
        box('Porch gable',(0,-1.584,z),(max(.12,2.44-j*.203),.793,.145),pine,.012,p)
    for i in (-1,1):
        e=(0,rad(49)*i,0)
        box('Porch roof',(.691*i,-1.51,3.169),(2.26,1.53,.16),wood,.028,p,e)
        box('Gable snow',(.713*i,-1.517,3.307),(2.294,1.56,.194),snow,.075,p,e)
        box('Verge',(.692*i,-2.28,3.18),(2.287,.085,.167),cream,.013,p,e)
        box('Timber post',(.93*i,-1.977,1.369),(.163,.185,2.501),wood,.016,p)
        for z in (.38,2.25):box('Capital',(.93*i,-1.977,z),(.25,.232,.109),cream,.016,p)
    for j in range(3):box('Step',(0,-2.53+j*.23,.052+j*.085),(2.29-j*.09,.56,.148),wood,.03,p)
    box('Door trim',(0,-1.679,1.274),(1.253,.212,2.155),cream,.026,p)
    box('Door',(0,-1.761,1.247),(1.076,.163,2.112),scarlet,.016,p)
    box('Door glass',(0,-1.853,1.662),(.82,.04,.924),window,.012,p)
    for i in (-1,1):
        box('Bar',(.167*i,-1.895,1.662),(.034,.039,.927),wood,.004,p)
        box('Rail',(0,-1.889,1.662+i*.156),(.846,.044,.04),wood,.004,p)
        box('Panel',(.223*i,-1.851,.735),(.351,.055,.688),red,.022,p)
    ball('Brass handle',(.416,-1.933,1.099),.071,brass,p)
    for i in range(32):
        a=i*TAU/32
        ball('Wreath',(.292*cos(a),-1.967,1.604+.29*sin(a)),(.086,.08,.096),green if i%2 else leaf,p,10)
        if i%4==0:ball('Berry',(.286*cos(a),-2.047,1.604+.29*sin(a)),.047,red,p)
    for i in (-1,1):ball('Bow',(.086*i,-2.084,1.312),(.113,.066,.088),ribbon,p)
    box('Gilt border',(0,-2.162,2.604),(2.203,.167,.532),brass,.052,p)
    box('Name board',(0,-2.25,2.604),(2.12,.06,.447),scarlet,.04,p)
    label('POST OFFICE',(0,-2.288,2.606),.249,cream,p)
    cyl('Round window',(0,-2.009,3.228),.289,.09,cream,p,48,(pi/2,0,0))
    cyl('Glowing rosette',(0,-2.069,3.228),.236,.068,glow,p,48,(pi/2,0,0))
    for i in range(2):box('Crossbar',(0,-2.116,3.228),(.468,.038,.04),wood,.005,p,(0,i*pi/2,0))
    for s in (-1,1):
        garland(p,s*1.15,s*2.89,-2.018,2.526,.178)
        for j in range(11):
            ball('Roof lights',(s*(j*.13+.045),-2.341,3.861-j*.149),.039,bulb,p)
    for i in range(11):
        box('Chimney',(1.794,-.156,3.552+i*.107),(.575,.624,.105),copper,.011,p)
    box('Chimney cap',(1.794,-.156,4.699),(.721,.75,.166),tar,.012,p)
    box('Chimney snow',(1.794,-.156,4.821),(.74,.77,.156),snow,.065,p)
    light((0,-2.707,2.25),80,'ffaa51',.78,p)
    light((0,-2.425,1.032),48,'ff7927',.56,p)
    return p

def setup(name,width,height,span,aim,dist,evening=False):
    global scene,group,cache
    R.seed(2026)
    cache={}
    scene=bpy.data.scenes.new(name)
    group=scene.collection
    if bpy.context.window:bpy.context.window.scene=scene
    scene.world=bpy.data.worlds.new('Evening' if evening else 'Studio')
    scene.world.use_nodes=True
    n=next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND')
    n.inputs['Color'].default_value=rgba('809ecb' if evening else 'ffedda')
    n.inputs['Strength'].default_value=.36 if evening else .6
    try: scene.render.engine='CYCLES'
    except TypeError:raise RuntimeError('Install the Cycles engine included with Blender')
    scene.render.film_transparent=True
    scene.render.resolution_x=width
    scene.render.resolution_y=height
    scene.render.resolution_percentage=100
    scene.cycles.samples=14
    scene.cycles.max_bounces=3
    scene.cycles.use_denoising=True
    scene.cycles.use_adaptive_sampling=True
    scene.cycles.adaptive_threshold=.085
    settings=scene.render.image_settings
    settings.file_format=choose(settings,'file_format','PNG')
    settings.color_mode=choose(settings,'color_mode','RGBA')
    cam=bpy.data.cameras.new('Portrait lens')
    cam.type=choose(cam,'type','ORTHO')
    cam.ortho_scale=span
    scene.camera=part('Camera',Vector(aim)+Vector(dist),cam)
    scene.camera.rotation_euler=(-Vector(dist)).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath='//../../.scratch/atelier/'+name+'.png'
    if not evening:
        light((-4,-6,9),1120,'ffedd0',5,at=aim)
        light((3,4,6),760,'bcdffc',4,at=aim)
    return scene

def archive(name):
    bpy.context.view_layer.update()
    bpy.data.libraries.write(str(ART/(name+'.blend')),{scene},fake_user=True,compress=True)
    print(name, len(scene.objects),'objects')

def keepsakes():
    setup('mail',640,640,3.02,(0,0,1.16),(2.6,-9,2.2))
    postbox((0,0,0))
    archive('mail')
    setup('book',640,640,4.05,(0,-.08,.2),(-2,-6,10))
    book()
    archive('book')
    setup('house',640,640,8.07,(0,0,2.07),(4,-12,4.9))
    house((0,0,0))
    archive('house')

def fir(x,y,h,lit=False,covered=True):
    # Stagger scalloped needle skirts. Match each mantle of snow to its
    # individual branch tips instead of stacking white cones on the tree.
    p=part('Fir tree',(x,y,0))
    p.scale=(h,h,h)
    cyl('Trunk',(0,0,.28),.026,.56,wood,p,10)
    for row in range(7):
        r=.246*(1-row*.115)
        z=.115+row*.117
        n=(12-row)*6
        phi=R.random()*TAU
        pts=[]
        for i in range(n):
            a=TAU*i/n
            lobe=cos(a*(n//6))
            t=r*(.93+.096*lobe+R.uniform(-.051,.051))
            drop=-.061*r*lobe + R.uniform(-.028,.025)*r
            pts.append((cos(a+phi)*t,sin(a+phi)*t,drop))
        for s in range(2 if covered else 1):
            v=[]
            path=[(.014,.22),(.77,.075),(1,0),(.84,.25),(.5,.58),(.08,1.09),(.006,1.1)] if not s else [(.55,.272),(.859,.19),(.912,.224),(.84,.345),(.54,.627),(.165,1.09),(.008,1.13)]
            for k,w in path:
                for dx,dy,dz in pts:
                    v.append((dx*k,dy*k,z+w*(.267-.011*row)+dz*k*2))
            f=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(path)-1) for j in range(n)]
            part('Snow' if s else 'Bough',(0,0,0),geom('Branch',v,f,snow if s else (spruce if row%2==0 else green),True),p)
        if lit:
            for i in range(13-row):
                a=i*TAU/(13-row)+phi
                o=(cos(a)*r*.94,sin(a)*r*.94,z+.046+sin(a*2)*.028)
                ball('Light',o,.008,bulb if i%4 else amber,p,8)
    if covered:ball('Snow tuft',(0,0,.995),(.012,.012,.027),snow,p,10)
    return p

def lamp(x,y,height=3.25):
    p=part('Lantern',(x,y,0))
    p.scale=(height/3.25,)*3
    turned('Foot',(0,0,0),[(.19,0),(.205,.14),(.148,.18),(.119,.49),(.069,.66),(.049,2.55)],coal,p,20)
    for z in (.55,2.32,2.46):cyl('Ring',(0,0,z),.092,.064,brass,p)
    turned('Frame',(0,0,2.48),[(.08,0),(.254,.11),(.25,.16)],coal,p,8)
    turned('Milk glass',(0,0,2.63),[(.174,0),(.258,.42)],glow,p,8)
    for j in range(4):
        a=j*pi/2+pi/4
        wire('Ironwork',[(.2*cos(a),.2*sin(a),2.596),(.284*cos(a),.284*sin(a),3.074)],.019,coal,p)
    turned('Lid',(0,0,3.039),[(.32,0),(.354,.041),(.127,.19),(.041,.21)],coal,p,8)
    turned('Snow',(0,0,3.063),[(.348,.038),(.33,.112),(.135,.239),(.024,.26)],snow,p,16)
    ball('Finial',(0,0,3.36),.063,brass,p)
    light((0,0,2.807),152,'ffb452',.57,p)
    light((0,-.16,.84),49,'ffaf45',.85,p)
    ball('Drift',(.068,0,.09),(.48,.47,.19),snow,p)
    return p

def fence(x,y,n,ang):
    p=part('Garden fence',(x,y,0),rot=(0,0,ang))
    w=(n-1)*.36
    for h in (.317,.736):box('Rail',(w/2,0,h),(w,.105,.129),wood,.017,p)
    for i in range(n):
        h=R.uniform(.85,1)
        box('Picket',(i*.36,-.078,h*.5),(.219,.089,h),wood,.02,p,(0,R.uniform(-.03,.03),0))
        ball('Picket snow',(i*.36,-.078,h),(.157,.144,.087),snow,p)
    for i in range(n//3):
        ball('Fence drift',(i*1.064+.14,-.108,.06),(.72,.447,R.uniform(.15,.323)),snow,p)
    return p

def terrain():
    n=141
    v=[]
    for j in range(85):
        y=-23+j*.39
        for i in range(n):
            x=(i-70)*.25
            slope=max(0,min(1,(abs(x)-2.65)*.288))
            z=.042*sin(x*2.4+y*.812)*cos(y*1.438)+.025*sin(y*3.13+x*1.6)
            z+=slope*(.13+.143*cos(x*1.3)*sin(y*.7)+.07*sin(y*2.004))
            if y>1:z+=.056*(y-1)*(1.5+sin(x*.69))
            if y<-5:z+=max(0,(-5-y)*.041)
            v.append((x,y,z))
    f=[(j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i) for j in range(84) for i in range(n-1)]
    part('Valley',(0,0,-.054),geom('Valley',v,f,snow,True))
    for s in (-1,1):
        for j in range(34):
            a=R.uniform(.28,1.1)
            x=R.uniform(3.9,13.8)*s
            y=R.uniform(-7.35,4.3)
            ball('Bank',(x,y,.062),(a*1.56,a,.51*a),snow,None,20)
    for j in range(13):
        x=-.03-.066*j+.526*sin(j*.48)+(.134 if j%2 else -.134)
        y=-2.895-j*.413
        ob=ball('Boot print',(x,y,-.014),(.084,.181,.028),track)
        ob.rotation_euler.z=cos(j*.48)*.4+(.153 if j%2 else -.153)

def landscape():
    global track
    setup('station',2400,1080,23,(0,0,1.05),(0,-29,7.6),True)
    track=pigment('Ice','829db9')
    terrain()
    house((.47,.54,0),rad(-9))
    postbox((-3.36,-2.55,.029),rad(21))
    lamp(3.77,-1.711,3.48)
    lamp(-5.91,-.38,2.82)
    fence(4.22,-2.2,12,.295)
    fence(-7.63,-.52,11,-.218)
    for s in (-1,1):
        for j in range(7):
            x=(.34+j*1.92+R.uniform(-.3,.3))*s
            y=R.uniform(4,6.12)
            fir(x,y,R.uniform(1.8,3.32))
    for x,y,h,lit in [(-10.9,1,6.18,0),(-8.44,1.3,4.31,0),(-7.23,-.2,5.59,1),
                       (-4.89,.97,4.15,1),(-3.21,1.81,3.34,0),(3.97,2.9,4.26,0),
                       (5.51,.74,5.77,1),(7.81,1.72,4.07,0),(9.72,-.185,6.241,1),
                       (-8.44,-4.71,3.516,0),(8.47,-4.1,3.992,0),
                       (6.32,-3.53,1.53,0),(-5.26,-3.413,1.49,0)]:
        fir(x,y,h,lit)
        ball('Forest floor',(x,y,.09),(1.52,1.14,.361),snow)
    for s in (-1,1):
        x=s*7.49
        cyl('Telegraph',(x,-1.31,2.84),.063,5.667,wood)
        box('Crossarm',(x,-1.324,5.11),(.966,.081,.104),wood)
        for b in (-1,1):
            cyl('Insulator',(x+b*.358,-1.32,5.24),.043,.182,coal)
        points=[]
        for j in range(101):
            t=j/100
            points.append((x+(s*2.65+.44-x)*t,-1.33+.44*t,5.34-2.68*t-1.066*4*t*(1-t)))
        wire('Festoon cable',points,.012,coal)
        for j in range(1,100,6):
            a,b,z=points[j]
            cyl('Base',(a,b,z-.069),.023,.119,coal,None,8)
            ball('Bulb',(a,b,z-.15),(.048,.048,.069),bulb)
            if j%18==1:light((a,b,z-.179),6,'ff9625',.123)
        for z in (5.24,5.51):
            wire('Telegraph line',[(x+s*i*.25,-1.27,z-.261*sin(i*pi/20)) for i in range(28)],.014,coal)
    for x in (-2.181,2.589):
        ball('Doorstep drift',(x,-1.86,.011),(.772,.34,.192),snow)
    light((-6,-6,11),1330,'aecaff',7,at=(0,0,0))
    light((6,5,8),1920,'65a8ff',5,at=(0,1,1))
    light((-3.55,-4.6,2.35),59,'ffbd73',1.1)
    light((-.4,-5.2,6.441),292,'fff2db',4.7,at=(0,0,2.92))
    archive('station')

def finish():
    """Save an editable studio with the four sets in the scene switcher."""
    sets = {'book', 'house', 'mail', 'station'}
    if bpy.data.filepath or {s.name for s in bpy.data.scenes} != sets | {'Scene'}:
        raise RuntimeError('Use a new Blender factory session for the atelier')
    factory = bpy.data.scenes['Scene']
    if {o.name for o in factory.objects} != {'Camera', 'Cube', 'Light'}:
        raise RuntimeError('The startup scene has been modified')
    for key in sets:
        shot = bpy.data.scenes[key]
        shot.use_fake_user = True
        shot.render.filepath = '//../../.scratch/atelier/' + key + '.png'
    if bpy.context.window:
        bpy.context.window.scene = bpy.data.scenes['station']
    bpy.data.scenes.remove(factory)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                region = area.spaces.active.region_3d
                region.view_perspective = choose(region, 'view_perspective', 'CAMERA')
    bpy.ops.wm.save_as_mainfile(filepath=str(ART/'Adieu-2026.blend'), copy=True, compress=True)

if __name__=='__main__':
    paints()
    keepsakes()
    landscape()
    finish()
