"""Articulated riders for the river chase. Blender uses +Y forward, +Z up.

Each named limb has its length along local +Z and an unrotated bind transform.
GLB node rotations can pose the limbs without carrying a Blender runtime.
"""

from math import copysign, cos, exp, pi, sin, sqrt

import bpy
from mathutils import Vector


def material(name, color, roughness=.62, metallic=0):
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    surface = bpy.data.materials.new(name)
    surface.diffuse_color = (*color, 1)
    surface.use_nodes = True
    shader = surface.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return surface


def joint(name, parent=None, at=(0, 0, 0)):
    node = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(node)
    node.empty_display_type = "PLAIN_AXES"
    node.empty_display_size = .035
    node.parent = parent
    node.location = at
    return node


def mesh(name, parent, vertices, faces, surface, smooth=True):
    geometry = bpy.data.meshes.new(name)
    geometry.from_pydata(vertices, [], faces)
    geometry.update()
    obj = bpy.data.objects.new(name, geometry)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    geometry.materials.append(surface)
    if smooth:
        geometry.polygons.foreach_set("use_smooth", [True] * len(geometry.polygons))
    return obj


def profile(name, parent, sections, surface, sides=14, shape=1, smooth=True):
    """Ring sections are (z, center x, center y, width radius, depth radius)."""
    vertices = []
    for height, x, y, width, depth in sections:
        for index in range(sides):
            angle = 2*pi*index/sides
            ax, ay = cos(angle), sin(angle)
            vertices.append((x+width*copysign(abs(ax)**shape, ax),
                             y+depth*copysign(abs(ay)**shape, ay),
                             height))
    faces = [tuple(reversed(range(sides)))]
    for row in range(len(sections)-1):
        start = row*sides
        for index in range(sides):
            i, j = start+index, start+(index+1)%sides
            faces.append((i, j, j+sides, i+sides))
    faces.append(tuple(range((len(sections)-1)*sides, len(sections)*sides)))
    return mesh(name, parent, vertices, faces, surface, smooth)


def ellipsoid(name, parent, center, sizes, surface, facets=12):
    x, y, z = center
    width, depth, height = sizes
    sections = []
    for index in range(9):
        latitude = (index/8-.5)*pi*.965
        span = cos(latitude)
        sections.append((z+height*sin(latitude), x, y, width*span, depth*span))
    return profile(name, parent, sections, surface, facets)


def strip(name, parent, points, radius, surface):
    """Small cloth piping, trim and raised folds."""
    vertices = []
    points = [Vector(point) for point in points]
    for index, point in enumerate(points):
        direction = points[min(index+1, len(points)-1)]-points[max(index-1, 0)]
        if abs(direction.normalized().z) > .85:
            axis = Vector((1, 0, 0))
        else:
            axis = Vector((0, 0, 1))
        normal = direction.cross(axis).normalized()
        tangent = direction.cross(normal).normalized()
        for segment in range(6):
            angle = 2*pi*segment/6
            vertices.append(tuple(point+radius*(cos(angle)*normal+sin(angle)*tangent)))
    faces = []
    for row in range(len(points)-1):
        for index in range(6):
            start, end = row*6+index, row*6+(index+1)%6
            faces.append((start, end, end+6, start+6))
    return mesh(name, parent, vertices, faces, surface)


def panel(name, parent, vertices, surface):
    return mesh(name, parent, vertices, [tuple(range(len(vertices)))], surface, smooth=False)


def shirt_print(rig, scale, surface):
    glyphs = {
        "P": ("1110","1001","1110","1000","1000"),
        "U": ("1001","1001","1001","1001","0110"),
        "B": ("1110","1001","1110","1001","1110"),
        "L": ("1000","1000","1000","1000","1111"),
        "I": ("10","10","10","10","10"),
        "C": ("0111","1000","1000","1000","0111"),
        "E": ("1111","1000","1110","1000","1111"),
        "N": ("1001","1101","1011","1001","1001"),
        "M": ("10001","11011","10101","10001","10001"),
        "Y": ("1001","1001","0110","0010","0010"),
    }
    vertices=[]
    faces=[]
    for word, top in (("PUBLIC",.357),("ENEMY",.303)):
        width=sum(len(glyphs[letter][0])+1 for letter in word)-1
        pixel=.107/width
        cursor=-.0535
        for letter in word:
            for row, pixels in enumerate(glyphs[letter]):
                for col, ink in enumerate(pixels):
                    if ink != "1":
                        continue
                    x=cursor+pixel*col
                    z=top-row*.007
                    y=.132-(.011 if top<.33 else .007)*(abs(x)/.052)**2
                    start=len(vertices)
                    vertices.extend([scale(x,y,z),scale(x+pixel*1.038,y,z),
                        scale(x+pixel*1.038,y,z-.00704),scale(x,y,z-.00704)])
                    faces.append((start,start+1,start+2,start+3))
            cursor+=pixel*(len(glyphs[letter][0])+1)
    mesh("Faded two-line shirt print",rig,vertices,faces,surface,False)


