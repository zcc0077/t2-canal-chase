"""Blender geometry for the Road Ranger before and after it hits the low overpass."""

from collections import defaultdict
from math import cos, pi, sin
from random import Random

import bmesh
import bpy
from mathutils import Vector


WHEEL_X = 1.03
AXLE_Y = (2.75, -1.00, -2.20)
WHEEL_RADIUS = .49


def _linear(channel):
    return channel / 12.92 if channel <= .04045 else ((channel + .055) / 1.055) ** 2.4


def _material(name, hex_color, roughness, metallic=0, emission=0):
    key = f"Truck {name}"
    mat = bpy.data.materials.get(key) or bpy.data.materials.new(key)
    color = (*(_linear(int(hex_color[i:i + 2], 16) / 255) for i in (0, 2, 4)), 1)
    mat.diffuse_color = color
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Emission Color"].default_value = color
    shader.inputs["Emission Strength"].default_value = emission
    return mat


def _empty(name, parent=None, location=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    return obj


class _Batch:
    """Coalesce a rigid group into one mesh per material to limit glTF draw calls."""

    def __init__(self, parent, materials):
        self.parent = parent
        self.materials = materials
        self.geometry = defaultdict(lambda: ([], [], []))

    def add(self, material, vertices, faces, smooth=False):
        out_vertices, out_faces, out_smooth = self.geometry[material]
        base = len(out_vertices)
        out_vertices.extend(vertices)
        out_faces.extend(tuple(base + index for index in face) for face in faces)
        out_smooth.extend([smooth] * len(faces) if isinstance(smooth, bool) else smooth)

    def sheet(self, material, points):
        self.add(material, points, [tuple(range(len(points)))])

    def prism(self, material, profiles, smooth=False):
        sides = len(profiles[0])
        vertices = [point for ring in profiles for point in ring]
        faces = [tuple(reversed(range(sides)))]
        for row in range(len(profiles) - 1):
            a, b = row * sides, (row + 1) * sides
            for i in range(sides):
                next_i = (i + 1) % sides
                faces.append((a + i, a + next_i, b + next_i, b + i))
        faces.append(tuple(range(len(vertices) - sides, len(vertices))))
        self.add(material, vertices, faces, [False] + [smooth] * (len(faces) - 2) + [False])

    def box(self, material, center, size, bevel=0):
        x, y, z = center
        a, b, c = (value / 2 for value in size)
        if bevel:
            r = min(bevel, a * .65, b * .65, c * .65)
            outline = [(-a+r, -b), (a-r, -b), (a, -b+r), (a, b-r),
                       (a-r, b), (-a+r, b), (-a, b-r), (-a, -b+r)]
            flat = [(px * (1-r/a), py * (1-r/b)) for px, py in outline]
            rings = [(-c, flat), (-c+r, outline), (c-r, outline), (c, flat)]
        else:
            outline = [(-a, -b), (a, -b), (a, b), (-a, b)]
            rings = [(-c, outline), (c, outline)]
        self.prism(material, [[(x+px, y+py, z+height) for px, py in ring] for height, ring in rings])

    def side_panel(self, material, side, yz, x=1.265, thickness=.045):
        self.prism(material, [[(side * xx, y, z) for y, z in yz]
                              for xx in (x-thickness, x)])

    def front_panel(self, material, xz, y, thickness=.055):
        self.prism(material, [[(x, yy, z) for x, z in xz] for yy in (y-thickness, y)])

    def bar(self, material, start, end, width, depth=None):
        depth = width if depth is None else depth
        direction = Vector(end) - Vector(start)
        rotation = direction.to_track_quat('Z', 'Y')
        ring = [(-width/2, -depth/2, 0), (width/2, -depth/2, 0),
                (width/2, depth/2, 0), (-width/2, depth/2, 0)]
        self.prism(material, [[tuple(Vector(point) + rotation @ Vector(offset)) for offset in ring]
                              for point in (start, end)])

    def pipe(self, material, points, radius, segments=12):
        rings = []
        previous_side = None
        for i, point in enumerate(points):
            tangent = (Vector(points[min(i+1, len(points)-1)]) - Vector(points[max(i-1, 0)])).normalized()
            side = (previous_side - tangent * previous_side.dot(tangent)).normalized() if previous_side is not None else tangent.orthogonal().normalized()
            up = tangent.cross(side).normalized()
            previous_side = side
            rings.append([tuple(Vector(point) + radius * (side * cos(2*pi*j/segments) + up * sin(2*pi*j/segments)))
                          for j in range(segments)])
        self.prism(material, rings, smooth=True)

    def profile(self, material, rings, segments=36, close=False):
        """Surface of revolution around local X for tire shoulders, rims and hubs."""
        vertices, indices = [], []
        for x, radius in rings:
            base = len(vertices)
            if radius == 0:
                vertices.append((x,0,0))
                indices.append([base] * segments)
            else:
                vertices.extend((x,radius*cos(2*pi*j/segments),radius*sin(2*pi*j/segments)) for j in range(segments))
                indices.append(list(range(base,base+segments)))
        faces = []
        intervals = len(rings) if close else len(rings)-1
        for i in range(intervals):
            a, b = indices[i], indices[(i+1)%len(rings)]
            for j in range(segments):
                k = (j+1) % segments
                faces.append(tuple(dict.fromkeys((a[j],a[k],b[k],b[j]))))
        self.add(material, vertices, faces, smooth=True)

    def ellipsoid(self, material, location, axes, sides=14, slices=7):
        x, y, z = location
        a, b, c = axes
        rings = []
        for i in range(1, slices):
            latitude = pi*(i/slices-.5)
            r = cos(latitude)
            rings.append([(x + r*a*cos(j*2*pi/sides), y + r*b*sin(j*2*pi/sides), z + c*sin(latitude))
                          for j in range(sides)])
        vertices = [(x, y, z-c), *(p for ring in rings for p in ring), (x, y, z+c)]
        faces = [(0, 1+(j+1)%sides, 1+j) for j in range(sides)]
        for i in range(len(rings)-1):
            k = 1 + i*sides
            faces.extend((k+j, k+(j+1)%sides, k+sides+(j+1)%sides, k+sides+j) for j in range(sides))
        k = len(vertices)-1-sides
        faces.extend((k+j, k+(j+1)%sides, len(vertices)-1) for j in range(sides))
        self.add(material, vertices, faces, smooth=True)

    def finish(self):
        for material, (verts, faces, smooth) in self.geometry.items():
            label = f"{self.parent.name} {material}"
            mesh = bpy.data.meshes.new(label)
            mesh.from_pydata(verts, [], faces)
            mesh.update()
            for index, value in enumerate(smooth):
                mesh.polygons[index].use_smooth = value
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(self.materials[material])
            obj = bpy.data.objects.new(label, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = self.parent


def _palette():
    colors = {
        'Deep blue paint': ('26333c', .46, .38), 'Paint edge': ('43525b', .51, .31),
        'Paint shadow': ('19252d', .53, .32), 'Frame steel': ('30322f', .67, .53),
        'Grease': ('181b1a', .76, .12), 'Brushed alloy': ('b1b1a2', .36, .72),
        'Oxidized steel': ('76766a', .6, .61), 'Dust': ('776b58', .85, .15),
        'Bare aluminum': ('c2bfb0', .42, .72), 'Tire': ('2a2826', .88, .04),
        'Tire groove': ('141616', .89, .02), 'Tire edge': ('393630', .85, .035),
        'Rim': ('9b988c', .57, .57), 'Rim inset': ('675f52', .71, .43),
        'Red stripe': ('75534f', .65, .16), 'Blue stripe': ('677c86', .61, .21),
        'Livery lettering': ('7d9ba4', .76, .10),
        'Marker': ('b97027', .36, .08, .055), 'Tail lens': ('87362b', .42, .08, .05),
        'Headlamp': ('e4d8ba', .26, .15, .07), 'Soot': ('242321', .89, .11),
        'Safety paint': ('c6baa0', .68, .15), 'Aged vinyl': ('5d5650', .71, .04),
        'Uniform': ('243038', .74, .02), 'Uniform seam': ('34414a', .74, .02),
        'Skin': ('bd987c', .69, .0), 'Skin shadow': ('926f5b', .74, .0),
        'Hair': ('423728', .85, .0), 'Eye': ('554d43', .61, .0),
        'Windshield': ('345063', .23, .14), 'Window rubber': ('1a2527', .80, .04),
        'Window edge': ('9cabae', .42, .64),
    }
    return {name: _material(name, *values) for name, values in colors.items()}


def _lettering(batch, side, x, y, z, width, height, words, front=False):
    curve = bpy.data.curves.new('Truck lettering template', type='FONT')
    curve.body = words
    curve.align_x = 'CENTER'
    obj = bpy.data.objects.new('Truck lettering template', curve)
    bpy.context.collection.objects.link(obj)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(depsgraph)
    shaped = evaluated.to_mesh()
    u = [vertex.co.x for vertex in shaped.vertices]
    v = [vertex.co.y for vertex in shaped.vertices]
    middle_u, middle_v = (min(u)+max(u))*.5, (min(v)+max(v))*.5
    scale = min(width/(max(u)-min(u)),height/(max(v)-min(v)))
    if front:
        vertices = [(x+(ux-middle_u)*scale,y,z+(vy-middle_v)*scale) for ux,vy in zip(u,v)]
        faces = [tuple(reversed(poly.vertices)) for poly in shaped.polygons]
    else:
        vertices = [(side*x,y+side*(ux-middle_u)*scale,z+(vy-middle_v)*scale) for ux,vy in zip(u,v)]
        faces = [tuple(poly.vertices) for poly in shaped.polygons]
    batch.add('Livery lettering',vertices,faces)
    evaluated.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(curve)


def _wheel(parent, mats, side, index):
    tag = ('F', 'M', 'R')[index]
    suffix = 'L' if side < 0 else 'R'
    axle_position = (side*WHEEL_X, AXLE_Y[index], WHEEL_RADIUS)
    if index == 0:
        steering = _empty(f"{parent.name}_Steer_{suffix}", parent, axle_position)
        pivot = _empty(f"{parent.name}_Wheel_{tag}_{suffix}", steering)
    else:
        pivot = _empty(f"{parent.name}_Wheel_{tag}_{suffix}", parent, axle_position)
    wheel = _Batch(pivot, mats)
    # The outer tire stays centered below its quarter panel. Inner rear twins sit toward the frame.
    centers = (0,) if index == 0 else (0, -side*.255)
    for center in centers:
        tire = [(-.122,.322),(-.144,.398),(-.143,.447),(-.119,.477),(-.095,.49),
                (-.074,.49),(-.071,.484),(-.064,.484),(-.061,.49),(-.024,.49),
                (-.021,.485),(-.012,.485),(-.009,.49),(.031,.49),(.034,.484),
                (.041,.484),(.044,.49),(.080,.49),(.101,.484),(.12,.471),(.143,.436),
                (.144,.377),(.124,.312)]
        wheel.profile('Tire', [(center+x, r) for x, r in tire], close=True)
        for x in (-.140,.141):
            wheel.profile('Tire edge', [(center+x, .420),(center+x*1.016,.427),(center+x,.434)])
        for rib_x in (-.067,-.016,.038):
            for j in range(28):
                angle = (j + rib_x*2) * pi/14
                width = .028
                wheel.sheet('Tire groove', [(center+x, .4905*cos(a), .4905*sin(a))
                                             for x, a in ((rib_x-.028,angle-width),(rib_x-.005,angle),
                                                          (rib_x+.007,angle+width*.8),(rib_x-.008,angle-width*.1))])
    rim_sections = [(.117,.312),(.144,.324),(.153,.31),(.152,.295),(.121,.28),(.093,.216),(.114,.183),(.15,.147),(.157,.0)]
    wheel.profile('Rim', [(side*x, r) for x, r in rim_sections])
    wheel.profile('Rim inset', [(side*x, r) for x, r in ((.096,.211),(.122,.176),(.137,.148))])
    wheel.profile('Brushed alloy', [(side*x,r) for x,r in ((.158,.307),(.161,.311),(.156,.317))])
    wheel.profile('Oxidized steel', [(side*x,r) for x,r in ((.149,.115),(.184,.106),(.192,.076),(.191,0))],24)
    for i in range(8):
        a = i*pi/4
        y, z = cos(a), sin(a)
        wheel.ellipsoid('Grease', (side*.116,y*.241,z*.241),(.007,.041,.031), 10, 5)
        wheel.pipe('Oxidized steel', [(side*.15,y*.133,z*.133),(side*.176,y*.133,z*.133)],.012,6)
    wheel.finish()


def _axles(batch):
    for axle in AXLE_Y:
        batch.pipe('Frame steel',[(-WHEEL_X,axle,.49),(WHEEL_X,axle,.49)],.069)
        batch.ellipsoid('Frame steel',(0,axle,.53),(.235,.182,.154))
        for side in (-1,1):
            x = side*.64
            batch.pipe('Grease',[(x,axle-.44,.62),(x,axle-.23,.51),(x,axle,.475),(x,axle+.23,.51),(x,axle+.44,.62)],.036,8)
            batch.bar('Oxidized steel',(x,axle+.18,.49),(x,axle-.07,.83),.071)
            batch.bar('Frame steel',(x,axle-.18,.61),(x,axle+.18,.61),.097)
    batch.pipe('Oxidized steel',[(0,-1,.49),(0,1.97,.69)],.049,8)
    batch.pipe('Oxidized steel',[(0,-2.2,.49),(0,-1,.49)],.045,8)


def _chassis(batch, intact=False):
    for side in (-1,1):
        x = side*.50
        batch.box('Frame steel',(x,.18,.682),(.21,6.06,.215),.023)
        batch.box('Paint shadow',(x,-.56,.814),(.15,4.47,.08),.012)
    for y in (-2.82,-1.45,-.06,1.27,2.91):
        batch.box('Frame steel',(0,y,.675),(1.48,.14,.17),.012)
    batch.box('Grease',(0,2.05,1.015),(.89,1.69,.78),.061)
    batch.box('Frame steel',(0,2.27,.83),(.93,1.65,.44),.053)
    batch.box('Frame steel',(0,3.08,.86),(2.04,.22,.22),.026)
    batch.box('Grease',(0,2.97,1.48),(.92,.15,1.10),.037)
    if intact:
        batch.box('Brushed alloy',(0,3.503,.82),(2.69,.277,.232),.028)
        batch.box('Bare aluminum',(0,3.638,.921),(2.62,.022,.029),.009)
    else:
        bumper = [(-1.30,3.17),(-.94,3.32),(.02,3.43),(.90,3.39),(1.29,3.28),
                  (1.30,3.50),(.95,3.59),(.01,3.61),(-.99,3.52),(-1.31,3.36)]
        batch.prism('Brushed alloy', [[(x,y,z) for x,y in bumper] for z in (.704,.936)])
        batch.bar('Bare aluminum',(-1.23,3.395,.91),(-.95,3.526,.93),.018,.028)
        batch.bar('Bare aluminum',(-.95,3.526,.93),(.03,3.616,.94),.019,.03)
        batch.bar('Bare aluminum',(.03,3.616,.94),(.93,3.585,.927),.017,.022)
        batch.bar('Oxidized steel',(.93,3.585,.927),(1.27,3.508,.915),.02,.021)
    for side in (-1,1):
        batch.box('Grease',(side*.83,3.553,.83),(.121,.014,.063),.014)
        batch.box('Brushed alloy',(side*.775,3.569,.865),(.025,.017,.024),.006)
        batch.box('Frame steel',(side*.50,3.324,.785),(.14,.33,.08),.012)
    batch.box('Frame steel',(0,-3.23,.69),(1.96,.21,.16),.032)
    batch.box('Brushed alloy',(0,-3.365,.71),(1.92,.075,.089),.012)


def _front(batch):
    xh = 1.22
    front_outline = [(-xh,1.08),(-xh,2.13),(-1.09,2.48),(-.91,2.44),(-.70,2.50),
                     (-.30,2.39),(.12,2.43),(.55,2.46),(.72,2.53),(.95,2.46),
                     (1.18,2.52),(xh,1.20),(.98,1.01),(-.99,1.01)]
    apron = [(x,3.44-.105*abs(x),z) for x,z in front_outline]
    batch.prism('Deep blue paint', [apron,[(x,y-.29,z) for x,y,z in apron]])
    df = [(-1.17,1.36),(-.91,1.28),(-.80,1.65),(-.97,1.90),(-1.17,2.19)]
    batch.front_panel('Paint shadow',df,3.355,.047)
    batch.front_panel('Paint edge',[(.70,1.41),(.99,1.21),(1.19,1.34),(1.20,1.66),(1.09,1.76),(.91,1.56)],3.401,.037)
    batch.front_panel('Soot',[(-.38,2.08),(-.32,2.24),(.32,2.27),(.35,2.10)],3.451,.047)
    for i in range(4):
        y = 3.466 - i*.004
        batch.bar('Frame steel',(-.34,y,2.107+i*.04),(.33,y,2.125+i*.04),.012,.026)
    z_top, z_bottom = 2.036, .984
    grille_corners = [(-.54,z_bottom+.05),(-.49,z_top-.04),(-.41,z_top+.02),(.46,z_top),(.55,z_top-.09),(.54,z_bottom+.09),(.44,z_bottom),(-.44,z_bottom+.002)]
    batch.front_panel('Brushed alloy',grille_corners,3.54,.077)
    inside = [(-.498,1.043),(-.458,1.976),(.496,1.959),(.51,1.074),(.34,1.027),(-.41,1.021)]
    batch.front_panel('Grease',inside,3.555,.026)
    for i in range(23):
        t = i / 22
        z = 1.058+.899*t
        dent = .105 * max(0,1-abs(t-.49)*9)
        points = [(-.492+.022*t,3.562,z),(-.27,3.566,z-.007),(.05,3.573+dent,z-.045*dent/.105),
                  (.29,3.571+dent*.67,z+.018),(.50,3.549,z+.019)]
        batch.pipe('Brushed alloy' if i not in (9,10,11) else 'Oxidized steel',points,.011,6)
    batch.box('Oxidized steel',(.018,3.552,2.012),(.37,.016,.038),.014)
    for side in (-1,1):
        x = side * .925
        shift = -.072 if side < 0 else .02
        corners = [(x-.219,1.184+shift),(x-.20,1.357+shift),(x+.196,1.402-shift*.2),(x+.20,1.219-shift*.45)]
        batch.front_panel('Paint shadow',corners,3.415-.019*side,.092)
        lamp_corners = [(x-.170,1.218+shift),(x-.158,1.337+shift),(x+.159,1.368-shift*.2),(x+.164,1.248-shift*.45)]
        batch.front_panel('Bare aluminum',lamp_corners,3.452-.019*side,.037)
        lens = [(x-.143,1.237+shift),(x-.135,1.326+shift),(x+.142,1.352-shift*.2),(x+.145,1.269-shift*.45)]
        batch.front_panel('Headlamp',lens,3.475-.019*side,.021)
        for row in range(2):
            for col in range(2):
                batch.box('Brushed alloy',(x-.074+col*.145,3.487-.019*side,1.259+row*.049+shift*.67),(.010,.005,.054),.003)
        line = [(side*.586,3.392,1.757),(side*.77,3.376,1.935),(side*1.23,3.319,1.948)]
        batch.pipe('Blue stripe',line,.015,5)
        batch.pipe('Red stripe',[(x,y+.002,z-.033) for x,y,z in line],.008,5)
    # Torn upper edge and exposed wiper hardware once the roof and windshield shear off.
    broken = [(-1.19,3.302,2.43),(-.93,3.28,2.39),(-.71,3.30,2.44),(-.48,3.24,2.35),
              (-.20,3.28,2.32),(.04,3.275,2.41),(.30,3.262,2.36),(.63,3.29,2.43),
              (.78,3.269,2.49),(1.16,3.29,2.46)]
    batch.pipe('Oxidized steel',broken,.039,10)
    batch.pipe('Bare aluminum',[(x,y+.024,z+.006) for x,y,z in broken[1:-1]],.013,8)
    batch.pipe('Grease',[(-.78,3.34,2.35),(-.88,3.344,2.53),(-1.10,3.30,2.618)],.015,8)
    batch.pipe('Grease',[(.33,3.38,2.35),(.54,3.395,2.52),(1.14,3.28,2.57)],.014,8)
    # Buckled wing sheet metal and exposed supports sit above the damaged driver-side lamp.
    batch.prism('Paint edge', [[(x,y,z) for x,y,z in ring] for ring in [
        [(-1.19,3.22,1.24),(-.81,3.42,1.29),(-.73,3.39,1.54),(-1.02,3.41,1.70),(-1.19,3.33,1.58)],
        [(-1.225,3.14,1.28),(-.82,3.33,1.26),(-.76,3.25,1.49),(-1.06,3.20,1.67),(-1.25,3.20,1.51)]]])
    batch.pipe('Bare aluminum',[(-1.21,3.31,1.32),(-1.04,3.42,1.65),(-.90,3.43,1.61),(-.79,3.351,1.41)],.022,8)
    batch.pipe('Soot',[(-1.19,3.28,1.46),(-.94,3.42,1.57),(-.88,3.395,1.40)],.018,8)


def _cab(batch):
    # Upper cab sides survive the impact, framing an exposed cabin and seats.
    for side in (-1,1):
        outline = [(.67,.88),(.67,2.97),(.86,3.06),(1.07,2.90),(1.20,2.57),(2.39,2.45),
                   (3.29,2.52),(3.31,1.21),(3.18,1.02),(3.09,.99),(3.04,1.04),(2.91,1.17),
                   (2.70,1.21),(2.51,1.15),(2.30,.98),(2.22,.78),(1.24,.77),(1.09,.87)]
        batch.side_panel('Deep blue paint',side,outline)
        arch = [(3.20,.85),(3.19,1.02),(3.06,1.17),(2.87,1.27),(2.66,1.29),(2.44,1.23),
                (2.29,1.09),(2.16,.92)]
        batch.pipe('Paint edge',[(side*1.225,y,z) for y,z in arch],.049,10)
        batch.pipe('Grease',[(side*1.187,y,z-.028) for y,z in arch],.037,9)
        door = [(1.16,1.00),(1.16,2.34),(1.25,2.45),(2.25,2.40),(2.56,2.22),(2.56,1.43),(2.29,1.09)]
        batch.side_panel('Paint edge',side,door,1.280,.028)
        batch.side_panel('Deep blue paint',side,[(1.20,1.055),(1.21,2.32),(1.27,2.40),(2.22,2.356),(2.515,2.18),(2.512,1.46),(2.24,1.14)],1.29,.035)
        line = [(.78,1.946),(1.32,1.916),(2.02,1.886),(2.68,1.941),(3.29,1.948)]
        batch.pipe('Blue stripe',[(side*1.298,y,z) for y,z in line],.013,6)
        batch.pipe('Red stripe',[(side*1.298,y,z-.034) for y,z in line],.008,6)
        _lettering(batch,side,1.292,1.826,1.706,.85,.107,'ROAD RANGER')
        _lettering(batch,side,1.292,1.826,1.583,.59,.094,'TOWING')
        batch.box('Brushed alloy',(side*1.304,1.425,2.096),(.037,.223,.042),.009)
        batch.box('Grease',(side*1.311,1.38,1.986),(.020,.049,.087),.009)
        batch.ellipsoid('Oxidized steel',(side*1.324,1.378,2.00),(.006,.018,.016),8,5)
        # Exposed hinges/steps, fender rise, lower cab scuffs.
        for z in (1.31,2.16):
            batch.box('Oxidized steel',(side*1.295,2.548,z),(.035,.086,.097),.009)
        for z in (.64,.78,.95):
            batch.box('Brushed alloy',(side*1.235,1.47,z),(.267,.425,.059),.017)
            for notch in range(5):
                batch.box('Grease',(side*1.285,1.31+notch*.077,z+.032),(.122,.014,.009))
        batch.bar('Oxidized steel',(side*1.348,1.262,.68),(side*1.348,1.262,1.06),.038)
        batch.bar('Oxidized steel',(side*1.353,1.688,.63),(side*1.353,1.688,1.061),.036)
        # The left pillar bends back into the opening. The right side retains a twisted mirror arm.
        profile = [(side*1.178,3.27,2.46),(side*1.097,3.17,2.79),(side*1.17,2.99,3.125-side*.15),
                   (side*1.233,2.66,3.052+side*.10),(side*1.249,2.35,2.935+side*.088)]
        batch.pipe('Oxidized steel',profile,.046,10)
        batch.pipe('Bare aluminum',[(x+side*.023,y,z+.012) for x,y,z in profile],.018,7)
        batch.pipe('Paint shadow',[(side*1.202,2.376,2.431),(side*1.221,1.79,2.561),(side*1.233,1.085,2.97)],.056,10)
        batch.bar('Oxidized steel',(side*1.24,.865,2.93),(side*1.02,.864,3.176+side*.07),.073,.053)
        batch.box('Marker',(side*1.251,3.16,2.893+side*.065),(.120,.10,.057),.015)
        if side > 0:
            batch.pipe('Oxidized steel',[(1.184,2.89,2.54),(1.401,2.835,2.67),(1.471,2.812,2.901)],.024,9)
            batch.box('Paint shadow',(1.467,2.795,2.767),(.183,.078,.244),.026)
            batch.box('Brushed alloy',(1.467,2.754,2.767),(.151,.012,.211),.015)
    roof_fragment = [( -.99,.68,2.97),(-.74,.67,3.086),(-.47,.67,2.950),(-.10,.67,3.041),
                     (.13,.67,2.932),(.48,.67,3.02),(.70,.67,3.11),(1.01,.67,3.17)]
    batch.box('Deep blue paint',(0,.75,1.902),(2.37,.169,2.016),.085)
    batch.prism('Deep blue paint', [[(x,y,z) for x,y,z in roof_fragment] + [(1.01,.67,2.78),(-.99,.67,2.78)],
                                  [(x,y+.075,z) for x,y,z in roof_fragment] + [(1.01,.745,2.78),(-.99,.745,2.78)]])
    batch.pipe('Paint edge',roof_fragment,.037,8)
    _cab_interior(batch)


def _cab_interior(batch):
    batch.box('Paint shadow',(0,1.956,1.49),(2.36,2.30,.20),.042)
    batch.box('Paint shadow',(0,3.021,2.30),(2.26,.39,.19),.06)
    batch.box('Paint edge',(0,2.848,2.355),(2.11,.132,.074),.025)
    for i in range(4):
        batch.box('Grease',(-.796+i*.17,2.824,2.364),(.101,.045,.022),.01)
    for seat_x in (-.66,.63):
        batch.box('Aged vinyl',(seat_x,1.895,1.943),(.617,.563,.171),.076)
        batch.bar('Aged vinyl',(seat_x,1.646,1.96),(seat_x,1.556,2.493),.50,.153)
    # Dashboard wheel with slightly upward-facing rim.
    circle = [(-.658+.236*cos(2*pi*j/28),2.563-.100*sin(2*pi*j/28),2.564+.209*sin(2*pi*j/28)) for j in range(29)]
    batch.pipe('Grease',circle,.026,8)
    for j in (1,9,20):
        batch.bar('Grease',(-.658,2.565,2.564),circle[j],.039,.016)
    batch.pipe('Frame steel',[(-.65,2.58,2.551),(-.654,2.782,2.268)],.043,10)


def _driver(batch):
    # Low-detail model, seen at real cabin scale behind the exposed steering wheel.
    x = -.66
    batch.ellipsoid('Uniform',(x,1.904,2.248),(.236,.146,.350))
    batch.ellipsoid('Uniform',(x,1.997,2.031),(.171,.339,.16))
    batch.ellipsoid('Uniform',(x,1.969,2.487),(.25,.125,.110))
    batch.pipe('Uniform seam',[(x-.12,2.016,2.57),(x-.15,2.048,2.49),(x+.10,2.067,2.50),(x+.118,2.043,2.59)],.025,7)
    batch.ellipsoid('Skin shadow',(x,2.015,2.623),(.067,.069,.104))
    batch.ellipsoid('Skin',(x,2.037,2.754),(.096,.092,.132),18,10)
    batch.ellipsoid('Skin',(x,2.105,2.705),(.074,.043,.073),16,9)
    batch.ellipsoid('Skin',(x,2.134,2.754),(.022,.029,.038),12,7)
    batch.ellipsoid('Hair',(x,2.017,2.837),(.099,.084,.067),16,8)
    batch.ellipsoid('Hair',(x,1.988,2.771),(.089,.047,.088),15,8)
    for side in (-1,1):
        batch.ellipsoid('Skin shadow',(x+side*.091,2.042,2.751),(.021,.022,.035),10,6)
        batch.ellipsoid('Eye',(x+side*.039,2.127,2.776),(.016,.005,.007),10,6)
        batch.pipe('Hair',[(x+side*.024,2.124,2.791),(x+side*.054,2.120,2.792)],.005,7)
        arm = [(x+side*.201,1.971,2.47),(x+side*.252,2.119,2.301),(x+side*.199,2.429,2.54)]
        batch.pipe('Uniform',arm,.091,13)
        batch.ellipsoid('Skin',(x+side*.181,2.481,2.569),(.046,.080,.034),13,7)
        batch.bar('Uniform seam',(x+side*.228,2.066,2.437),(x+side*.230,2.176,2.376),.042,.011)
    batch.ellipsoid('Skin shadow',(x,2.131,2.697),(.029,.004,.006),10,6)


def _wrecker(batch):
    batch.box('Frame steel',(0,-1.18,1.14),(1.13,4.20,.56),.048)
    batch.box('Deep blue paint',(0,-1.18,1.30),(2.51,4.20,.31),.062)
    batch.box('Frame steel',(0,-1.20,1.449),(2.442,4.18,.118),.019)
    # Bed side panels have tool lockers forward of the rear tandems, with arched mudguards.
    for side in (-1,1):
        x = side*1.242
        tool_outline = [(-3.30,1.09),(-3.28,1.56),(-.20,1.56),(-.20,2.09),(.69,2.09),
                        (.69,.88),(.13,.83),(-.33,.85),(-.56,1.02),(-1.03,1.23),(-2.54,1.22),(-2.74,.99),(-3.03,.91)]
        batch.side_panel('Deep blue paint',side,tool_outline,1.281,.085)
        batch.bar('Paint edge',(x,-3.27,1.572),(x,-.23,1.572),.058,.044)
        batch.bar('Paint edge',(x,-.215,2.074),(x,.664,2.074),.052,.049)
        batch.box('Paint edge',(side*1.290,.27,1.434),(.047,.707,.885),.027)
        batch.box('Deep blue paint',(side*1.316,.27,1.434),(.014,.65,.826),.019)
        _lettering(batch,side,1.324,.264,1.681,.415,.131,'24HR')
        _lettering(batch,side,1.324,.264,1.547,.409,.091,'TOWING')
        batch.box('Brushed alloy',(side*1.328,.509,1.462),(.040,.11,.077),.013)
        batch.box('Grease',(side*1.35,.509,1.461),(.011,.060,.036),.004)
        for z in (1.083,1.718):
            batch.box('Oxidized steel',(side*1.325,.005,z),(.025,.057,.101),.008)
        batch.bar('Paint shadow',(x,-3.26,1.444),(x,-.21,1.444),.038,.052)
        batch.box('Grease',(side*.96,-2.825,.712),(.52,.059,.557),.021)
        # Two braided stacks are rooted beside the headboard and end above the peeled cab.
        stack = [(side*.94,.72,1.02),(side*1.025,.692,1.28),(side*1.014,.61,2.71),
                 (side*1.002,.606,3.209+.11*side),(side*1.019,.545,3.30+.08*side)]
        batch.pipe('Oxidized steel',stack,.074,16)
        batch.pipe('Brushed alloy',[(side*1.039,.592,1.627),(side*1.039,.592,2.569)],.105,16)
        for row in range(14):
            for col in range(12):
                angle = (col+.5*(row%2)) * pi/6
                px = side*1.039+.104*cos(angle)
                py = .592+.104*sin(angle)
                z = 1.674 + row*.062
                # Small recessed dark ovals in the stack shroud.
                batch.ellipsoid('Soot',(px,py,z),(.006,.006,.012),6,4)
        batch.pipe('Grease',[(side*1.019,.545,3.299+.08*side),(side*1.019,.544,3.305+.08*side)],.054,16)
        batch.box('Frame steel',(side*.36,.28,1.638),(.229,.47,.172),.03)
        batch.bar('Frame steel',(side*.34,.18,1.65),(side*.34,-2.59,2.485),.179,.223)
        batch.bar('Paint edge',(side*.34,.23,1.795),(side*.34,-2.56,2.57),.064,.11)
        batch.bar('Oxidized steel',(side*.48,-1.67,1.58),(side*.45,-.89,1.95),.117,.093)
        batch.pipe('Brushed alloy',[(side*.48,-.89,1.95),(side*.43,-.32,2.14)],.037,12)
        batch.pipe('Grease',[(side*.48,-1.63,1.67),(side*.61,-1.32,1.85),(side*.52,-.96,2.04),
                             (side*.41,-.28,2.187),(side*.28,-.118,2.30)],.019,8)
        for pin in (-1.12,-2.07):
            batch.pipe('Oxidized steel',[(side*.426,pin,2.42),(side*.447,pin,2.42)],.063,14)
        batch.box('Paint shadow',(side*.60,-2.56,1.527),(.191,.282,.132),.019)
        batch.pipe('Frame steel',[(side*.46,-2.52,2.46),(side*.45,-2.72,2.09),(side*.511,-3.06,1.81)],.052,8)
    batch.box('Frame steel',(0,-2.584,2.577),(1,.23,.174),.024)
    batch.box('Brushed alloy',(0,-2.683,2.60),(.932,.023,.068),.012)
    batch.pipe('Grease',[(-.26,-2.598,2.543),(-.318,-2.776,2.267),(-.321,-2.984,1.847)],.024,9)
    batch.pipe('Oxidized steel',[(-.32,-2.984,1.847),(-.31,-3.11,1.677),(-.28,-3.212,1.632),(-.235,-3.235,1.700)],.043,9)
    batch.pipe('Brushed alloy',[(.32,-2.586,2.565),(.344,-2.771,2.212),(.368,-2.962,1.944)],.025,9)
    batch.box('Frame steel',(0,-2.994,1.331),(1.67,.25,.182),.033)
    batch.box('Grease',(0,-3.302,1.296),(2.52,.098,.428),.044)
    for i in range(3):
        z = 1.14+i*.118
        for side in (-1,1):
            batch.bar('Safety paint',(0,-3.355,z-.065),(side*.992,-3.355,z+.065),.056,.035)
    for side in (-1,1):
        for z in (1.20,1.389):
            x = side*1.15
            batch.pipe('Oxidized steel',[(x,-3.35,z),(x,-3.377,z)],.070,18)
            batch.pipe('Tail lens',[(x,-3.378,z),(x,-3.391,z)],.052,18)
        batch.box('Marker',(side*1.301,-3.049,1.443),(.041,.118,.044),.011)
    batch.box('Brushed alloy',(0,-3.365,1.012),(.274,.048,.084),.009)
    batch.box('Safety paint',(0,-3.393,1.015),(.236,.007,.061),.005)


def _wear(batch):
    rng = Random(14037)
    # Low, warm abrasion around tool boxes and fenders. Flat paint chips hug the body panels.
    for side in (-1,1):
        for _ in range(46):
            y = rng.uniform(-3.27,2.23)
            z_min = 1.12 if y < -2.70 or y > -.16 else 1.28
            z = rng.uniform(z_min,1.50)
            x = 1.285 if y < -.15 else 1.333 if y < .57 else 1.293
            length = rng.uniform(.011,.092)
            height = rng.uniform(.004,.019)
            points = [(side*x,y,z),(side*x,y+length,z+height*.3),
                      (side*x,y+length*.87,z+height),(side*x,y-length*.27,z+height*.47)]
            batch.sheet('Dust' if rng.random()<.69 else 'Oxidized steel',points)
        for _ in range(12):
            y = rng.uniform(1.21,2.16)
            z = rng.uniform(1.87,2.233)
            length = rng.uniform(.018,.104)
            batch.sheet('Paint edge',[(side*1.2925,y,z),(side*1.2925,y+length,z+.031),(side*1.2925,y+.057,z+.029)])
    for _ in range(45):
        x = rng.uniform(-.95,.94)
        z = rng.uniform(.709,.79)
        y = 3.622 - (.091*abs(x) if x < 0 else .042*abs(x))
        length = rng.uniform(.011,.052)
        batch.sheet('Dust',[(x,y,z),(x+length,y,z+.013),(x+length*.56,y,z+.03)])


def _intact_front(batch):
    fascia = [(-1.21,.98),(-1.25,2.29),(-1.17,2.68),(1.17,2.68),(1.25,2.29),
              (1.21,.98),(.99,.91),(-.99,.91)]
    batch.front_panel('Deep blue paint',fascia,3.458,.15)
    batch.box('Paint shadow',(0,3.475,2.275),(.74,.061,.161),.028)
    for i in range(4):
        batch.box('Grease',(0,3.510,2.222+i*.035),(.627,.02,.019),.003)
    for side in (-1,1):
        x=side*.923
        batch.box('Paint shadow',(x,3.473,1.257),(.44,.093,.191),.026)
        batch.box('Brushed alloy',(x,3.522,1.255),(.367,.05,.145),.020)
        batch.box('Headlamp',(x,3.548,1.255),(.321,.011,.109),.009)
        for j in (-1,1):
            batch.box('Bare aluminum',(x+j*.054,3.556,1.255),(.008,.004,.095),.001)
        stripe = [(side*.585,3.478,1.795),(side*.73,3.478,1.928),(side*1.244,3.446,1.928)]
        batch.pipe('Blue stripe',stripe,.018,6)
        batch.pipe('Red stripe',[(px,py+.002,pz-.031) for px,py,pz in stripe],.009,6)
        wiper = [(side*.850,3.527,2.40),(side*.30,3.527,2.568),(side*.188,3.527,2.613)]
        batch.pipe('Grease',wiper,.015,7)
        batch.pipe('Frame steel',[(side*.20,3.527,2.604),(side*.072,3.527,2.689)],.013,6)
        for i in range(8):
            batch.pipe('Oxidized steel',[(side*(.24+i*.13),3.458,2.548),
                       (side*(.24+i*.13),3.467,2.548)],.005,6)


def _entry_grille(parent, materials, bent):
    name = 'TruckIntact_GrilleBent' if bent else 'TruckIntact_Grille'
    grille = _Batch(_empty(name, parent), materials)
    xz = [(-.51,1.032),(-.557,1.095),(-.557,1.988),(-.511,2.043),(-.467,2.059),
          (.467,2.059),(.546,2.008),(.551,1.096),(.503,1.034)]
    if bent:
        xz = [(x * .98 + (z-1.6)*.035,z+.022*x) for x,z in xz]
    grille.front_panel('Brushed alloy',xz,3.582,.073)
    grille.front_panel('Grease',[(-.48,1.084),(-.494,1.968),(.499,1.968),(.48,1.089)],3.589,.015)
    for i in range(24):
        z=1.104+i*.0363
        dent=.125 * max(0,1-abs(i-11)*.14) if bent else 0
        grille.pipe('Bare aluminum', [(-.486,3.598,z),(-.25,3.598-dent*.13,z),
                    (.03,3.598+dent,z-dent*.38),(.28,3.598+dent*.68,z+dent*.045),
                    (.489,3.598,z)],.010,7)
    for x in (-.314,.314):
        grille.box('Oxidized steel',(x,3.610,1.535),(.025,.012,.878),.003)
    _lettering(grille,1,0,3.591,2.011,.361,.041,'FREIGHTLINER',front=True)
    grille.finish()


def _window_edge(batch, outer, inner, material):
    for i in range(len(outer)):
        j = (i+1) % len(outer)
        batch.sheet(material,[outer[i],outer[j],inner[j],inner[i]])


def _intact_cab(batch):
    roof = [(-1.237,.63),(-1.247,3.35),(-1.184,3.521),(-1.094,3.553),
            (1.094,3.553),(1.184,3.521),(1.247,3.35),(1.237,.63)]
    batch.prism('Deep blue paint', [[(x * scale,y,z) for x,y in roof]
                for z,scale in ((3.20,.99),(3.28,1),(3.363,.955),(3.386,.89))])
    batch.pipe('Paint edge',[(-1.182,3.500,3.267),(-1.08,3.553,3.286),
                            (1.08,3.553,3.286),(1.182,3.500,3.267)],.024,9)
    batch.box('Deep blue paint',(0,.735,1.992),(2.45,.17,2.58),.075)
    batch.box('Paint shadow',(0,3.396,3.217),(2.43,.223,.121),.044)
    batch.box('Deep blue paint',(0,3.456,2.631),(2.436,.181,.133),.027)
    batch.box('Paint edge',(0,3.462,2.942),(.092,.167,.609),.019)
    for side in (-1,1):
        x=side*1.166
        batch.pipe('Deep blue paint',[(x,3.494,2.608),(x,3.477,2.743),(x,3.430,3.225)],.088,12)
        batch.pipe('Window edge',[(x*.984,3.545,2.666),(x*.986,3.529,2.748),
                                 (x*.981,3.471,3.206)],.015,8)
        frame = [(side*x,z) for x,z in [(.059,2.661),(.087,2.63),(1.074,2.63),(1.135,2.683),
                 (1.131,3.160),(1.075,3.212),(.089,3.228),(.058,3.190)]]
        def front_glazing(width,height,plane):
            return [(side*.592+(px-side*.592)*width,plane,2.927+(pz-2.927)*height) for px,pz in frame]
        rubber = front_glazing(1,1,3.477)
        metal = front_glazing(.969,.948,3.491)
        glass = front_glazing(.945,.894,3.486)
        _window_edge(batch,rubber,metal,'Window rubber')
        _window_edge(batch,metal,glass,'Window edge')
        batch.sheet('Windshield',glass if side>0 else list(reversed(glass)))

        outline = [(.655,.88),(.655,3.206),(1.12,3.223),(1.16,2.576),(3.298,2.576),
                   (3.298,1.19),(3.13,1.012),(3.01,1.083),(2.90,1.192),(2.67,1.233),
                   (2.43,1.183),(2.23,1.00),(2.17,.79),(1.20,.79)]
        batch.side_panel('Deep blue paint',side,outline)
        arch = [(3.21,.90),(3.16,1.036),(3.04,1.183),(2.85,1.271),(2.65,1.295),
                (2.43,1.236),(2.29,1.092),(2.166,.903)]
        batch.pipe('Paint edge',[(side*1.231,y,z) for y,z in arch],.050,9)
        batch.pipe('Grease',[(side*1.183,y,z-.019) for y,z in arch],.037,8)
        batch.side_panel('Paint edge',side,[(1.172,1.053),(1.172,2.451),(2.615,2.451),
                         (2.647,1.379),(2.344,1.141)],1.280,.025)
        batch.side_panel('Deep blue paint',side,[(1.203,1.088),(1.203,2.414),(2.576,2.414),
                         (2.61,1.401),(2.326,1.176)],1.291,.022)
        sideframe = [(1.234,2.545),(1.234,3.119),(1.303,3.198),(2.599,3.202),(2.706,3.136),
                     (2.713,2.659),(2.606,2.568)]
        def side_glazing(width,height,plane):
            return [(side*plane,1.98+(py-1.98)*width,2.873+(pz-2.873)*height) for py,pz in sideframe]
        rubber = side_glazing(1,1,1.273)
        metal = side_glazing(.966,.925,1.286)
        glass = side_glazing(.945,.855,1.282)
        _window_edge(batch,rubber,metal,'Window rubber')
        _window_edge(batch,metal,glass,'Window edge')
        batch.sheet('Windshield',glass if side<0 else list(reversed(glass)))
        batch.bar('Paint edge',(side*1.296,2.378,2.57),(side*1.296,2.379,3.187),.073,.04)
        batch.bar('Deep blue paint',(side*1.205,2.709,2.589),(side*1.205,2.721,3.225),.105,.101)
        batch.bar('Deep blue paint',(side*1.198,1.174,2.56),(side*1.198,1.203,3.236),.101,.087)
        batch.box('Brushed alloy',(side*1.310,2.411,2.153),(.054,.225,.047),.012)
        for z in (1.961,1.926):
            batch.bar('Blue stripe' if z>1.95 else 'Red stripe',
                      (side*1.308,1.105,z),(side*1.306,3.282,z),.018 if z>1.95 else .009)
        _lettering(batch,side,1.312,1.874,1.739,1.067,.149,'ROAD RANGER')
        _lettering(batch,side,1.312,1.875,1.599,.73,.113,'TOWING')
        for z in (.664,1.040):
            batch.box('Brushed alloy',(side*1.235,1.47,z),(.267,.425,.057),.015)
            for notch in range(5):
                batch.box('Grease',(side*1.285,1.31+notch*.077,z+.032),(.119,.014,.009))
        # Tall side mirrors turn just inward, with chrome frames and separate amber markers.
        batch.pipe('Brushed alloy',[(side*1.20,3.063,3.079),(side*1.369,3.066,3.139),
                                    (side*1.454,3.066,3.056),(side*1.454,3.067,2.468),
                                    (side*1.383,3.067,2.401),(side*1.22,3.062,2.426)],.024,10)
        batch.box('Bare aluminum',(side*1.451,3.070,2.78),(.183,.080,.471),.026)
        batch.box('Window edge',(side*1.451,3.026,2.782),(.156,.011,.423),.014)
        batch.box('Marker',(side*1.437,3.112,2.425),(.106,.113,.085),.026)
        batch.bar('Frame steel',(side*.749,3.147,3.357),(side*.752,3.181,3.500),.047,.042)
        batch.pipe('Brushed alloy',[(side*.752,3.158,3.522),(side*.752,3.245,3.522)],.090,20)
        batch.pipe('Headlamp',[(side*.752,3.244,3.522),(side*.752,3.258,3.522)],.075,20)
    for x in (-.968,-.185,0,.185,.968):
        batch.box('Frame steel',(x,3.261,3.396),(.133,.139,.054),.013)
        batch.ellipsoid('Marker',(x,3.283,3.467),(.054,.049,.054),12,7)
    _cab_interior(batch)


def build_truck():
    """Return an articulated tow truck. World up is Z. The nose points along +Y."""
    root = _empty('Truck')
    materials = _palette()
    axle_group = _empty('Truck_Axles', root)
    axles = _Batch(axle_group, materials)
    _axles(axles)
    axles.finish()
    body_group = _empty('Truck_Body', root)
    body = _Batch(body_group, materials)
    _chassis(body)
    _front(body)
    _cab(body)
    _driver(body)
    _wrecker(body)
    _wear(body)
    body.finish()
    for side in (-1,1):
        for index in range(len(AXLE_Y)):
            _wheel(root, materials, side, index)
    return root


def build_entry_truck():
    """The same Road Ranger with unbroken glazing, roof and factory front trim."""
    root = _empty('TruckIntact')
    materials = _palette()
    glass = materials['Windshield']
    glass.surface_render_method = 'BLENDED'
    glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = .68
    axles = _Batch(_empty('TruckIntact_Axles', root), materials)
    _axles(axles)
    axles.finish()
    body_group = _empty('TruckIntact_Body', root)
    body = _Batch(body_group, materials)
    _chassis(body, intact=True)
    _intact_front(body)
    _intact_cab(body)
    _driver(body)
    _wrecker(body)
    body.finish()
    _entry_grille(body_group, materials, bent=False)
    _entry_grille(body_group, materials, bent=True)
    for side in (-1,1):
        for index in range(len(AXLE_Y)):
            _wheel(root, materials, side, index)
    return root
