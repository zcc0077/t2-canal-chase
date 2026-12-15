"""Blender-authored motorcycle meshes for the canal rescue.

Coordinates are metres, with +Y forward in Blender and the origin on the ground
halfway between the wheels. The steering assemblies and wheels export as separate
nodes so the web player can turn the forks and spin the tires independently.
"""

import math

import bmesh
import bpy
from mathutils import Vector

TAU = math.tau


def material(name, hex_color, roughness=.51, metallic=0, coat=0):
    def linear(value):
        value /= 255
        return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4

    color = (*[linear(int(hex_color[i:i + 2], 16)) for i in (0, 2, 4)], 1)
    result = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    result.use_nodes = True
    result.diffuse_color = color
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Coat Weight"].default_value = coat
    shader.inputs["Coat Roughness"].default_value = .28
    return result


def palette():
    return {
        "rubber": material("Motorcycles • tire rubber", "202322", .91),
        "knobs": material("Motorcycles • raised tread", "30302B", .82),
        "trim": material("Motorcycles • grips and isolators", "343430", .79),
        "chrome": material("Motorcycles • polished chrome", "DDDEDC", .22, .94),
        "aluminum": material("Motorcycles • cast aluminum", "AEB1AB", .44, .72),
        "steel": material("Motorcycles • aged hardware", "888980", .61, .68),
        "iron": material("Motorcycles • cast iron", "424441", .59, .45),
        "gasket": material("Motorcycles • dark steel", "2C2D2A", .56, .48),
        "red": material("XR100R • Flash Red tank", "C12D24", .37, .04, .26),
        "redLight": material("XR100R • red side graphic", "EB613C", .49),
        "cream": material("XR100R • Shasta White plastic", "E9E4D6", .39, 0, .24),
        "frame": material("XR100R • cream painted frame", "D2CBB9", .43, .15, .18),
        "blue": material("XR100R • navy saddle vinyl", "243B57", .79),
        "blueLight": material("XR100R • blue side graphic", "365779", .58),
        "black": material("Fat Boy • Vivid Black enamel", "18191A", .29, .08, .58),
        "saddle": material("Fat Boy • black saddle leather", "242428", .69),
        "glass": material("Fat Boy • headlamp glass", "DEDACA", .21, .21, .4),
        "amber": material("Motorcycles • amber lamp lens", "D1802A", .28, .11, .41),
        "tail": material("Motorcycles • red tail lens", "AD3227", .25, .08, .46),
        "plate": material("Fat Boy • license plate", "BBB6A6", .63),
    }