def palette(prefix, john):
    colors = {
        "skin": ((.63, .375, .299) if john else (.53, .302, .224), .67),
        "mouth": ((.241, .097, .076) if john else (.197, .078, .061), .86),
        "ear": ((.39,.176,.137) if john else (.32,.134,.098),.78),
        "lash": ((.235,.122,.082),.84),
        "pupil": ((.014,.012,.010),.33),
        "hair": ((.045, .022, .012) if john else (.023, .011, .007), .70),
        "hair_warm": ((.055, .027, .015) if john else (.028,.015,.010), .71),
        "hair_dark": ((.059, .028, .015), .72),
        "jacket": ((.123, .117, .083) if john else (.028, .03, .034), .83 if john else .39),
        "jacket_dark": ((.067, .063, .048) if john else (.012, .013, .016), .86 if john else .43),
        "jacket_light": ((.178, .157, .108) if john else (.053, .059, .068), .87 if john else .44),
        "shirt": ((.027, .025, .027), .93),
        "shirt_mark": ((.58, .53, .46), .96),
        "pants": ((.065, .095, .132) if john else (.024, .025, .029), .85 if john else .52),
        "pants_highlight": ((.11, .147, .189) if john else (.045, .048, .052), .84 if john else .54),
        "pants_dark": ((.029, .044, .063) if john else (.012, .014, .016), .86 if john else .53),
        "shoe": ((.061, .06, .055) if john else (.021, .02, .018), .75 if john else .39),
        "sole": ((.109, .096, .078) if john else (.012, .012, .012), .88),
        "strap": ((.029, .043, .061) if john else (.017, .018, .019), .94),
        "pack": ((.073, .148, .257), .89),
        "pack_light": ((.105, .205, .335), .89),
        "pack_dark": ((.036, .074, .137), .92),
        "zip": ((.35, .371, .391), .31),
        "glasses": ((.008,.010,.010),.24),
        "glasses_edge": ((.011,.010,.009),.26),
        "eye_white": ((.42,.35,.31),.62),
        "eye_iris": ((.096,.064,.040),.38),
        "detail": ((.16, .154, .143), .82),
    }
    return {name: material(prefix+" "+name, color, rough,
                           .53 if name == "zip" else 0)
            for name, (color, rough) in colors.items()}


