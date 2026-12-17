"""Encoder knob and stainless fasteners for the matcher renders (render only).

The STEP export leaves the PEC12R encoder's 6 mm D-shaft bare and gives every
fastener the same flat gray. The owner confirmed the built matcher used a
black plastic knob and stainless (silver) screws, and that the housing's other
front holes were empty. Knob proportions are a typical ribbed knob for a 6 mm
shaft, not a measured part.

Lengths are metres in the source CAD frame. `normal` is the builder's
presentation transform, applied last, as in matcher_leads.py. Call after
build_matcher_exhibit.py's normalisation; the live exhibit export happens
before that and is unchanged.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

SHAFT_CENTRE = (.04625, -.0025)  # x, z of the PEC12R D-shaft
HOUSING_FACE_Y = -.0887          # flat housing face around the shaft
KNOB_GAP = .0015                 # knob skirt clears the face
KNOB_RADIUS = .0070
KNOB_HEIGHT = .0130
RIBS = 24
RIB_DEPTH = .00035
HOUSING_FRONT_Y = -.060           # CAD y in front of the box: hardware on the housing
HOUSING_INTERIOR = ((.004, .089), (-.107, -.0380), (-.026, .060))  # CAD x, y, z; module pins reach y -38.7 mm
FASTENER_PREFIXES = ('Socket button head screw', 'Hex nut', 'Hex socket head cap screw', '94356A118')


def _material(name, rgb, roughness, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (*rgb, 1)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Coat Weight'].default_value = coat
    return mat


def _knob_mesh():
    """Ribbed cylinder along -y with a chamfered, slightly domed face and pointer ridge."""
    bm = bmesh.new()
    count = RIBS * 2

    def ring(y, scale, ribbed=True):
        verts = []
        for k in range(count):
            angle = 2 * math.pi * k / count
            radius = KNOB_RADIUS - (RIB_DEPTH if ribbed and k % 2 else 0)
            verts.append(bm.verts.new((math.cos(angle) * radius * scale, y, math.sin(angle) * radius * scale)))
        return verts

    back = -KNOB_GAP
    profile = [ring(back, .97, False), ring(back - .0006, 1.0), ring(back - KNOB_HEIGHT + .0012, 1.0),
               ring(back - KNOB_HEIGHT + .0003, .93), ring(back - KNOB_HEIGHT, .84, False)]
    for a, b in zip(profile, profile[1:]):
        for k in range(count):
            bm.faces.new((a[k], a[(k + 1) % count], b[(k + 1) % count], b[k]))
    bm.faces.new(list(reversed(profile[0])))
    # Shallow dome on the face.
    apex = bm.verts.new((0, back - KNOB_HEIGHT - .0004, 0))
    rim = profile[-1]
    for k in range(count):
        bm.faces.new((rim[k], rim[(k + 1) % count], apex))
    # Pointer ridge from the centre toward the edge, pointing up.
    ridge = bmesh.ops.create_cube(bm, size=1)['verts']
    for vertex in ridge:
        x, y, z = vertex.co
        vertex.co = (x * .0007, back - KNOB_HEIGHT - .0003 + y * .0006, .0031 + z * .0042)
    mesh = bpy.data.meshes.new('PEC12R knob')
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = abs(polygon.normal.y) < .6
    return mesh


def add_knob(scene, normal, collection=None):
    """Black plastic knob on the encoder shaft; returns the object."""
    encoder = next((obj for obj in scene.objects if obj.name.startswith('PEC12R')), None)
    if encoder is None:
        return None
    mesh = _knob_mesh()
    mesh.materials.append(_material('Exhibit — black plastic knob', (.018, .018, .019), .42, coat=.15))
    knob = bpy.data.objects.new('PEC12R black plastic knob', mesh)
    (collection or scene.collection).objects.link(knob)
    knob.matrix_world = normal @ Matrix.Translation((SHAFT_CENTRE[0], HOUSING_FACE_Y, SHAFT_CENTRE[1]))
    knob['exhibit_group'] = 'control'
    return knob


def group_housing_hardware(scene, normal):
    """Move the housing's encoder, bezel screws, nuts and controller board with the housing.

    build_matcher_exhibit.group() files them under 'body' by name, so in the
    film's assembly the housing slid out and left them floating in place.
    Hardware in front of the box (CAD y < -60 mm) belongs to the housing; the
    back plate's cap screws stay with the box.
    """
    to_cad = normal.inverted()
    moved = []
    for obj in scene.objects:
        if obj.type != 'MESH' or not obj.name.startswith(('PEC12R', *FASTENER_PREFIXES)):
            continue
        corners = [to_cad @ (obj.matrix_world @ Vector(corner)) for corner in obj.bound_box]
        if sum(corner.y for corner in corners) / 8 < HOUSING_FRONT_Y:
            obj['exhibit_group'] = 'control'
            moved.append(obj.name)
    # The controller board and everything on it sit inside the housing, but
    # group() only catches objects named 'Board*', so the bare core left with
    # the housing while its copper, solder mask, headers, Teensy and drivers
    # stayed in the box. Anything wholly inside the housing goes with it.
    (x0, x1), (y0, y1), (z0, z1) = HOUSING_INTERIOR
    for obj in scene.objects:
        if obj.type != 'MESH' or obj.get('exhibit_group'):
            continue
        corners = [to_cad @ (obj.matrix_world @ Vector(corner)) for corner in obj.bound_box]
        lo = [min(c[i] for c in corners) for i in range(3)]
        hi = [max(c[i] for c in corners) for i in range(3)]
        if x0 <= lo[0] and hi[0] <= x1 and y0 <= lo[1] and hi[1] <= y1 and z0 <= lo[2] and hi[2] <= z1:
            obj['exhibit_group'] = 'control'
            moved.append(obj.name)
    return moved


def stainless_fasteners(scene):
    """Satin stainless on every fastener from the STEP export."""
    steel = _material('Exhibit — stainless fastener', (.62, .63, .64), .30, metallic=1.0)
    count = 0
    for obj in scene.objects:
        if obj.type == 'MESH' and obj.name.startswith(FASTENER_PREFIXES):
            obj.data.materials.clear()
            obj.data.materials.append(steel)
            count += 1
    return count


# Back wall: two SO-239 (UHF) chassis sockets and the capacitor bracket screws.
# The cover photo of the built matcher shows silver SO-239 sockets on the box
# wall and brass nuts at the ends of the big capacitor's rear support. The CAD
# has the matching holes but no parts. SO-239 proportions follow the common
# square-flange panel socket (25.4 mm flange, 5/8-24 barrel), not a measured part.
BACK_WALL_OUTER_Y = .0900        # outside face of the back wall
BACK_WALL_INNER_Y = .0862
SO239_CENTRES = ((.0117, .0175), (.0808, .0175))   # x, z of the 16 mm wall holes
BRACKET_SCREWS = ((.0162, .0375), (.0762, .0375))  # bracket holes that pass through the wall
BRACKET_INNER_Y = .0822          # inside face of the white mounting bracket


def _lathe(name, profile, segments=32, smooth=True):
    """Revolve (radius, y) points about the local y axis; ends with radius 0 close the shape."""
    bm = bmesh.new()
    rings = []
    for radius, y in profile:
        if radius == 0:
            rings.append([bm.verts.new((0, y, 0))])
            continue
        rings.append([bm.verts.new((math.cos(2 * math.pi * k / segments) * radius, y,
                                    math.sin(2 * math.pi * k / segments) * radius)) for k in range(segments)])
    for a, b in zip(rings, rings[1:]):
        for k in range(segments):
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[(k + 1) % segments], b[k]))
            elif len(b) == 1:
                bm.faces.new((a[k], a[(k + 1) % segments], b[0]))
            else:
                bm.faces.new((a[k], a[(k + 1) % segments], b[(k + 1) % segments], b[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = smooth and abs(polygon.normal.y) < .7
    return mesh


def _hex_nut(name, across_flats, thickness, y0, direction):
    """Hex prism from y0 along +/-y with chamfered corners, plus the screw tip through it."""
    corner = across_flats / math.sqrt(3)
    step = direction * thickness
    chamfer = direction * thickness * .18
    # A 12-sided lathe reads as a chamfered hex once corners are pushed out.
    profile = [(0, y0), (corner * .86, y0), (corner, y0 + chamfer), (corner, y0 + step - chamfer),
               (corner * .86, y0 + step), (0, y0 + step)]
    mesh = _lathe(name, profile, segments=6, smooth=False)
    for vertex in mesh.vertices:  # rotate so a flat faces up
        x, z = vertex.co.x, vertex.co.z
        angle = math.pi / 6
        vertex.co.x, vertex.co.z = x * math.cos(angle) - z * math.sin(angle), x * math.sin(angle) + z * math.cos(angle)
    return mesh


def _button_head(name, y0, direction, radius=.00285, height=.00165, shank_len=0.0, shank_radius=.0015):
    """ISO 7380 style dome on a face at y0, pointing along `direction`; optional shank the other way."""
    d = direction
    profile = [(0, y0 + d * height)]
    for k in range(1, 7):
        t = k / 6
        profile.append((radius * math.sin(t * math.pi / 2) * .98, y0 + d * height * math.cos(t * math.pi / 2) ** .8))
    profile += [(radius, y0 + d * .0003), (radius, y0)]
    if shank_len:
        profile += [(shank_radius, y0), (shank_radius, y0 - d * shank_len), (shank_radius * .8, y0 - d * (shank_len + .0003)),
                    (0, y0 - d * (shank_len + .0003))]
    else:
        profile.append((0, y0))
    return _lathe(name, profile, segments=24)


def _socket_recess(mesh, y_face, direction, width=.002, depth=.0009):
    """Mark faces near the dome top with the dark socket material (slot 1)."""
    for polygon in mesh.polygons:
        c = polygon.center
        if math.hypot(c.x, c.z) < width / 2 * 1.2 and (c.y - y_face) * direction > 0:
            polygon.material_index = 1


def _place(scene, name, mesh, materials, location, normal, group, collection):
    for material in materials:
        mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    (collection or scene.collection).objects.link(obj)
    obj.matrix_world = normal @ Matrix.Translation(location)
    obj['exhibit_group'] = group
    return obj


def add_back_wall_hardware(scene, normal, collection=None):
    """SO-239 sockets in the back wall and brass-nutted bracket screws; returns the objects."""
    if 'Aluminum Box Bottom' not in scene.objects:
        return []
    nickel = _material('Exhibit — nickel connector', (.70, .69, .66), .22, metallic=1.0)
    ptfe = _material('Exhibit — PTFE insulator', (.86, .86, .84), .48)
    silver = _material('Exhibit — silver contact', (.80, .79, .76), .18, metallic=1.0)
    steel = _material('Exhibit — stainless fastener', (.62, .63, .64), .30, metallic=1.0)
    socket_dark = _material('Exhibit — socket recess', (.02, .02, .02), .6, metallic=1.0)
    brass = bpy.data.materials.get('Exhibit — brass shaft') or _material('Exhibit — brass shaft', (.62, .40, .14), .2, 1.0)
    out, inner = BACK_WALL_OUTER_Y, BACK_WALL_INNER_Y
    objects = []
    for index, (x, z) in enumerate(SO239_CENTRES, 1):
        tag = f'SO-239 socket {index}'
        # Flange: 25.4 mm square plate with rounded corners, 1.6 mm thick.
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for vertex in bm.verts:
            vertex.co = (vertex.co.x * .0254, out + .0008 + vertex.co.y * .0016, vertex.co.z * .0254)
        edges = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 1e-6]
        bmesh.ops.bevel(bm, geom=edges, offset=.0022, segments=4, affect='EDGES')
        edges = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6 and e.calc_face_angle(0) > .5]
        bmesh.ops.bevel(bm, geom=edges, offset=.0002, segments=1, affect='EDGES')
        flange = bpy.data.meshes.new(tag + ' flange')
        bm.to_mesh(flange)
        bm.free()
        objects.append(_place(scene, tag + ' flange', flange, [nickel], (x, 0, z), normal, 'body', collection))
        # Barrel: 5/8-24 thread as shallow grooves, open mouth with the PTFE insulator set back.
        face = out + .0016
        profile = [(.0062, face + .0001), (.0080, face), (.0080, face + .0012)]
        y = face + .0012
        while y < face + .0098:
            profile += [(.00795, y), (.00760, y + .0005), (.00795, y + .00106)]
            y += .00106
        mouth = face + .0108
        profile += [(.0076, mouth), (.0064, mouth), (.0064, mouth - .0052), (0, mouth - .0052)]
        profile = [(0, face + .0001)] + profile
        objects.append(_place(scene, tag + ' barrel', _lathe(tag + ' barrel', profile, 48), [nickel], (x, 0, z), normal, 'body', collection))
        # PTFE insulator set 2.4 mm back from the mouth, with the centre contact in its bore.
        insul = [(0, mouth - .0040), (.0021, mouth - .0040), (.0021, mouth - .0024), (.0063, mouth - .0024),
                 (.0063, mouth - .0050), (0, mouth - .0050)]
        objects.append(_place(scene, tag + ' insulator', _lathe(tag + ' insulator', insul, 40), [ptfe], (x, 0, z), normal, 'body', collection))
        contact = [(0, mouth - .0040), (.0016, mouth - .0040), (.0016, mouth - .0028), (.0011, mouth - .0028),
                   (.0011, mouth - .0039), (0, mouth - .0039)]
        objects.append(_place(scene, tag + ' contact', _lathe(tag + ' contact', contact, 24), [silver], (x, 0, z), normal, 'body', collection))
        # Through the wall: nickel body collar, rear PTFE stub and solder cup inside the box.
        collar = [(0, out + .0001), (.0078, out + .0001), (.0078, inner - .0008), (0, inner - .0008)]
        objects.append(_place(scene, tag + ' collar', _lathe(tag + ' collar', collar, 40), [nickel], (x, 0, z), normal, 'body', collection))
        rear = [(0, inner - .0007), (.0049, inner - .0007), (.0049, inner - .0048), (0, inner - .0048)]
        objects.append(_place(scene, tag + ' rear insulator', _lathe(tag + ' rear insulator', rear, 40), [ptfe], (x, 0, z), normal, 'body', collection))
        cup = [(0, inner - .0047), (.0012, inner - .0047), (.0012, inner - .0088), (.0009, inner - .0092), (0, inner - .0092)]
        objects.append(_place(scene, tag + ' solder cup', _lathe(tag + ' solder cup', cup, 20), [silver], (x, 0, z), normal, 'body', collection))
        # Four stainless flange screws with nuts inside the wall.
        for sx in (-.00915, .00915):
            for sz in (-.00915, .00915):
                head = _button_head(tag + ' screw', face, 1, radius=.0023, height=.0013,
                                    shank_len=(face - inner) + .0017, shank_radius=.00125)
                _socket_recess(head, face + .0008, 1, width=.0016)
                objects.append(_place(scene, tag + ' flange screw', head, [steel, socket_dark],
                                      (x + sx, 0, z + sz), normal, 'body', collection))
                nut = _hex_nut(tag + ' nut', .0055 * .8, .0018, inner, -1)
                objects.append(_place(scene, tag + ' flange nut', nut, [steel], (x + sx, 0, z + sz), normal, 'body', collection))
    # Capacitor bracket: M3 button heads outside, brass nuts on the bracket's inner face.
    for index, (x, z) in enumerate(BRACKET_SCREWS, 1):
        tag = f'C3 bracket screw {index}'
        head = _button_head(tag, out, 1, shank_len=(out - BRACKET_INNER_Y) + .0036)
        _socket_recess(head, out + .001, 1)
        objects.append(_place(scene, tag, head, [steel, socket_dark], (x, 0, z), normal, 'body', collection))
        nut = _hex_nut(f'C3 bracket brass nut {index}', .0055, .0024, BRACKET_INNER_Y, -1)
        objects.append(_place(scene, f'C3 bracket brass nut {index}', nut, [brass], (x, 0, z), normal, 'body', collection))
    return objects