class Bike:
    """Batch solid parts by material and moving assembly."""

    def __init__(self, name):
        self.finish = palette()
        self.groups = {}
        self.origins = {}
        self.root = self.node(name, None, (0, 0, 0))

    def node(self, name, parent, position):
        obj = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(obj)
        obj.empty_display_size = .075
        obj.parent = parent
        self.origins[obj] = Vector(position)
        obj.location = self.origins[obj] - (self.origins[parent] if parent else Vector((0, 0, 0)))
        return obj

    def piece(self, parent, surface, vertices, faces, smooth=False):
        verts, polys, smoothing = self.groups.setdefault((parent, surface), ([], [], []))
        offset = len(verts)
        pivot = self.origins[parent]
        verts.extend(tuple(Vector(vertex) - pivot) for vertex in vertices)
        polys.extend(tuple(index + offset for index in face) for face in faces)
        smoothing.extend([smooth] * len(faces))

    def skin(self, parent, surface, rings, capped=True, smooth=True):
        if not rings:
            return
        length = len(rings[0])
        verts = [v for ring in rings for v in ring]
        polys = []
        for i in range(len(rings) - 1):
            base = i * length
            for j in range(length):
                k = (j + 1) % length
                polys.append((base + j, base + k, base + length + k, base + length + j))
        if capped:
            polys += [tuple(reversed(range(length))), tuple(range(len(verts) - length, len(verts)))]
        self.piece(parent, surface, verts, polys, smooth)

    def cylinder(self, parent, surface, start, end, radius, radius_end=None, sides=14):
        bottom, top = Vector(start), Vector(end)
        axis = (top - bottom).normalized()
        perpendicular = axis.cross(Vector((0, 0, 1)))
        if perpendicular.length < .001:
            perpendicular = axis.cross(Vector((0, 1, 0)))
        perpendicular.normalize()
        other = axis.cross(perpendicular).normalized()

        def circle(point, size):
            return [
                point + size * (math.cos(i * TAU / sides) * perpendicular +
                                math.sin(i * TAU / sides) * other)
                for i in range(sides)
            ]

        upper_radius = radius if radius_end is None else radius_end
        self.skin(parent, surface, [circle(bottom, radius), circle(top, upper_radius)])

    def tube(self, parent, surface, points, radius, sides=10):
        positions = [Vector(point) for point in points]
        rings = []
        for index, point in enumerate(positions):
            previous = positions[max(0, index - 1)]
            following = positions[min(len(positions) - 1, index + 1)]
            axis = (following - previous).normalized()
            reference = Vector((1, 0, 0)) if abs(axis.x) < .8 else Vector((0, 1, 0))
            normal = axis.cross(reference).normalized()
            tangent = axis.cross(normal).normalized()
            rings.append([point + radius * (normal * math.cos(i * TAU / sides) +
                                             tangent * math.sin(i * TAU / sides))
                          for i in range(sides)])
        self.skin(parent, surface, rings)

    def box(self, parent, surface, center, size):
        center = Vector(center)
        half = Vector(size) * .5
        coords = [(x, y, z) for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)]
        verts = [center + Vector((x * half.x, y * half.y, z * half.z)) for x, y, z in coords]
        self.piece(parent, surface, verts,
                   [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4),
                    (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)])

    def shell(self, parent, surface, profiles, sides=16):
        """Loft elliptical cross sections in X/Z along the bike's length."""
        rings = []
        for y, width, low, high in profiles:
            center_height = (low + high) / 2
            height = (high - low) / 2
            rings.append([(width * math.cos(i * TAU / sides), y,
                           center_height + height * math.sin(i * TAU / sides))
                          for i in range(sides)])
        self.skin(parent, surface, rings)

    def finish_meshes(self):
        for (parent, surface), (verts, faces, smoothing) in self.groups.items():
            mesh = bpy.data.meshes.new(f"{parent.name}_{surface}")
            mesh.from_pydata(verts, [], faces)
            for face, smooth in zip(mesh.polygons, smoothing):
                face.use_smooth = smooth
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
            obj = bpy.data.objects.new(mesh.name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = parent
            obj.data.materials.append(self.finish[surface])
        return self.root


def tire(bike, parent, center_y, radius, width, knobby):
    # The cross-section has rounded shoulders and nearly flat tread at contact.
    half_width = width / 2
    tread_height = .011 if knobby else 0
    outer = radius - tread_height
    profile = [
        (-.64, outer * .72), (-.95, outer * .80), (-1, outer * .89),
        (-.91, outer * .96), (-.64, outer * .991), (0, outer),
        (.64, outer * .991), (.91, outer * .96), (1, outer * .89),
        (.95, outer * .80), (.64, outer * .72), (-.64, outer * .72),
    ]
    rings = []
    for width_fraction, r in profile:
        rings.append([(half_width * width_fraction, center_y + r * math.sin(i * TAU / 44),
                       radius + r * math.cos(i * TAU / 44)) for i in range(44)])
    bike.skin(parent, "rubber", rings, capped=False)
    if not knobby:
        # Thin grooves cut the visual silhouette of the road tread at the shoulder.
        for side in (-1, 1):
            for i in range(18):
                angle = (i + side * .18) * TAU / 18
                origin = Vector((0, center_y, radius))
                normal = Vector((0, math.sin(angle), math.cos(angle)))
                start = origin + normal * (radius - .002) + Vector((side * width * .10, 0, 0))
                end = origin + normal * (radius * .979) + Vector((side * width * .34,
                      .018 * math.cos(angle), -.018 * math.sin(angle)))
                bike.cylinder(parent, "trim", start, end, .0016, sides=5)
        return

    count = 34
    quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1),
             (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    for row in (-1, 0, 1):
        for i in range(count):
            angle = (i + (0 if row == 0 else .5)) * TAU / count
            center_x = row * width * .29
            block_width = width * (.14 if row == 0 else .105)
            block_length = .019 if radius > .31 else .017
            point = Vector((center_x, center_y, radius))
            normal = Vector((0, math.sin(angle), math.cos(angle)))
            tangent = Vector((0, math.cos(angle), -math.sin(angle)))
            knob_radius = radius - abs(row) * .009
            verts = [
                point + Vector((x * block_width * shrink, 0, 0)) +
                tangent * (y * block_length * shrink + row * x * .005) +
                normal * (knob_radius - (.016 if z < 0 else 0))
                for z, shrink in ((-1, 1.15), (1, .89)) for y in (-1, 1) for x in (-1, 1)
            ]
            bike.piece(parent, "knobs", verts, quads)


def lathe_x(bike, parent, surface, y, z, profile, sides=36):
    rings = [[(x, y + r * math.sin(i * TAU / sides), z + r * math.cos(i * TAU / sides))
              for i in range(sides)] for x, r in profile]
    bike.skin(parent, surface, rings, capped=False)


def dirt_wheel(bike, wheel, center_y, radius, width, rim_radius):
    tire(bike, wheel, center_y, radius, width, knobby=True)
    lathe_x(bike, wheel, "aluminum", center_y, radius, [
        (-.022, rim_radius - .014), (-.028, rim_radius), (.028, rim_radius),
        (.022, rim_radius - .014), (-.022, rim_radius - .014),
    ])
    bike.cylinder(wheel, "aluminum", (-.036, center_y, radius),
                  (.036, center_y, radius), .049, .046, sides=18)
    bike.cylinder(wheel, "steel", (-width * .8, center_y, radius),
                  (width * .8, center_y, radius), .011)
    for i in range(30):
        angle = i * TAU / 30
        flange = 1 if i % 2 else -1
        root = angle + flange * .29
        bike.cylinder(wheel, "chrome",
                      (flange * .031, center_y + .037 * math.sin(root), radius + .037 * math.cos(root)),
                      (flange * .006, center_y + (rim_radius - .01) * math.sin(angle),
                       radius + (rim_radius - .01) * math.cos(angle)), .0022, sides=5)


def fat_wheel(bike, wheel, center_y, radius, width):
    tire(bike, wheel, center_y, radius, width, knobby=False)
    # The disc wheels rather than wire spokes define the Fat Boy.
    lathe_x(bike, wheel, "chrome", center_y, radius, [
        (-.047, .192), (-.050, .214), (.05, .214), (.047, .192), (-.047, .192),
    ])
    bike.cylinder(wheel, "aluminum", (-.045, center_y, radius), (.045, center_y, radius),
                  .189, sides=42)
    for side in (-1, 1):
        bike.cylinder(wheel, "chrome", (side * .043, center_y, radius),
                      (side * .072, center_y, radius), .071, .063, sides=28)
        bike.cylinder(wheel, "steel", (side * .070, center_y, radius),
                      (side * .090, center_y, radius), .026)
        for i in range(8):
            angle = i * TAU / 8
            bolt_y = center_y + math.sin(angle) * .124
            bolt_z = radius + math.cos(angle) * .124
            bike.cylinder(wheel, "iron", (side * .045, bolt_y, bolt_z), (side * .049, bolt_y, bolt_z),
                          .007, sides=8)
    lathe_x(bike, wheel, "steel", center_y, radius, [
        (-.078, .112), (-.085, .154), (-.079, .155), (-.078, .112),
    ])


def fender(bike, parent, surface, y, z, radius, angle_back, angle_forward, width,
           taper=.22, lift=0):
    """A curved open mudguard, formed across a thick crowned strip."""
    outline = [(-1, -.012), (-.91, 0), (-.56, .013), (0, .022), (.56, .013),
               (.91, 0), (1, -.012), (.84, -.015), (.5, .006),
               (0, .015), (-.5, .006), (-.84, -.015)]
    sections = []
    for i in range(15):
        f = i / 14
        a = math.radians(angle_back + f * (angle_forward - angle_back))
        flare = (1 - abs(f * 2 - 1) ** 2 * taper) * width * .5
        sections.append([(x * flare, y + (radius + crown) * math.sin(a),
                          z + (radius + crown) * math.cos(a) + lift * (2 * f - 1))
                         for x, crown in outline])
    bike.skin(parent, surface, sections)


def build_xr100():
    bike = Bike("XR100R")
    body = bike.root
    rear_y, rear_r = -.615, .300
    front_y, front_r = .615, .328
    steering = bike.node("XR_Steer", body, (0, .35, .77))
    front = bike.node("XR_Wheel_F", steering, (0, front_y, front_r))
    rear = bike.node("XR_Wheel_R", body, (0, rear_y, rear_r))
    front_fender = bike.node("XR_Fender_F", steering, (0, front_y, front_r + .419))
    rear_fender = bike.node("XR_Fender_R", body, (0, rear_y, rear_r + .411))
    dirt_wheel(bike, front, front_y, front_r, .083, .251)
    dirt_wheel(bike, rear, rear_y, rear_r, .104, .213)

    for side in (-1, 1):
        x = side * .070
        bike.tube(body, "frame", [(0, .335, .785), (x, .22, .585), (x, .18, .349),
                                   (x, .02, .257), (x, -.23, .295), (x, -.31, .442),
                                   (x, -.29, .645), (x, -.568, .696)], .018)
        bike.tube(body, "frame", [(x, -.21, .356), (x, -.403, .567), (x, -.65, .673)], .013)
        bike.tube(body, "aluminum", [(side * .071, -.177, .362), (side * .081, -.367, .346),
                                      (side * .075, rear_y, rear_r)], .020, sides=10)
        bike.cylinder(body, "trim", (side * .072, -.012, .316), (side * .172, -.012, .316),
                      .023, sides=9)
        bike.tube(body, "aluminum", [(side * .088, -.043, .343), (side * .101, .054, .287),
                                      (side * .127, .125, .286)], .007, sides=8)
        bike.cylinder(body, "gasket", (side * .119, .125, .286), (side * .148, .125, .286),
                      .012, sides=8)
        bike.node("XR_Peg_" + ("L" if side < 0 else "R"), body, (side * .153, -.012, .333))
        bike.cylinder(steering, "chrome", (side * .071, front_y, front_r),
                      (side * .071, .393, .743), .015)
        bike.cylinder(steering, "aluminum", (side * .071, front_y, front_r),
                      (side * .071, .493, .549), .025, .020)
        bike.cylinder(steering, "red", (side * .071, .498, .548),
                      (side * .071, .422, .690), .025, .021)
        for i in range(6):
            f = (i + 1) / 7
            y = .498 * (1 - f) + .422 * f
            z = .548 * (1 - f) + .690 * f
            bike.cylinder(steering, "red", (side * .071, y + .004, z - .007),
                          (side * .071, y - .004, z + .007), .027, sides=12)

    bike.tube(body, "frame", [(0, .356, .787), (0, .12, .738), (0, -.34, .667)], .025)
    bike.cylinder(body, "iron", (0, -.37, .42), (0, -.20, .657), .027)
    for i in range(9):
        f = i / 9
        pt = Vector((0, -.345 + .132 * f, .45 + .182 * f))
        bike.cylinder(body, "steel", pt, pt + Vector((0, .005, .007)), .036, sides=12)

    bike.shell(body, "aluminum", [(-.228, .045, .295, .421), (-.167, .104, .274, .462),
                                  (-.048, .115, .277, .471), (.115, .087, .323, .494),
                                  (.142, .048, .345, .462)])
    bike.cylinder(body, "aluminum", (-.068, -.058, .362), (-.119, -.058, .362), .074)
    bike.cylinder(body, "steel", (.068, -.018, .364), (.118, -.018, .364), .068)
    axis = Vector((0, .35, .936))
    origin = Vector((0, .105, .403))
    bike.cylinder(body, "iron", origin, origin + axis * .198, .055, sides=12)
    for i in range(10):
        lower = origin + axis * (.046 + .0155 * i)
        bike.cylinder(body, "aluminum", lower, lower + axis * .0053,
                      .064 + min(i, 5) * .0018, sides=12)
    head = origin + axis * .207
    bike.cylinder(body, "aluminum", head, head + axis * .042, .062, .052, sides=12)
    bike.tube(body, "steel", [(.036, .194, .542), (.069, .254, .493), (.104, .164, .379),
                               (.130, -.098, .431), (.146, -.327, .574), (.144, -.490, .607)], .018)
    bike.cylinder(body, "aluminum", (.144, -.344, .576), (.144, -.769, .604), .029, .027)
    bike.cylinder(body, "steel", (.144, -.769, .604), (.144, -.787, .605), .025)
    bike.cylinder(body, "gasket", (.144, -.786, .605), (.144, -.790, .605), .018)
    bike.cylinder(rear, "steel", (-.080, rear_y, rear_r), (-.086, rear_y, rear_r), .093, sides=32)
    for offset in (-.066, .066):
        bike.tube(body, "gasket", [(-.087, rear_y, rear_r + offset),
                                   (-.097, -.305, .336 + offset * .68),
                                   (-.097, -.175, .365 + offset * .57)], .008, sides=7)

    bike.shell(body, "red", [(-.257, .056, .650, .738), (-.162, .088, .647, .785),
                             (.015, .129, .612, .836), (.181, .129, .591, .828),
                             (.278, .093, .616, .806), (.342, .055, .653, .795)])
    bike.cylinder(body, "trim", (0, .175, .817), (0, .175, .848), .031, sides=18)
    bike.shell(body, "blue", [(-.661, .045, .677, .711), (-.588, .090, .671, .752),
                              (-.307, .097, .681, .770), (-.105, .075, .708, .775),
                              (.072, .047, .767, .798)])
    bike.node("XR_Seat", body, (0, -.19, .777))
    for side in (-1, 1):
        s = side
        verts = [(s * .094, -.544, .665), (s * .135, -.341, .672), (s * .140, -.170, .641),
                 (s * .112, -.251, .516), (s * .104, -.438, .547)]
        bike.piece(body, "cream", verts, [(0, 1, 2, 3, 4)])
        bike.piece(body, "blueLight", [(x + s * .002, y * .96 - .02, z * .69 + .195)
                                     for x, y, z in verts], [(0, 1, 2, 3, 4)])
        bike.piece(body, "redLight", [(s * .129, -.103, .677), (s * .129, .129, .714),
                                     (s * .121, .177, .766), (s * .115, -.149, .700)],
                   [(0, 1, 2, 3)])
    fender(bike, rear_fender, "cream", rear_y, rear_r, .411, -57, 41, .176, taper=.24, lift=.025)
    fender(bike, front_fender, "cream", front_y, front_r, .419, -54, 60, .158, taper=.26, lift=-.020)
    bike.cylinder(steering, "steel", (-.088, .388, .762), (.088, .388, .762), .021)
    bike.cylinder(steering, "steel", (-.091, .452, .662), (.091, .452, .662), .020)
    bike.tube(steering, "steel", [(-.335, .339, .995), (-.240, .357, .996), (-.153, .408, .921),
                                  (-.070, .390, .907), (.070, .390, .907), (.153, .408, .921),
                                  (.240, .357, .996), (.335, .339, .995)], .013)
    bike.tube(steering, "steel", [(-.223, .358, .980), (.223, .358, .980)], .008)
    for side in (-1, 1):
        bike.cylinder(steering, "trim", (side * .250, .354, .995),
                      (side * .355, .333, .995), .019)
        bike.node("XR_Grip_" + ("L" if side < 0 else "R"), steering, (side * .306, .343, .996))
        bike.tube(steering, "aluminum", [(side * .250, .367, .978), (side * .316, .400, .975),
                                         (side * .353, .395, .977)], .0045, sides=7)
    bike.shell(steering, "cream", [(.412, .075, .730, .867), (.426, .102, .731, .872),
                                   (.441, .091, .739, .861)], 12)
    return bike.finish_meshes()


def build_fat_boy():
    bike = Bike("FatBoy")
    body = bike.root
    rear_y, rear_r = -.8125, .329
    front_y, front_r = .8125, .333
    steering = bike.node("Harley_Steer", body, (0, .503, .795))
    front = bike.node("Harley_Wheel_F", steering, (0, front_y, front_r))
    rear = bike.node("Harley_Wheel_R", body, (0, rear_y, rear_r))
    fat_wheel(bike, front, front_y, front_r, .138)
    fat_wheel(bike, rear, rear_y, rear_r, .151)

    for side in (-1, 1):
        x = side * .112
        bike.tube(body, "black", [(0, .526, .810), (x, .460, .665), (x, .362, .322),
                                   (x, .268, .230), (x, -.185, .223), (x, -.405, .312),
                                   (x, -.499, .473), (x, -.281, .624)], .026)
        bike.tube(body, "black", [(x, -.235, .561), (x, -.559, .527), (x, -.847, .422)], .029)
        bike.tube(body, "gasket", [(x, -.335, .341), (x, -.579, .323), (side * .105, rear_y, rear_r)], .025)
        bike.cylinder(body, "chrome", (x, .13, .260), (side * .264, .13, .270), .016)
        bike.box(body, "chrome", (side * .254, .124, .269), (.139, .289, .025))
        bike.box(body, "trim", (side * .255, .122, .284), (.128, .275, .015))
        for i in range(7):
            bike.box(body, "iron", (side * .255, .010 + i * .037, .294), (.122, .009, .007))
        bike.node("Harley_Peg_" + ("L" if side < 0 else "R"), body, (side * .254, .122, .307))
        bike.cylinder(steering, "chrome", (side * .123, front_y, front_r),
                      (side * .123, .575, .745), .031, .029)
        bike.cylinder(steering, "aluminum", (side * .123, front_y, front_r),
                      (side * .123, .688, .558), .039, .033)
        bike.cylinder(steering, "chrome", (side * .123, .691, .556),
                      (side * .123, .558, .813), .039, .040)

    bike.tube(body, "black", [(0, .527, .805), (0, .359, .731), (0, -.097, .676), (0, -.366, .610)], .031)
    bike.shell(body, "iron", [(-.339, .061, .253, .419), (-.292, .156, .239, .471),
                              (-.009, .150, .250, .447), (.193, .094, .279, .431),
                              (.207, .037, .304, .399)])
    for side in (-1, 1):
        bike.cylinder(body, "chrome", (side * .100, -.103, .339),
                      (side * .164, -.103, .339), .098, .084, sides=28)
        bike.cylinder(body, "aluminum", (side * .113, .104, .334),
                      (side * .145, .104, .334), .067, .058, sides=20)
    for sweep in (-1, 1):
        base = Vector((0, .004 + sweep * .034, .359))
        axis = Vector((0, sweep * .4226, .9063))
        bike.cylinder(body, "gasket", base, base + axis * .238, .084, sides=18)
        for i in range(11):
            step = base + axis * (.04 + .016 * i)
            bike.cylinder(body, "aluminum", step, step + axis * .0052, .091, sides=18)
        head = base + axis * .235
        bike.cylinder(body, "chrome", head, head + axis * .050, .096, .084, sides=18)
    bike.cylinder(body, "gasket", (.099, .017, .472), (.167, .017, .472), .092)
    bike.cylinder(body, "chrome", (.160, .017, .472), (.204, .017, .472), .086, .078, sides=24)
    bike.cylinder(body, "iron", (.200, .017, .472), (.209, .017, .472), .053, sides=22)
    pipe_pairs = [
        ([(.076, .174, .548), (.151, .234, .476), (.212, .175, .309), (.229, -.125, .272)], -.973, .267),
        ([(.074, -.151, .547), (.151, -.212, .524), (.230, -.296, .361), (.240, -.425, .353)], -1.064, .347),
    ]
    for points, end_y, z in pipe_pairs:
        bike.tube(body, "chrome", points, .027, sides=16)
        start = points[-1]
        bike.cylinder(body, "chrome", start, (start[0], end_y, z), .044, .040, sides=20)
        bike.cylinder(body, "gasket", (start[0], end_y, z), (start[0], end_y - .008, z),
                      .032, sides=20)

    bike.shell(body, "black", [(-.212, .068, .598, .719), (-.149, .106, .593, .766),
                               (.040, .169, .573, .839), (.258, .186, .602, .859),
                               (.408, .145, .647, .847), (.482, .073, .685, .818)])
    bike.shell(body, "chrome", [(.045, .045, .823, .836), (.157, .068, .838, .868),
                                (.267, .066, .848, .878), (.360, .045, .834, .863)])
    bike.cylinder(body, "gasket", (0, .263, .865), (0, .263, .881), .048, sides=22)
    bike.cylinder(body, "glass", (0, .263, .880), (0, .263, .883), .041, sides=22)
    bike.tube(body, "gasket", [(0, .26, .883), (.004, .290, .883)], .0019, sides=5)
    for side in (-1, 1):
        bike.cylinder(body, "chrome", (side * .088, .356, .831), (side * .088, .356, .853),
                      .028, sides=16)
        z = .716
        bike.piece(body, "aluminum", [(side * .182, .210, z + .011),
                                      (side * .179, .300, z + .011),
                                      (side * .184, .276, z - .010),
                                      (side * .185, .231, z - .010)], [(0, 1, 2, 3)])
    bike.shell(body, "black", [(-.655, .048, .611, .667), (-.457, .081, .597, .674),
                               (-.237, .111, .581, .634), (-.090, .108, .597, .666)])
    bike.shell(body, "saddle", [(-.655, .050, .650, .675), (-.473, .087, .644, .703),
                                (-.320, .125, .612, .701), (-.179, .142, .606, .670),
                                (-.049, .133, .618, .688), (.059, .060, .647, .696)])
    bike.node("Harley_Seat", body, (0, -.22, .675))
    bike.node("Harley_RescueSeat", body, (0, .13, .743))
    bike.node("Harley_Pillion", body, (0, -.46, .703))

    fender(bike, body, "black", rear_y, rear_r, .361, -72, 64, .197, taper=.07)
    fender(bike, steering, "black", front_y, front_r, .359, -63, 62, .193, taper=.14)
    bike.cylinder(steering, "chrome", (-.143, .561, .804), (.143, .561, .804), .026)
    bike.cylinder(steering, "aluminum", (-.146, .637, .670), (.146, .637, .670), .029)
    bike.shell(steering, "black", [(.522, .063, .773, .894), (.584, .094, .739, .948),
                                    (.674, .105, .736, .947), (.718, .103, .744, .940)])
    bike.cylinder(steering, "chrome", (0, .704, .841), (0, .742, .841), .105, .096, sides=30)
    bike.cylinder(steering, "glass", (0, .741, .841), (0, .749, .841), .086, .083, sides=30)
    for i in range(-5, 6):
        x = i * .013
        half = math.sqrt(.079 ** 2 - x ** 2)
        bike.cylinder(steering, "steel", (x, .749, .841 - half), (x, .749, .841 + half),
                      .0011, sides=4)
    bike.tube(steering, "chrome", [(-.435, .393, 1.080), (-.296, .473, 1.080),
                                   (-.160, .515, .984), (-.086, .493, .920),
                                   (.086, .493, .920), (.160, .515, .984),
                                   (.296, .473, 1.080), (.435, .393, 1.080)], .016)
    for side in (-1, 1):
        suffix = "L" if side < 0 else "R"
        bike.cylinder(steering, "trim", (side * .322, .459, 1.079),
                      (side * .446, .386, 1.079), .023)
        bike.node("Harley_Grip_" + suffix, steering, (side * .393, .417, 1.080))
        bike.tube(steering, "chrome", [(side * .322, .460, 1.078),
                                       (side * .360, .486, 1.159),
                                       (side * .427, .507, 1.206)], .008)
        bike.cylinder(steering, "chrome", (side * .430, .499, 1.208),
                      (side * .430, .509, 1.208), .046, .041, sides=24)
        bike.cylinder(steering, "glass", (side * .430, .492, 1.208),
                      (side * .430, .500, 1.208), .036, sides=20)
        bike.cylinder(steering, "chrome", (side * .118, .612, .724),
                      (side * .207, .618, .725), .013)
        bike.cylinder(steering, "chrome", (side * .208, .617, .724),
                      (side * .208, .663, .724), .032)
        bike.cylinder(steering, "amber", (side * .208, .662, .724),
                      (side * .208, .673, .724), .028)
        bike.cylinder(body, "chrome", (side * .096, -1.031, .505),
                      (side * .164, -1.031, .505), .011)
        bike.cylinder(body, "chrome", (side * .163, -1.016, .505),
                      (side * .163, -1.057, .505), .028)
        bike.cylinder(body, "amber", (side * .163, -1.055, .505),
                      (side * .163, -1.064, .505), .024)
    bike.shell(body, "chrome", [(-1.136, .071, .518, .572), (-1.104, .092, .506, .579),
                                (-1.081, .075, .515, .575)])
    bike.shell(body, "tail", [(-1.148, .067, .525, .566), (-1.130, .081, .518, .575)])
    bike.box(body, "gasket", (0, -1.106, .450), (.173, .018, .093))
    bike.box(body, "plate", (0, -1.116, .450), (.139, .009, .071))

    return bike.finish_meshes()