def torso(root, prefix, surfaces, john):
    rig = joint(prefix+"_Torso", root)
    factor = 1 if john else 1.22
    width = 1 if john else 1.43
    depth = 1 if john else 1.26
    def v(x, y, z):
        return (x*width, y*depth, z*factor)

    body = [(z*factor, 0, y*depth, w*width, d*depth)
            for z, y, w, d in [(-.055, .003, .098, .070), (.005, 0, .13, .099),
                              (.085, .004, .142, .11), (.217, .013, .132, .096),
                              (.305, .019, .145, .100), (.387, .025, .163, .103),
                              (.427, .025, .166, .082), (.447, .026, .123, .066),
                              (.465, .018, .073, .049)]]
    profile("Jacket torso", rig, body, surfaces["jacket"], sides=20, shape=.73)

    # Front undershirt and turned jacket lapels are separate planes with beveled seams.
    panel("Exposed black shirt", rig, [v(-.058,.116,.447),v(-.073,.126,.379),v(-.054,.111,.11),
          v(.054,.111,.11),v(.073,.126,.379),v(.058,.116,.447)], surfaces["shirt"])
    for side in (-1, 1):
        panel("Jacket lapel", rig, [v(side*.038,.118,.457),v(side*.124,.100,.423),v(side*.103,.118,.353),
              v(side*.127,.120,.299),v(side*.039,.126,.242),v(side*.055,.125,.363)],
              surfaces["jacket_light"])
        strip("Lapel seam", rig, [v(side*.037,.128,.453),v(side*.061,.132,.393),v(side*.054,.137,.31),
              v(side*.041,.124,.236),v(side*.049,.113,.082)], .0035, surfaces["jacket_dark"])
        strip("Shoulder seam", rig,[v(side*.055,-.041,.454),v(side*.125,-.053,.438),
              v(side*.16,-.029,.417),v(side*.154,.04,.422),v(side*.121,.085,.425)], .0034,
              surfaces["jacket_dark"])
        for z in (.174, .193):
            strip("Waist fold", rig,[v(side*.13,.009,z),v(side*.118,.061,z-.016),
                  v(side*.086,.090,z-.012)], .0042, surfaces["jacket_light"])
        if john:
            panel("Chest field pocket", rig,[v(side*.08,.112,.321),v(side*.133,.106,.323),
                  v(side*.13,.109,.249),v(side*.082,.122,.249)], surfaces["jacket_dark"])
            strip("Chest pocket flap", rig,[v(side*.077,.117,.316),v(side*.105,.118,.307),
                  v(side*.13,.112,.315)], .0047, surfaces["jacket_light"])
            strip("Side check", rig,[v(side*.14,-.038,.33),v(side*.137,.035,.329),
                  v(side*.129,.06,.319)], .0032, surfaces["jacket_light"])
            strip("Raised overshirt collar", rig,[v(side*.044,.046,.463),v(side*.06,.082,.466),
                  v(side*.074,.114,.444),v(side*.086,.129,.418)],.0055,surfaces["jacket_dark"])
        else:
            strip("Jacket pocket chromed zipper", rig, [v(side*.091,.114,.20),v(side*.128,.099,.239)],
                  .0022, surfaces["zip"])
            for z in (.304, .418):
                ellipsoid("Biker jacket fastener", rig, v(side*.071,.130,z), (.004, .004, .004), surfaces["zip"], 7)

    if john:
        shirt_print(rig,v,surfaces["shirt_mark"])

        profile("Blue day pack", rig, [(.143, 0, -.121, .098, .058),(.157, 0, -.156, .113, .073),
                (.21,0,-.177,.12,.079),(.335,0,-.165,.116,.076),(.406,0,-.137,.096,.060),
                (.433,0,-.113,.067,.042)], surfaces["pack"], 18, .65)
        ellipsoid("Pack zipped front pocket", rig,(0,-.223,.226),(.098,.036,.068),surfaces["pack_light"])
        strip("Pack pocket zip", rig, [(-.092,-.226,.263),(-.048,-.252,.281),(.05,-.254,.283),
              (.092,-.226,.262)], .0035, surfaces["pack_dark"])
        ellipsoid("Pack fastener", rig, (.052,-.258,.28),(.007,.003,.003),surfaces["zip"], 8)
        strip("Pack handle", rig,[(-.033,-.128,.415),(-.027,-.129,.454),(.027,-.129,.454),
              (.033,-.128,.415)], .0077, surfaces["strap"])
        for side in (-1, 1):
            strip("Padded shoulder strap", rig, [(side*.086,-.172,.326),(side*.089,-.097,.418),
                  (side*.087,-.02,.456),(side*.1,.069,.414),(side*.112,.098,.326),
                  (side*.119,.087,.242),(side*.104,-.108,.177)], .0115, surfaces["strap"])
            strip("Pack outer piping", rig, [(side*.08,-.185,.429),(side*.113,-.205,.386),
                  (side*.125,-.215,.245),(side*.105,-.211,.17)], .0042, surfaces["pack_dark"])
    else:
        strip("Main jacket zipper", rig, [v(.013,.119,.085),v(.016,.119,.234),
              v(.024,.135,.326),v(.045,.136,.406)], .0027, surfaces["zip"])
        strip("Centre back jacket seam", rig, [v(0,-.06,.443),v(0,-.091,.347),
              v(0,-.096,.212),v(0,-.095,.082)], .0038, surfaces["jacket_dark"])
    return rig


def bell(x, z, cx, cz, sx, sz):
    return exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)


def span(rows, z):
    if z <= rows[0][0]:
        return rows[0][1:]
    for lower, upper in zip(rows, rows[1:]):
        if z <= upper[0]:
            t=(z-lower[0])/(upper[0]-lower[0])
            return tuple(a+(b-a)*t for a,b in zip(lower[1:],upper[1:]))
    return rows[-1][1:]


def skin_relief(x, z, john):
    magnitude=abs(x)
    if john:
        return (
            .010*bell(x,z,0,.109,.011,.025)+.021*bell(x,z,0,.087,.012,.012)
            +.006*bell(magnitude,z,.011,.084,.009,.008)
            -.007*bell(magnitude,z,.029,.115,.021,.012)
            +.004*bell(magnitude,z,.029,.130,.023,.009)
            +.010*bell(magnitude,z,.046,.088,.021,.020)
            +.008*bell(x,z,0,.051,.026,.015)+.005*bell(x,z,0,.023,.027,.015)
            -.003*bell(x,z,0,.033,.024,.004)
        )
    return (
        .013*bell(x,z,0,.113,.013,.028)+.023*bell(x,z,0,.091,.014,.013)
        +.008*bell(magnitude,z,.013,.085,.011,.010)
        -.010*bell(magnitude,z,.032,.115,.025,.015)
        +.007*bell(magnitude,z,.033,.135,.029,.012)
        +.011*bell(magnitude,z,.045,.087,.022,.020)
        -.004*bell(magnitude,z,.045,.065,.019,.014)
        +.008*bell(x,z,0,.053,.029,.016)+.013*bell(x,z,0,.025,.035,.016)
        -.003*bell(x,z,0,.021,.006,.008)-.004*bell(x,z,0,.039,.021,.006)
    )


def apply_portrait_color(part, pigment, values):
    # Head and hair join into one rigid glTF node, so all painted surfaces share this layer.
    color=part.data.color_attributes.new(name="Complexion",type="FLOAT_COLOR",domain="POINT")
    color.data.foreach_set("color",values)
    part.data.color_attributes.active_color=color
    shader=pigment.node_tree.nodes.get("Principled BSDF")
    nodes=pigment.node_tree.nodes
    tint=nodes.new("ShaderNodeVertexColor")
    tint.layer_name=color.name
    pigment.node_tree.links.new(tint.outputs["Color"],shader.inputs["Base Color"])
    part.data.materials[0]=pigment


def lens(name, rig, outline, surface):
    center=tuple(sum(point[i] for point in outline)/len(outline) for i in range(3))
    inset=[tuple(center[i]*.18+point[i]*.82+(.0016 if i==1 else 0) for i in range(3))
           for point in outline]
    hub=(center[0],center[1]+.0032,center[2])
    count=len(outline)
    faces=[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
    faces.extend((i+count,(i+1)%count+count,2*count) for i in range(count))
    return mesh(name,rig,outline+inset+[hub],faces,surface)


def softened_outline(points):
    return [tuple(point[axis]*.80+adjacent[axis]*.20 for axis in range(3))
            for i,point in enumerate(points) for adjacent in
            (points[i-1],points[(i+1)%len(points)])]


def forelock(rig,v,sections,surface):
    """A tapered section of hair with a crest that follows its curved parting."""
    points=[(x,y,z) for x,y,z,_,_ in sections]
    vertices=[]
    for i,(x,y,z,width,lift) in enumerate(sections):
        before=points[max(0,i-1)]
        after=points[min(i+1,len(points)-1)]
        dx,dz=after[0]-before[0],after[2]-before[2]
        length=sqrt(dx*dx+dz*dz)
        for j in range(7):
            transverse=j/3-1
            ridge=sqrt(max(0,1-transverse**2))
            vertices.append(v(x-dz/length*width*transverse,y+lift*ridge,z+dx/length*width*transverse))
    faces=[(row*7+i,row*7+i+1,(row+1)*7+i+1,(row+1)*7+i)
           for row in range(len(sections)-1) for i in range(6)]
    return mesh("Tapered curtain fringe",rig,vertices,faces,surface)


def face(parent, prefix, surfaces, john):
    rig=joint(prefix+"_Head",parent,(0,.016,.492 if john else .614))
    factor=1 if john else 1.105
    skin=surfaces["skin"]
    def v(x,y,z):
        return (x*factor,y*factor,z*factor)

    neck=factor*(.9 if john else 1.025)
    profile("Neck",rig,[(-.049,0,-.006,.039*neck,.043*neck),
            (-.023,0,0,.042*neck,.044*neck),(.027,0,.001,.045*neck,.048*neck)],skin,18)
    if john:
        rows=[(-.004,.003,.016,.029),(.009,.013,.035,.037),(.022,.015,.044,.043),
              (.039,.010,.050,.053),(.056,.007,.054,.058),(.075,.006,.061,.061),
              (.094,.000,.065,.066),(.112,-.002,.065,.065),(.136,-.007,.063,.069),
              (.155,-.009,.062,.062),(.177,-.008,.055,.056),(.193,-.011,.039,.041),
              (.204,-.012,.012,.021),(.208,-.012,.002,.004)]
        exponent=.89
        base=(.63,.375,.299)
    else:
        rows=[(-.005,.005,.016,.027),(.008,.010,.039,.041),(.023,.006,.053,.049),
              (.044,.001,.060,.054),(.060,-.001,.063,.055),(.074,.000,.066,.059),
              (.095,-.001,.067,.063),(.116,-.002,.065,.062),(.134,-.004,.063,.064),
              (.153,-.006,.061,.062),(.174,-.008,.056,.055),(.192,-.010,.042,.043),
              (.204,-.010,.022,.027),(.211,-.010,.002,.004)]
        exponent=.72
        base=(.53,.302,.224)

    def front(x,z):
        cy,width,depth=span(rows,z)
        cross=min(1,abs(x)/width)**(1/exponent)
        s=sqrt(1-cross*cross)
        return cy+depth*s**exponent+skin_relief(x,z,john)*s**.78

    def landmark(x,z,relief=0):
        return v(x,front(x,z)+relief,z)

    def complexion(x,z,s):
        facing=max(0,s)**.8
        rose=(bell(abs(x),z,.048,.083,.022,.022)*.047+bell(x,z,0,.088,.018,.016)*.042)*facing
        fine=.007*(sin(x*211+z*308)+.61*sin(x*413-z*290))
        under=.077*bell(abs(x),z,.030,.108,.024,.009)*facing
        lip=.133*bell(x,z,0,.051 if john else .050,.021,.0071)*facing
        jaw=(.027 if john else .063)*bell(abs(x),z,.036,.033,.033,.031)*facing
        nostril=.15*bell(abs(x),z,.0112,.0805 if john else .0825,.0057,.0031)*facing
        eyelid=.060*bell(abs(x),z,.031,.124,.025,.0043)*facing
        return (
            max(0,base[0]+rose*.54-under*.56-lip*.19-jaw-nostril-eyelid+fine),
            max(0,base[1]-rose*.48-under*.49-lip*.70-jaw*.83-nostril*.78-eyelid*.67+fine*.63),
            max(0,base[2]-rose*.18-under*.24-lip*.34-jaw*.48-nostril*.51-eyelid*.58+fine*.48),1,
        )

    vertices=[]
    values=[]
    sides=104
    elevations=[z for z,*_ in rows]
    heights=[lo+(hi-lo)*t/4 for lo,hi in zip(elevations,elevations[1:]) for t in range(4)]+[elevations[-1]]
    for z in heights:
        cy,width,depth=span(rows,z)
        for i in range(sides):
            angle=2*pi*i/sides
            s=sin(angle)
            c=cos(angle)
            x=width*copysign(abs(c)**exponent,c)
            if s>=0:
                y=front(x,z)
            else:
                y=cy+depth*copysign(abs(s)**.92,s)
            vertices.append(v(x,y,z))
            values.extend(complexion(x,z,s))
    faces=[tuple(reversed(range(sides)))]
    for r in range(len(heights)-1):
        for i in range(sides):
            a,b=r*sides+i,r*sides+(i+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces.append(tuple(range((len(heights)-1)*sides,len(heights)*sides)))
    head=mesh("Sculpted facial planes",rig,vertices,faces,skin)
    apply_portrait_color(head,material(prefix+" Sculpted skin",(.52,.292,.21),.67),values)

    for side in (-1,1):
        ear_z=.088 if john else .083
        ear_x=.064 if john else .066
        ellipsoid("Ear helix",rig,v(side*ear_x,-.005,ear_z),v(.012,.013,.022),skin,15)
        ellipsoid("Ear concha",rig,v(side*(ear_x+.007),.003,ear_z+.0008),v(.005,.0067,.013),surfaces["ear"],13)
        strip("Ear edge",rig,[v(side*(ear_x+.009),-.003,ear_z-.017),v(side*(ear_x+.012),-.011,ear_z-.005),
            v(side*(ear_x+.010),-.013,ear_z+.013),v(side*(ear_x+.005),-.008,ear_z+.019),
            v(side*(ear_x+.003),.002,ear_z+.013)],.00195,surfaces["skin"])
        if john:
            shift=.0014*side
            xz=[(side*x,z+shift) for x,z in ((.014,.114),(.020,.117),(.029,.118),(.037,.116),
                (.041,.113),(.035,.111),(.028,.110),(.020,.111))]
            aperture=[landmark(x,z,.0019) for x,z in xz]
            if side<0:
                aperture.reverse()
            lens("Eye aperture",rig,aperture,surfaces["eye_white"])
            iris_x=side*.028-.0009
            iris_z=.114+shift
            eye=front(iris_x,iris_z)+.0053
            ellipsoid("Warm iris",rig,v(iris_x,eye,iris_z),v(.0048,.0011,.00465),surfaces["eye_iris"],14)
            ellipsoid("Pupil",rig,v(iris_x,eye+.001,iris_z),v(.0025,.0009,.00255),surfaces["pupil"],10)
            ellipsoid("Small catchlight",rig,v(iris_x-.0014,eye+.0018,iris_z+.0016),
                v(.00085,.00035,.00075),surfaces["eye_white"],8)
            strip("Lower eyelid",rig,[landmark(x,z,.0020) for x,z in xz[4:]+xz[:1]],.00088,skin)
            strip("Upper eyelid",rig,[landmark(x,z,.0021) for x,z in xz[:5]],.00091,surfaces["lash"])
            brow=[(side*x,z+shift) for x,z in ((.012,.129),(.021,.133),(.034,.133),(.046,.128))]
            strip("Angled eyebrow",rig,[landmark(x,z,.00068) for x,z in brow],.00115,surfaces["hair_dark"])
        else:
            # A thin rectangular wrap profile follows the outer cheek instead of floating over it.
            bounds=[(.007,.080,.124),(.013,.084,.129),(.033,.083,.131),(.052,.071,.131),
                    (.063,.058,.125),(.061,.062,.110),(.052,.071,.103),(.036,.079,.100),
                    (.019,.083,.101),(.011,.084,.106)]
            optics=softened_outline([v(side*x,y,z) for x,y,z in bounds])
            if side<0:
                optics.reverse()
            lens("Dark wraparound lens",rig,optics,surfaces["glasses"])
            strip("Thin acetate frame",rig,optics+optics[:1],.00175,surfaces["glasses_edge"])
            strip("Temple glasses arm",rig,[v(side*.062,.058,.124),v(side*.066,.040,.121),
                  v(side*.069,.012,.114),v(side*.070,-.016,.104)],.00255,surfaces["glasses_edge"])
            strip("Heavy straight eyebrow",rig,[landmark(side*x,z,.0008) for x,z in
                  ((.012,.135),(.024,.1365),(.039,.136),(.053,.134))],.0014,surfaces["hair_dark"])

    mouth_z=.052 if john else .050
    mouth_width=.0187 if john else .022
    mouth=[]
    for i in range(9):
        t=i/4-1
        z=mouth_z+.003*cos(t*pi/2)-.0019*abs(t)+(sin(t*pi*2)*.0009 if john else 0)
        mouth.append(landmark(t*mouth_width,z,.00068))
    strip("Closed mouth crease",rig,mouth,.00085 if john else .00110,surfaces["mouth"])
    if not john:
        strip("Low slim glasses bridge",rig,[v(-.011,.082,.123),v(0,.087,.125),v(.011,.082,.123)],
              .0022,surfaces["glasses_edge"])

    # Parting and hairline use a continuous skull cap. The separate curtain lobes are broad and swept.
    scalp=[(.057,-.008,.063,.053),(.080,-.012,.069,.060),(.121,-.011,.070,.070),
           (.146,-.011,.070,.070),(.166,-.012,.065,.063),(.183,-.013,.061,.057),
           (.197,-.014,.050,.045),(.208,-.014,.035,.036),(.226 if john else .219,-.012,.004,.004)]
    n=72
    layers=19
    hair=[]
    hair_color=[]
    for layer in range(layers):
        height=layer/(layers-1)
        for i in range(n):
            theta=i*2*pi/n
            s,c=sin(theta),cos(theta)
            f=max(0,s)
            if john:
                edge=.067+.084*f**.50+.009*c*f+.019*abs(c)**8-.024*max(0,-s)**2
            else:
                edge=.067+.097*f**.48+.007*cos(theta*4)*f+.022*abs(c)**8-.010*max(0,-s)**2
            z=edge+(scalp[-1][0]-edge)*height
            cy,w,d=span(scalp,z)
            if not john:
                w=max(w,span(rows,z)[1]+.002)*(1+.009*cos(theta*8))
            ripple=(.00110 if john else .00083)*sin(theta*19+height*18)*sin(pi*height)
            x=(w+ripple)*copysign(abs(c)**(.80 if john else .68),c)
            y=cy+(d+ripple)*copysign(abs(s)**.85,s)
            # The swept front sits above the frontal head surface, including the temples.
            if s>0 and abs(x)<span(rows,z)[1] and z<rows[-1][0]:
                y=max(y,front(x,z)+.0021*s)
            hair.append(v(x,y,z))
            flow=(sin(theta*13+height*(24 if john else 12))+.46*sin(theta*32-height*14))
            sheen=.18*flow+.23*sin(pi*height)*max(0,s)
            brown=(.046,.022,.012) if john else (.024,.011,.007)
            hair_color.extend([*(channel*(1+sheen) for channel in brown),1])
    hair_faces=[(r*n+i,r*n+(i+1)%n,(r+1)*n+(i+1)%n,(r+1)*n+i)
                for r in range(layers-1) for i in range(n)]
    hair_faces.append(tuple(range((layers-1)*n,layers*n)))
    hair_shell=mesh("Asymmetric 1991 haircut",rig,hair,hair_faces,surfaces["hair"])
    apply_portrait_color(hair_shell,material(prefix+" Hair shade",(.026,.014,.008),.70),hair_color)

    if john:
        lobes=[
            ([(-.008,.030,.219,.007,.004),(.015,.053,.206,.019,.011),(.035,.064,.184,.024,.010),
              (.049,.061,.158,.017,.009),(.056,.050,.134,.009,.005),(.057,.046,.126,.001,.001)],"hair"),
            ([(-.015,.037,.214,.007,.004),(-.032,.058,.197,.015,.012),(-.037,.065,.175,.020,.011),
              (-.049,.061,.159,.015,.009),(-.058,.044,.140,.009,.004),(-.063,.033,.132,.001,.002)],"hair"),
            ([(-.004,.040,.217,.003,.002),(.014,.068,.194,.010,.005),(.021,.076,.173,.010,.006),
              (.039,.065,.155,.008,.003),(.048,.054,.145,.002,.002)],"hair_warm"),
            ([(-.023,.033,.213,.004,.002),(-.036,.054,.199,.010,.004),(-.050,.056,.180,.009,.004),
              (-.057,.043,.159,.007,.003),(-.061,.033,.144,.001,.002)],"hair_warm"),
        ]
        for points,response in lobes:
            forelock(rig,v,points,surfaces[response])
        for side in (-1,1):
            strip("Subtle longer sideburn",rig,[v(side*.062,.018,.140),v(side*.067,.009,.124),
                v(side*.066,.012,.105)],.0056,surfaces["hair"])
    else:
        for side in (-1,1):
            strip("Cropped 1991 sideburn",rig,[v(side*.064,.011,.136),v(side*.066,.012,.113),
                  v(side*.066,.010,.100)],.0043,surfaces["hair"])
    return rig


def leg(root, prefix, sign, thigh, shin, surfaces, john):
    side = "R" if sign > 0 else "L"
    scale = 1 if john else 1.25
    hip = joint(prefix+"_Thigh_"+side, root, (sign*(.084 if john else .112),0,0))
    profile("Denim thigh" if john else "Leather thigh", hip,
            [(thigh*t, 0, -.003, w*scale, d*scale)
              for t,w,d in [(-.18,.061,.065),(-.03,.066,.072),(.16,.067,.068),(.5,.054,.06),
                             (.78,.051,.053),(.95,.045,.044),(1.08,.041,.041)]],
            surfaces["pants"], 16, .80)
    strip("Outer thigh seam",hip,[(sign*.054*scale,.028,thigh*.08),(sign*.056*scale,.023,thigh*.32),
          (sign*.049*scale,.018,thigh*.66),(sign*.04*scale,.018,thigh*.98)],.0024,surfaces["pants_highlight"])
    knee = joint(prefix+"_Shin_"+side, hip, (0,0,thigh))
    profile("Trouser leg",knee,[(shin*t, 0, -.003, w*scale, d*scale)
            for t,w,d in [(-.11,.043,.048),(.06,.046,.049),(.19,.048,.052),(.41,.043,.044),
                           (.72,.033,.034),(.96,.035,.034),(1.03,.035,.035)]],
            surfaces["pants"],16,.84)
    strip("Trouser crease",knee,[(sign*.019,.042*scale,.018),(sign*.031,.041*scale,shin*.17),
          (sign*.019,.036*scale,shin*.49),(sign*.025,.033*scale,shin*.86)],.0028,surfaces["pants_highlight"])
    cuff = joint(prefix+"_Boot_"+side, knee, (0,0,shin))
    boot_sections = [(-.049,.051,.042,.109),(-.037,.053,.045,.10),(-.017,.045,.046,.094),
                     (.003,.022,.043,.075),(.035,.012,.037,.052),(.066,.001,.031,.033)]
    if not john:
        boot_sections.append((.092,0,.031,.034))
    profile("Bike shoe" if john else "Riding boot",cuff,
            [(z*scale,0,y*scale,w*scale,d*scale) for z,y,w,d in boot_sections],
            surfaces["shoe"], 16, .62)
    profile("Rubber outsole",cuff,[(-.060*scale,0,.049*scale,.044*scale,.11*scale),
            (-.052*scale,0,.050*scale,.047*scale,.112*scale),
            (-.042*scale,0,.050*scale,.046*scale,.111*scale)],surfaces["sole"],16,.59)
    if john:
        for y in (.029,.048,.065):
            strip("Short shoe lace",cuff,[(-.026,y,.018),(.025,y+.003,.019)],.0019,surfaces["detail"])


def arm(rig, prefix, sign, shoulder_x, shoulder_z, upper, lower, surfaces, john):
    side = "R" if sign > 0 else "L"
    scale = 1 if john else 1.23
    upper_joint = joint(prefix+"_UpperArm_"+side, rig, (sign*shoulder_x,.025,shoulder_z))
    profile("Upper jacket sleeve", upper_joint,
            [(upper*t, 0, 0, w*scale, d*scale)
             for t,w,d in [(-.19,.054,.055),(-.04,.062,.062),(.12,.066,.066),(.31,.06,.063),
                            (.56,.052,.055),(.82,.049,.049),(1.12,.05,.050)]],
            surfaces["jacket"], 16, .76)
    elbow = joint(prefix+"_Forearm_"+side, upper_joint, (0,0,upper))
    profile("Forearm jacket sleeve",elbow,
            [(lower*t,0,0,w*scale,d*scale)
              for t,w,d in [(-.12,.048,.048),(.03,.052,.051),(.22,.053,.051),(.36,.048,.045),
                             (.65,.039,.039),(.86,.036,.036),(1.03,.034,.034)]],
            surfaces["jacket"],16,.8)
    profile("Jacket cuff",elbow,[(lower*.87,0,0,.037*scale,.036*scale),
            (lower*1.01,0,0,.037*scale,.036*scale),(lower*1.08,0,0,.032*scale,.032*scale)],
            surfaces["jacket_dark"],14,.8)
    for segment, length in ((upper_joint,upper),(elbow,lower)):
        for position in ((.53,.72,.88) if john else (.31,.81)):
            strip("Sleeve fold",segment,[(sign*.031*scale,-.037*scale,length*(position-.06)),
                  (sign*.05*scale,0,length*position),(sign*.033*scale,.036*scale,length*(position+.035))],
                  .003 if john else .0033,surfaces["jacket_light"])
        if john:
            strip("Sleeve fabric seam",segment,[(0,-.05,length*.08),(sign*.026,-.046,length*.42),
                  (sign*.022,-.038,length*.8)],.0026,surfaces["jacket_dark"])

    hand = joint(prefix+"_Hand_"+side, elbow, (0,0,lower))
    skin = surfaces["skin"] if john else surfaces["jacket_dark"]
    ellipsoid("Gloved palm" if not john else "Hand palm",hand,(0,0,.028*scale),
              (.029*scale,.026*scale,.042*scale),skin,14)
    for index in range(4):
        ellipsoid("Curled finger",hand,((index-1.5)*.013*scale,.015*scale,.047*scale),
                  (.0068*scale,.012*scale,.015*scale),skin,8)
    ellipsoid("Thumb on grip",hand,(-sign*.022*scale,.015*scale,.026*scale),
              (.012*scale,.014*scale,.019*scale),skin,10)


def batch_surfaces(root):
    """Join each rigid part's decorative meshes into one glTF node."""
    for part in [root, *(child for child in root.children_recursive if child.type == "EMPTY")]:
        bodies = [child for child in part.children if child.type == "MESH"]
        if len(bodies) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for child in bodies:
            child.select_set(True)
        bpy.context.view_layer.objects.active = bodies[0]
        bpy.ops.object.join()
        bpy.context.view_layer.objects.active.name = part.name+" Geometry"


def build_rider(prefix, john):
    surfaces = palette(prefix, john)
    root = joint(prefix)
    scale = 1 if john else 1.31
    profile("Seated pelvis",root,[(-.116*scale,0,-.016,.074*scale,.061*scale),
            (-.089*scale,0,-.023,.102*scale,.078*scale),(-.025*scale,0,-.018,.117*scale,.092*scale),
            (.035*scale,0,-.008,.119*scale,.091*scale),(.081*scale,0,-.005,.108*scale,.077*scale)],
            surfaces["pants"],16,.75)
    rig = torso(root,prefix,surfaces,john)
    face(rig,prefix,surfaces,john)
    thickness = (.355,.335,.246,.216,.146,.425) if john else (.410,.415,.318,.268,.217,.526)
    thigh, shin, upper, lower, shoulder_x, shoulder_z = thickness
    for sign in (-1,1):
        leg(root,prefix,sign,thigh,shin,surfaces,john)
        arm(rig,prefix,sign,shoulder_x,shoulder_z,upper,lower,surfaces,john)
    batch_surfaces(root)
    return root


def build_john():
    return build_rider("John", True)


def build_t800():
    return build_rider("T800", False)
