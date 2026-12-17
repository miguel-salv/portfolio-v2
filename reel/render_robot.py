#!/usr/bin/env python3
"""Procedurally build and render the trash-collection robot story.

Usage:
  /opt/homebrew/bin/blender --background --python reel/render_robot.py -- --preview
  /opt/homebrew/bin/blender --background --python reel/render_robot.py

The Blender scene, transparent frames, and representative previews stay in
reel/robot/. Final light/dark composites are written to
public/assets/stories/robot/.
"""

from math import atan2, cos, pi, radians, sin
from pathlib import Path
import subprocess
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "reel" / "robot"
FRAMES = WORK / "frames"
PREVIEWS = WORK / "previews"
OUTPUT = ROOT / "public" / "assets" / "stories" / "robot"
BLEND = WORK / "robot-studio.blend"

FPS = 30
FRAME_START = 1
FRAME_END = 120
RES_X = 1920
RES_Y = 1080
SAMPLES = 20
PREVIEW = "--preview" in sys.argv

LIGHT_BG = "ece1cd"
DARK_BG = "181817"


def material(name, color, roughness=0.5, metallic=0.0, alpha=1.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, alpha)
    bsdf.inputs["Roughness"].default_value = roughness
    metallic_input = bsdf.inputs.get("Metallic")
    if metallic_input:
        metallic_input.default_value = metallic
    specular = bsdf.inputs.get("Specular IOR Level")
    if specular:
        specular.default_value = 0.24
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "DITHERED"
    if emission:
        emission_color = bsdf.inputs.get("Emission Color")
        emission_strength = bsdf.inputs.get("Emission Strength")
        if emission_color:
            emission_color.default_value = (*emission[0], 1.0)
        if emission_strength:
            emission_strength.default_value = emission[1]
    return mat


def parent_local(obj, parent, location=(0, 0, 0), rotation=(0, 0, 0)):
    obj.parent = parent
    obj.location = location
    obj.rotation_euler = rotation
    return obj


def smooth(obj):
    if obj.type == "MESH":
        for poly in obj.data.polygons:
            poly.use_smooth = True
    return obj


def recalculate_normals(mesh):
    data = bmesh.new()
    data.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(data, faces=data.faces)
    data.to_mesh(mesh)
    data.free()


def cube(name, location, scale, mat, parent=None, bevel=0.08, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add()
    obj = bpy.context.object
    obj.name = name
    parent_local(obj, parent, location, rotation)
    obj.scale = (scale[0] / 2, scale[1] / 2, scale[2] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        modifier = obj.modifiers.new("Soft manufactured edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
    obj.data.materials.append(mat)
    return obj


def cylinder(
    name,
    location,
    radius,
    depth,
    mat,
    parent=None,
    rotation=(0, 0, 0),
    vertices=32,
    bevel=0.03,
):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth)
    obj = bpy.context.object
    obj.name = name
    parent_local(obj, parent, location, rotation)
    if bevel:
        modifier = obj.modifiers.new("Edge rolloff", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
    obj.data.materials.append(mat)
    return smooth(obj)


def rounded_box(name, location, size, corner, mat, parent=None, bevel=0.008):
    """Extruded rounded footprint: large plan corners, small thickness bevel."""
    hx, hy, hz = (dimension * 0.5 for dimension in size)
    corner = min(corner, hx, hy)
    outline = []
    for cx, cy, start in ((hx-corner, hy-corner, 0),
                          (-hx+corner, hy-corner, pi/2),
                          (-hx+corner, -hy+corner, pi),
                          (hx-corner, -hy+corner, 3*pi/2)):
        for step in range(9):
            angle = start + step*pi/16
            outline.append((cx+corner*cos(angle), cy+corner*sin(angle)))
    count = len(outline)
    vertices = [(x, y, z) for z in (-hz, hz) for x, y in outline]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2*count))]
    faces += [(i, (i+1)%count, (i+1)%count+count, i+count) for i in range(count)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    recalculate_normals(mesh)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, parent, location)
    mesh.materials.append(mat)
    for face in mesh.polygons:
        if face.index >= 2:
            face.use_smooth = True
    if bevel:
        edge = obj.modifiers.new('Small manufactured edge', 'BEVEL')
        edge.width, edge.segments = bevel, 3
    return obj


def bore_holes(obj, points, radius, depth):
    """Bake real holes along local Z; no cutters are retained in the scene."""
    bpy.context.view_layer.update()
    for index, point in enumerate(points):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=depth)
        cutter = bpy.context.object
        cutter.name = f'{obj.name}_temporary_bore_{index}'
        cutter.matrix_world = obj.matrix_world.copy()
        cutter.location = obj.matrix_world @ Vector(point)
        modifier = obj.modifiers.new('Machined through hole', 'BOOLEAN')
        modifier.operation, modifier.solver, modifier.object = 'DIFFERENCE', 'EXACT', cutter
        bpy.context.view_layer.objects.active = obj
        while obj.modifiers[0] != modifier:
            bpy.ops.object.modifier_move_up(modifier=modifier.name)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
    obj['through_hole_count'] = len(points)
    obj['through_hole_radius'] = radius


def washer(name, location, radius, hole, thickness, mat, parent, rotation=(0, 0, 0)):
    vertices = []
    for z, r in ((-thickness/2, radius), (thickness/2, radius),
                 (-thickness/2, hole), (thickness/2, hole)):
        vertices += [(r*cos(i*2*pi/32), r*sin(i*2*pi/32), z) for i in range(32)]
    faces = []
    for i in range(32):
        j = (i+1)%32
        faces += [(i,j,j+32,i+32), (i+32,j+32,j+96,i+96),
                  (i+64,i+96,j+96,j+64), (i,j,j+64,i+64)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    recalculate_normals(mesh)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, parent, location, rotation)
    obj.data.materials.append(mat)
    return obj


def screw_head(name, location, radius, mat, parent, rotation=(0, 0, 0)):
    head = cylinder(name, location, radius, radius*.55, mat, parent,
                    rotation=rotation, vertices=20, bevel=radius*.12)
    for axis in (0, pi/2):
        cube(f'{name}_cross_{axis}', (0,0,radius*.29),
                    (radius*1.20, radius*.16, .0025),
                    bpy.data.materials['Satin black housings'], head,
                    bevel=0, rotation=(0,0,axis))
    return head


def pcb_board(name, location, size, holes, mat, mats, parent):
    board = rounded_box(name, location, size, .035, mat, parent, bevel=.003)
    bore_holes(board, [(x,y,0) for x,y in holes], .026, size[2]+.08)
    for index, (x,y) in enumerate(holes):
        washer(f'{name}_mounting_pad_{index}',
               (location[0]+x,location[1]+y,location[2]+size[2]/2+.002),
               .040,.026,.0035,mats['steel'],parent)
    return board


def shaped_tire(index, pivot, mats):
    """Rounded shoulder and broad diamond blocks around the existing axle."""
    profile = [(-.210,.34),(-.210,.405),(-.198,.48),(-.164,.533),
               (-.115,.55),(.115,.55),(.164,.533),(.198,.48),
               (.210,.405),(.210,.34),(.175,.315),(-.175,.315)]
    segments, vertices, faces = 64, [], []
    for x, radius in profile:
        vertices += [(x, radius*cos(i*2*pi/segments), radius*sin(i*2*pi/segments))
                     for i in range(segments)]
    for ring in range(len(profile)):
        nxt = (ring+1)%len(profile)
        for i in range(segments):
            j = (i+1)%segments
            faces.append((ring*segments+i, nxt*segments+i,
                          nxt*segments+j, ring*segments+j))
    mesh = bpy.data.meshes.new(f'RubberWheel_{index}')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    recalculate_normals(mesh)
    obj = bpy.data.objects.new(f'RubberWheel_{index}', mesh)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, pivot)
    mesh.materials.append(mats['rubber'])
    smooth(obj)
    # Keep the original maximum contact extent (.576) so seating does not
    # shift the arm assembly. The existing nominal rolling radius stays .55.
    vertices, faces = [], []
    for step in range(28):
        angle = step*2*pi/28
        for side in (-1, 1):
            footprint = [(side*.016, angle-.058), (side*.150, angle-.016),
                         (side*.180, angle+.052), (side*.035, angle+.038)]
            start = len(vertices)
            for radius in (.546, .576):
                vertices += [(x, radius*cos(a), radius*sin(a)) for x,a in footprint]
            faces += [(start,start+3,start+2,start+1),
                      (start+4,start+5,start+6,start+7)]
            faces += [(start+i,start+(i+1)%4,start+(i+1)%4+4,start+i+4) for i in range(4)]
    # One narrow center block carries the exact original lowest bound; its
    # endpoints sit on the same tread pattern rather than adding a hidden pad.
    for angle in (pi/2, 3*pi/2):
        start = len(vertices)
        vertices += [(x, radius*cos(a), radius*sin(a)) for radius in (.548,.576)
                     for x,a in ((-.015,angle-.028),(.015,angle-.028),
                                 (.015,angle),(-.015,angle))]
        faces += [(start,start+3,start+2,start+1),(start+4,start+5,start+6,start+7)]
        faces += [(start+i,start+(i+1)%4,start+(i+1)%4+4,start+i+4) for i in range(4)]
    mesh = bpy.data.meshes.new(f'Tread_{index}')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    recalculate_normals(mesh)
    tread = bpy.data.objects.new(f'Tread_{index}', mesh)
    bpy.context.scene.collection.objects.link(tread)
    parent_local(tread, pivot)
    mesh.materials.append(mats['tread'])
    edge = tread.modifiers.new('Rubber tread edge', 'BEVEL')
    edge.width, edge.segments = .006, 2
    # Bake the softened blocks, then normalize their contact extent. Otherwise
    # the bevel's tiny bound change would lift/lower every seated arm pivot.
    bpy.context.view_layer.objects.active = tread
    bpy.ops.object.modifier_apply(modifier=edge.name)
    factor = .576/max(abs(vertex.co.z) for vertex in mesh.vertices)
    for vertex in mesh.vertices:
        vertex.co.y *= factor
        vertex.co.z *= factor
    mesh.update()
    return obj


def uv_sphere(name, location, scale, mat, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16)
    obj = bpy.context.object
    obj.name = name
    parent_local(obj, parent, location)
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return smooth(obj)


def beam_between(name, start, end, width, depth, mat, parent):
    """Create a horizontal beam between two local points."""
    a = Vector(start)
    b = Vector(end)
    delta = b - a
    length = (delta.x * delta.x + delta.y * delta.y) ** 0.5
    angle = atan2(delta.y, delta.x)
    return cube(
        name,
        (a + b) * 0.5,
        (length, width, depth),
        mat,
        parent=parent,
        bevel=min(width, depth) * 0.25,
        rotation=(0, 0, angle),
    )


def tube(name, points, radius, mat, parent, cyclic=False):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 16
    data.bevel_depth = radius
    data.bevel_resolution = 6
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    spline.use_cyclic_u = cyclic
    for point, coordinate in zip(spline.bezier_points, points):
        point.co = coordinate
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, parent)
    obj.data.materials.append(mat)
    return obj


def label_wrap(name, z, radius, height, mat, parent):
    """Ribbon that follows the bottle wall instead of a flat card."""
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 8
    data.bevel_depth = 0.004
    data.extrude = height * 0.5
    spline = data.splines.new("POLY")
    spline.use_cyclic_u = True
    steps = 36
    spline.points.add(steps - 1)
    for index, point in enumerate(spline.points):
        angle = 2 * pi * index / steps
        point.co = (cos(angle) * radius, sin(angle) * radius, 0.0, 1.0)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, parent, (0.0, 0.0, z))
    obj.data.materials.append(mat)
    return obj


def empty(name, parent=None, location=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, parent, location)
    return obj


def key(obj, data_path, frame, value):
    setattr(obj, data_path, value)
    obj.keyframe_insert(data_path=data_path, frame=frame)


def add_wheel(root, x, y, index, mats):
    pivot = empty(f"WheelPivot_{index}", root, (x, y, 0.72))
    shaped_tire(index, pivot, mats)
    side = 1 if x > 0 else -1
    hub = cylinder(
        f"YellowHub_{index}", (side*.225, 0, 0), .36, .085,
        mats["yellow"], pivot, rotation=(0, radians(90), 0),
        vertices=64, bevel=.008,
    )
    holes = [(cos(i*2*pi/6)*.235, sin(i*2*pi/6)*.235, 0) for i in range(6)]
    bore_holes(hub, holes, .068, .20)
    # Molded center boss and a separate rim lip catch light around real holes.
    cylinder(f"HubBoss_{index}", (side*.270,0,0), .092,.055,
             mats["yellow"], pivot, rotation=(0,radians(90),0), bevel=.008)
    washer(f"HubRim_{index}", (side*.271,0,0), .355,.325,.012,
           mats["yellow"], pivot, rotation=(0,radians(90),0))
    screw_head(f"Axle_screw_{index}",(side*.306,0,0),.052,
               mats["steel"],pivot,rotation=(0,side*radians(90),0))
    motor_x = side * (abs(x) - 0.36)
    cube(
        f"YellowMotorMount_{index}",
        (motor_x, y, 0.98),
        (0.34, 0.42, 0.70),
        mats["yellow"],
        root,
        bevel=0.05,
    )
    cylinder(
        f"MotorCap_{index}",
        (motor_x, y, 1.38),
        0.12,
        0.08,
        mats["steel"],
        root,
        vertices=24,
        bevel=0.015,
    )
    deck_x = abs(x) - 0.53
    cube(
        f"ServoBracketDeck_{index}",
        (side * (deck_x - 0.23), y, 0.722),
        (0.40, 0.38, 0.05),
        mats["print"],
        root,
        bevel=0.012,
    )
    cube(
        f"ServoBracketFace_{index}",
        (side * (deck_x - 0.035), y, 0.98),
        (0.04, 0.38, 0.50),
        mats["print"],
        root,
        bevel=0.012,
    )
    cylinder(
        f"ServoBracketBolt_{index}",
        (side * (deck_x - 0.35), y, 0.754),
        0.03,
        0.02,
        mats["steel"],
        root,
        vertices=12,
        bevel=0,
    )
    for offset in (-.125,.125):
        screw_head(f"MotorBracketScrew_{index}_{offset}",
                   (side*(deck_x-.005), y+offset, 1.00), .028,
                   mats['steel'],root,rotation=(0,side*radians(90),0))
    washer(f"ServoBracketWasher_{index}", (side*(deck_x-.35),y,.759),
           .042,.016,.008,mats['steel'],root)
    # End-bell disc, central fastener and wire terminal seats on the TT motor.
    cylinder(f"MotorEndBell_{index}",(motor_x,y,1.428),.10,.025,
             mats['black'],root,vertices=32,bevel=.004)
    screw_head(f"MotorEndScrew_{index}",(motor_x,y,1.451),.027,mats['steel'],root)
    for offset in (-.047,.047):
        cube(f"MotorTerminal_{index}_{offset}",(motor_x+offset,y,1.438),
             (.025,.055,.016),mats['steel'],root,.003)
    return pivot


PI_MODEL = ROOT / "reel" / "models" / "raspberry-pi-4.blend"
# The block model drew the 56 x 85 mm Pi 4 as 1.16 x 1.76 units.
PI_SCALE = 1.76 / 0.085  # scene units per metre


def pi_mm(*millimetres):
    """Pi 4 board millimetres to scene units."""
    values = tuple(v * PI_SCALE / 1000 for v in millimetres)
    return values if len(values) > 1 else values[0]


def add_raspberry_pi(root, mats, cx, cy, deck_top):
    """The archived Raspberry Pi 4 Model B CAD (from the Drive-by-Wire
    assembly, see reel/extract_pi_asset.py) on 3 mm brass standoffs.
    USB / Ethernet face +Y, away from the arms; the GPIO header runs along -X.
    Port positions below are measured from that CAD, relative to the PCB's
    underside centre."""
    stand = pi_mm(3.0)
    bottom = deck_top + stand
    with bpy.data.libraries.load(str(PI_MODEL), link=False) as (source, target):
        target.objects = list(source.objects)
    for obj in target.objects:
        bpy.context.scene.collection.objects.link(obj)
        local = obj.matrix_basis.copy()  # unparented: basis is the CAD placement
        obj.parent = root
        obj.matrix_parent_inverse.identity()
        obj.matrix_basis = (Matrix.Translation((cx, cy, bottom)) @ Matrix.Diagonal((PI_SCALE,) * 3 + (1,))
                            @ local)
    # Bevel radii in the Pi finishes were set in metres; the board is scaled up.
    for mat in {slot.material for obj in target.objects for slot in obj.material_slots if slot.material}:
        if mat.node_tree and not mat.get("robot_scaled"):
            for node in mat.node_tree.nodes:
                if node.type == "BEVEL":
                    node.inputs["Radius"].default_value *= PI_SCALE
            mat["robot_scaled"] = True

    # M2.5 x 3 mm hex brass standoffs and pan-head screws on the 58 x 49 mm pattern.
    for ox, oy in ((-24.5, -39.0), (24.5, -39.0), (-24.5, 19.0), (24.5, 19.0)):
        x, y = cx + pi_mm(ox), cy + pi_mm(oy)
        cylinder(f"PiStandoff_{ox}_{oy}", (x, y, deck_top + stand * 0.5), pi_mm(2.89), stand,
                 mats["brass"], root, vertices=6, bevel=0)
        screw_head(f"PiScrew_{ox}_{oy}", (x, y, bottom + pi_mm(1.6 + 0.7)), pi_mm(2.2), mats["steel"], root)

    def at(x, y, z):
        return (cx + pi_mm(x), cy + pi_mm(y), bottom + pi_mm(z))

    # GPIO outer row: pins 6 (GND), 8 (TXD) and 10 (RXD), pin 1 at the end away from the USB.
    return {
        "usb_left": at(0.97, 46.06 + 0.5, 14.5),    # blue USB 3 stack, upper port
        "usb_right": at(18.97, 46.06 + 0.5, 14.5),  # USB 2 stack, upper port
        "gpio_pins": [at(-25.8, y, 4.1) for y in (-29.09, -26.55, -24.01)],
        "usbc": at(29.52 + 0.5, -31.29, 2.8),
        "cy": cy,
    }


def add_webcam(scan, mats):
    """USB webcam seated on the tower. Lens faces -Y; the body stays on the box."""
    cube("WebcamBody", (0, 0.0, 0.10), (0.72, 0.50, 0.40), mats["charcoal"], scan, 0.07)
    cube("WebcamFoot", (0, 0.04, -0.16), (0.46, 0.36, 0.10), mats["black"], scan, 0.025)
    cylinder("WebcamRing", (0, -0.26, 0.10), 0.155, 0.06, mats["steel"], scan, rotation=(radians(90), 0, 0), vertices=28, bevel=0.012)
    cylinder("WebcamLens", (0, -0.29, 0.10), 0.105, 0.04, mats["lens"], scan, rotation=(radians(90), 0, 0), vertices=28, bevel=0.01)
    cube("WebcamLED", (0.20, -0.24, 0.16), (0.045, 0.018, 0.045), mats["red_emit"], scan, 0.004)
    cube("WebcamUSB", (0, 0.26, 0.0), (0.16, 0.10, 0.08), mats["steel"], scan, 0.01)
    cube("WebcamUSB_slot", (0, 0.32, 0.0), (0.10, 0.018, 0.05), mats["black"], scan, 0.002)
    # Back and top, the sides the catalogue camera sees: the clip hinge
    # barrel, a seam between the shells, microphone holes and a status LED.
    cylinder("WebcamHinge", (0, 0.22, -0.115), 0.05, 0.40, mats["black"], scan,
             rotation=(0, radians(90), 0), vertices=20, bevel=0.008)
    for xx in (-0.25, 0.25):
        cylinder(f"WebcamHingePin_{xx}", (xx, 0.22, -0.115), 0.022, 0.012, mats["steel"], scan,
                 rotation=(0, radians(90), 0), vertices=12, bevel=0)
    cube("WebcamSeam", (0, 0.0, 0.10), (0.724, 0.504, 0.008), mats["black"], scan, 0)
    for i in range(5):
        cylinder(f"WebcamMic_{i}", (-0.20 + i * 0.022, -0.12, 0.301), 0.007, 0.004, mats["black"], scan,
                 vertices=8, bevel=0)
    cube("WebcamTopLED", (0.24, 0.12, 0.300), (0.04, 0.025, 0.006), mats["red_emit"], scan, 0.002)


def add_power_bank(root, mats, cx, cy, deck_top):
    """USB power bank under the Pi, with a narrower tongue between the rear
    motor brackets so the Uno can sit past the Pi USB stacks."""
    sx, sy, sz = 2.00, 2.22, 0.42
    z = deck_top + sz * 0.5
    top = deck_top + sz
    hx, hy = sx * 0.5, sy * 0.5

    rounded_box("PowerBank", (cx,cy,z),(sx,sy,sz),.16,mats['powerbank'],root,.028)
    rounded_box("PowerBankLid", (cx,cy,top-.012),(sx-.055,sy-.055,.02),.145,mats['powerbank_lid'],root,.005)
    cube("PowerBankFace", (cx + hx - 0.02, cy + 0.28, z), (0.06, sy - 0.40, sz - 0.14), mats["charcoal"], root, 0.02)

    # Narrow enough to pass between the rear L-brackets (inner x ~0.73).
    tongue_sx, tongue_sy = 1.36, 0.88
    tongue_cy = cy + hy + tongue_sy * 0.5 - 0.10
    rounded_box("PowerBankTongue",(cx,tongue_cy,z),(tongue_sx,tongue_sy,sz),.10,mats['powerbank'],root,.02)
    rounded_box("PowerBankTongueLid",(cx,tongue_cy,top-.012),
                (tongue_sx-.055,tongue_sy-.055,.02),.085,mats['powerbank_lid'],root,.005)

    usb_x = cx + hx + 0.02
    for i, uy in enumerate((0.18, 0.46)):
        cube(f"PowerBankUSB_{i}", (usb_x, cy + uy, z + 0.02), (0.08, 0.22, 0.12), mats["steel"], root, 0.008)
        cube(f"PowerBankUSB_slot_{i}", (usb_x + 0.05, cy + uy, z + 0.02), (0.02, 0.14, 0.07), mats["black"], root, 0.002)
    cube("PowerBankUSBC", (usb_x, cy + 0.72, z - 0.04), (0.07, 0.14, 0.06), mats["steel"], root, 0.006)
    cube("PowerBankUSBC_slot", (usb_x + 0.04, cy + 0.72, z - 0.04), (0.02, 0.08, 0.035), mats["black"], root, 0.002)
    cube("PowerBankButton", (usb_x, cy - 0.15, z + 0.06), (0.04, 0.10, 0.08), mats["black"], root, 0.008)
    for i in range(4):
        cube(f"PowerBankLED_{i}", (usb_x + 0.01, cy - 0.15, z - 0.08 + i * 0.045), (0.02, 0.04, 0.03), mats["red_emit"], root, 0.002)

    return {
        "top": top,
        "usb_a0": (usb_x + 0.05, cy + 0.18, z + 0.02),
        "usb_a1": (usb_x + 0.05, cy + 0.46, z + 0.02),
        "usbc": (usb_x + 0.04, cy + 0.72, z - 0.04),
    }


def add_arduino_uno(root, mats, cx, cy, deck_top):
    """Arduino Uno R3 sitting with the Pi. USB-B faces +Y."""
    stand = 0.014
    pcb_h = 0.045
    pcb_z = deck_top + stand + pcb_h * 0.5
    top = pcb_z + pcb_h * 0.5
    sx, sy = 1.08, 0.72
    hx, hy = sx * 0.5, sy * 0.5

    holes = ((-hx+.08,-hy+.08),(hx-.08,-hy+.08),(-hx+.08,hy-.08),(hx-.08,hy-.08))
    pcb_board("UnoBoard", (cx,cy,pcb_z),(sx,sy,pcb_h),holes,mats['pcb_blue'],mats,root)
    for ox, oy in holes:
        cylinder(f"UnoStandoff_{ox}_{oy}", (cx + ox, cy + oy, deck_top + stand * 0.5), 0.03, stand, mats["steel"], root, vertices=10, bevel=0)

    cube("UnoUSB", (cx + 0.16, cy + hy + 0.05, top + 0.055), (0.24, 0.22, 0.11), mats["steel"], root, 0.01)
    cube("UnoUSB_slot", (cx + 0.16, cy + hy + 0.16, top + 0.055), (0.14, 0.02, 0.06), mats["black"], root, 0.002)
    cylinder("UnoBarrel", (cx - 0.22, cy + hy + 0.04, top + 0.055), 0.065, 0.16, mats["black"], root, rotation=(radians(90), 0, 0), vertices=16, bevel=0.008)
    cube("UnoBarrelTip", (cx - 0.22, cy + hy + 0.13, top + 0.055), (0.05, 0.04, 0.05), mats["steel"], root, 0.004)

    cube("UnoMCU", (cx - 0.02, cy - 0.04, top + 0.045), (0.30, 0.52, 0.09), mats["charcoal"], root, 0.008)
    cube("Uno16U2", (cx + 0.18, cy + 0.18, top + 0.03), (0.16, 0.20, 0.055), mats["charcoal"], root, 0.006)
    cube("UnoReset", (cx - 0.32, cy + 0.16, top + 0.035), (0.10, 0.10, 0.07), mats["black"], root, 0.01)
    cube("UnoCrystal", (cx + 0.32, cy - 0.08, top + 0.03), (0.12, 0.06, 0.055), mats["steel"], root, 0.006)
    for i, (lx, ly) in enumerate(((-0.38, 0.28), (-0.28, 0.28), (0.38, 0.30), (0.46, 0.30))):
        cube(f"UnoLED_{i}", (cx + lx, cy + ly, top + 0.02), (0.04, 0.06, 0.035), mats["red_emit"] if i < 2 else mats["steel"], root, 0.003)

    for i in range(12):
        yy = cy - hy + 0.10 + i * 0.046
        cube(f"UnoHdr_R_{i}", (cx + hx - 0.06, yy, top + 0.05), (0.08, 0.036, 0.10), mats["black"], root, 0.002)
        cube(f"UnoHdr_L_{i}", (cx - hx + 0.06, yy, top + 0.05), (0.08, 0.036, 0.10), mats["black"], root, 0.002)

    usb = (cx + 0.16, cy + hy + 0.16, top + 0.055)
    barrel = (cx - 0.22, cy + hy + 0.14, top + 0.055)
    return {
        "usb": usb,
        "barrel": barrel,
        "hdr_l": (cx - hx + 0.06, cy - 0.08, top + 0.08),
        "hdr_r": (cx + hx - 0.06, cy - 0.08, top + 0.08),
    }


def add_l298n(root, mats, cx, cy, deck_top, tag):
    """L298N dual H-bridge laid out like the module: the upright heatsink on the
    edge facing the Pi, OUT1/2 and OUT3/4 terminals on the front and rear
    edges, the power terminal and the ENA/IN1-IN4/ENB header on the outer
    edge. `m` mirrors the left board so both heatsinks face inward."""
    m = -1 if tag == "L" else 1
    pcb_h = 0.04
    pcb_z = deck_top + pcb_h * 0.5
    top = pcb_z + pcb_h * 0.5
    s = 0.50
    h = s * 0.5

    def x(offset):
        return cx + m * offset

    holes = ((-h+.08,-h+.08),(h-.08,-h+.08),(-h+.08,h-.08),(h-.08,h-.08))
    pcb_board(f"L298N_{tag}", (cx,cy,pcb_z),(s,s,pcb_h),holes,mats['pcb_red'],mats,root)

    cube(f"L298N_{tag}_sink", (x(-0.15), cy, top + 0.18), (0.08, 0.32, 0.36), mats["charcoal"], root, 0.008)
    for i in range(5):
        cube(f"L298N_{tag}_fin_{i}", (x(-0.16), cy - 0.14 + i * 0.07, top + 0.20),
             (0.10, 0.024, 0.40), mats["charcoal"], root, 0.004)
    cube(f"L298N_{tag}_ic", (x(-0.09), cy, top + 0.13), (0.04, 0.24, 0.24), mats["black"], root, 0.006)
    cylinder(f"L298N_{tag}_screw", (x(-0.065), cy, top + 0.17), 0.02, 0.028, mats["steel"], root,
             rotation=(0, radians(90), 0), vertices=10, bevel=0)
    for i, oy in enumerate((-0.08, 0.08)):
        cylinder(f"L298N_{tag}_cap_{i}", (x(0.05), cy + oy, top + 0.11), 0.05, 0.20, mats["steel"], root, vertices=16, bevel=0.008)
        cylinder(f"L298N_{tag}_cap_top_{i}", (x(0.05), cy + oy, top + 0.215), 0.043, 0.012, mats["steel_dark"], root, vertices=16, bevel=0)

    # Screw terminals: blocks 0.14 tall, wire entries on the outward face.
    entries = {}
    for terminal, (tx, ty), size, pins, face in (
            ("out_front", (-0.05, -0.22), (0.16, 0.10, 0.14), 2, (0, -1)),
            ("out_rear", (-0.05, 0.22), (0.16, 0.10, 0.14), 2, (0, 1)),
            ("power", (0.20, 0.17), (0.10, 0.15, 0.14), 2, (1, 0))):
        centre = (x(tx), cy + ty)
        cube(f"L298N_{tag}_term_{terminal}", (*centre, top + 0.07), size, mats["terminal_blue"], root, 0.01)
        along = (m, 0) if face[0] == 0 else (0, 1)
        points = []
        for k in range(pins):
            offset = (k - (pins - 1) / 2) * 0.075
            px, py = centre[0] + along[0] * offset, centre[1] + along[1] * offset
            screw_head(f"L298N_{tag}_{terminal}_terminal_screw_{k}", (px, py, top + .145), .023, mats['steel'], root)
            fx, fy = m * face[0], face[1]
            entry = (px + fx * (size[0] / 2 + 0.004), py + fy * (size[1] / 2 + 0.004), top + 0.05)
            cube(f"L298N_{tag}_{terminal}_entry_{k}", (entry[0] - fx * 0.003, entry[1] - fy * 0.003, entry[2]),
                 (0.004 if fx else 0.035, 0.004 if fy else 0.035, 0.035), mats["black"], root, 0)
            points.append((entry, (fx, fy, 0)))
        entries[terminal] = points

    pins = []
    for i in range(6):
        py = cy - 0.215 + i * 0.0526
        cube(f"L298N_{tag}_hdr_{i}", (x(0.205), py, top + 0.06), (0.045, 0.045, 0.12), mats["black"], root, 0.002)
        pins.append((x(0.205), py, top + 0.12))
    for i, (ox, oy) in enumerate(((0.13, -0.15), (0.13, -0.03), (-0.025, 0.0), (0.105, 0.20))):
        cube(f"L298N_{tag}_smd_{i}", (x(ox), cy + oy, top + 0.012), (0.06, 0.04, 0.02), mats["charcoal"], root, 0.002)

    return {**entries, "logic": pins}


def add_arm_servo(root, pivot, mats, x, y, side):
    """SG90-size micro servo hung upside down against the tower's side, its
    output spline on the arm's pivot axis. The white horn turns with the arm;
    the case and its printed bracket stay on the body. Returns the lead exit."""
    out = 1 if x > 0 else -1
    top = 1.16                       # hinge hub top
    horn_z, case_z0 = top + 0.016, top + 0.045
    case = (0.24, 0.48, 0.47)        # 12 x 23 x 22.5 mm
    cy = y + 0.12                    # spline sits 6 mm from the case's front end
    cube(f"{side}ServoHorn", (0, 0, horn_z - 1.02), (0.11, 0.30, 0.032), mats["servo_horn"], pivot, 0.01)
    cylinder(f"{side}ServoHornHub", (0, 0, horn_z - 1.02 + 0.012), 0.06, 0.05, mats["servo_horn"], pivot,
             vertices=24, bevel=0.006)
    for k in (-1, 1):
        cylinder(f"{side}ServoHornPin_{k}", (0, k * 0.11, horn_z - 1.02 - 0.03), 0.014, 0.05, mats["steel"],
                 pivot, vertices=10, bevel=0)
    cylinder(f"{side}ServoSpline", (x, y, case_z0 - 0.012), 0.04, 0.03, mats["servo_horn"], root, vertices=20, bevel=0)
    cylinder(f"{side}ServoBoss", (x, y, case_z0 + 0.012), 0.09, 0.03, mats["servo_case"], root, vertices=28, bevel=0.006)
    cube(f"{side}ServoCase", (x, cy, case_z0 + 0.03 + case[2] / 2), case, mats["servo_case"], root, 0.012)
    # Mounting ears 4.5 mm from the spline face, screwed to a printed shelf.
    ear_z = case_z0 + 0.03 + 0.10
    cube(f"{side}ServoEars", (x, cy, ear_z), (case[0], case[1] + 0.20, 0.05), mats["servo_case"], root, 0.008)
    for k in (-1, 1):
        ey = cy + k * (case[1] / 2 + 0.06)
        cube(f"{side}ServoShelf_{k}", (x, ey, ear_z - 0.06), (case[0] + 0.02, 0.14, 0.07),
             mats["print"], root, 0.01)
        if k > 0:  # the front shelf hangs from the ear screws; only the rear one needs a web
            cube(f"{side}ServoShelfWeb_{k}", (out * 0.72, ey, ear_z - 0.13), (0.03, 0.14, 0.12),
                 mats["print"], root, 0.006)
        screw_head(f"{side}ServoEarScrew_{k}", (x, ey, ear_z + 0.033), 0.028, mats["steel"], root)
    cube(f"{side}ServoLabel", (x + out * 0.1215, cy, case_z0 + 0.30), (0.004, 0.30, 0.16), mats["servo_label"], root, 0)
    lead = (x, cy + case[1] / 2 + 0.006, case_z0 + 0.03 + case[2] - 0.05)
    cube(f"{side}ServoLeadBoot", (lead[0], lead[1] - 0.004, lead[2]), (0.09, 0.03, 0.04), mats["servo_case"], root, 0.004)
    return lead


DUPONT = (0.0526, 0.0526, 0.29)  # 2.54 x 2.54 x 14 mm housing, scene units
JUMPER_RADIUS = 0.0145             # 1.4 mm jumper wire


def lay_wires(name, starts, ends, via, colours, mats, root, radius=JUMPER_RADIUS,
              lift_a=(0, 0, 0.14), lift_b=(0, 0, 0.14)):
    """Wires from `starts` to `ends` that close up into a flat row along `via`.

    Each end leaves along its lift vector (straight up out of a housing, or
    straight out of a screw terminal's entry). The row is laid in the
    horizontal plane; ends are paired by their order across the row so the
    wires never cross between the two connectors."""
    pitch = radius * 2.1
    count = len(colours)
    via = [Vector(v) for v in via]
    sides = []
    for index, point in enumerate(via):
        before, after = via[max(index - 1, 0)], via[min(index + 1, len(via) - 1)]
        side = (after - before).normalized().cross(Vector((0, 0, 1)))
        sides.append(side.normalized() if side.length > 1e-4 else Vector((1, 0, 0)))
    starts = sorted((Vector(v) for v in starts), key=lambda v: v.dot(sides[0]))
    ends = sorted((Vector(v) for v in ends), key=lambda v: v.dot(sides[-1]))
    wires = []
    for slot, (start, end, colour) in enumerate(zip(starts, ends, colours)):
        offset = (slot - (count - 1) / 2) * pitch
        points = [start, start + Vector(lift_a)]
        points += [point + side * offset for point, side in zip(via, sides)]
        points += [end + Vector(lift_b), end]
        wires.append(tube(f"{name}_{slot}", [tuple(p) for p in points], radius, mats[colour], root))
    return wires


def jumper_ribbon(name, starts, ends, via, colours, mats, root, lift_a=0.14, lift_b=0.14):
    """Dupont jumpers: a black housing stands on each header pin and the
    wires leave the housing tops."""
    tops = []
    for end_name, pins in (("a", starts), ("b", ends)):
        row = []
        for i, pin in enumerate(pins):
            pin = Vector(pin)
            cube(f"{name}_{end_name}_housing_{i}", (pin.x, pin.y, pin.z + DUPONT[2] / 2),
                 DUPONT, mats["black"], root, 0.004)
            row.append(pin + Vector((0, 0, DUPONT[2])))
        tops.append(row)
    return lay_wires(name, tops[0], tops[1], via, colours, mats, root,
                     lift_a=(0, 0, lift_a), lift_b=(0, 0, lift_b))


def terminal_wires(name, start_points, entries, via, colours, mats, root, radius, lift_a=(0, 0, 0.05)):
    """Leads ending in a screw terminal: each wire runs straight into its
    entry along the terminal's face normal."""
    normal = Vector(entries[0][1])
    ends = [Vector(point) - normal * 0.012 for point, _ in entries]
    return lay_wires(name, start_points, ends, via, colours, mats, root, radius,
                     lift_a=lift_a, lift_b=tuple(normal * 0.085))


def build_robot(mats):
    root = empty("RobotRoot")

    rounded_box("CreamChassis",(0,0,.62),(2.32,4.40,.16),.34,mats['cream'],root,.012)

    wheels = []
    for side, x in (("L", -1.69), ("R", 1.69)):
        for slot, y in enumerate((1.86, -1.86)):
            wheels.append(add_wheel(root, x, y, f"{side}{slot}", mats))

    rounded_box("SensorTowerBase",(0,-1.45,1.05),(1.42,1.25,.62),.13,mats['black'],root,.018)
    # Tower top is z=1.36. Seat the webcam fully on that lid, not hanging off -Y.
    scan = empty("CameraScan", root, (0.0, -1.38, 1.54))
    add_webcam(scan, mats)

    bank = add_power_bank(root, mats, 0.0, 0.31, 0.70)
    pi_ports = add_raspberry_pi(root, mats, 0.0, 0.07, bank["top"])

    # Uno sits on the bank tongue, past the Pi USB stacks. Drivers stay on the wide pad.
    uno = add_arduino_uno(root, mats, 0.0, 1.74, bank["top"])
    drive_l = add_l298n(root, mats, -0.82, 1.06, bank["top"], "L")
    drive_r = add_l298n(root, mats, 0.82, 1.06, bank["top"], "R")

    # Two long collection arms, hinged at the forward stack. Tips only reach inward.
    arms, servo_leads = [], []
    for side, x, open_angle in (("Left", -0.83, -28), ("Right", 0.83, 28)):
        pivot = empty(f"{side}ArmPivot", root, (x, -1.54, 1.02))
        cylinder(f"{side}ArmHinge", (0, 0, 0), 0.23, 0.28, mats["arm_black"], pivot, vertices=32)
        cube(f"{side}ArmBeam", (0, -1.30, 0), (0.20, 2.65, 0.16), mats["arm_black"], pivot, 0.012)
        inward = 1 if side == "Left" else -1
        cube(f"{side}ArmTip", (inward * 0.28, -2.62, 0), (0.40, 0.18, 0.15), mats["arm_black"], pivot, 0.012)
        cylinder(f"{side}TipBolt", (inward * 0.12, -2.62, 0.11), 0.05, 0.032, mats["steel"], pivot, vertices=16, bevel=0.004)
        pivot["open_angle"] = radians(open_angle)
        arms.append(pivot)
        servo_leads.append(add_arm_servo(root, pivot, mats, x, -1.54, side))

    empty("BottleGrab", root, (0, -4.16, 0.02))

    usb_l = pi_ports["usb_left"]
    usb_r = pi_ports["usb_right"]
    # USB-A plug shells are 12 x 4.5 mm; the strain-relief bodies 16 x 8 mm.
    cube("USBPlug_L", (usb_l[0], usb_l[1] + 0.04, usb_l[2]), (0.245, 0.10, 0.092), mats["steel"], root, 0.006)
    cube("USBPlug_R", (usb_r[0], usb_r[1] + 0.04, usb_r[2]), (0.245, 0.10, 0.092), mats["steel"], root, 0.006)
    cube("USBPlug_cam", (0.0, 0.30, 0.0), (0.12, 0.07, 0.06), mats["steel"], scan, 0.006)
    cube("UnoPlug", (uno["usb"][0], uno["usb"][1] + 0.02, uno["usb"][2]), (0.14, 0.08, 0.08), mats["steel"], root, 0.006)
    # Short molded connector shells and strain relief; each cable leaves its
    # shell instead of ending at an exposed silver block or floating dot.
    for name, port, cable_mat in (('USBPlug_L',usb_l,'wire_black'),
                                  ('USBPlug_R',usb_r,'wire_white'),
                                  ('UnoPlug',uno['usb'],'wire_white')):
        cube(f'{name}_shell',(port[0],port[1]+.13,port[2]),
             (.30 if name.startswith('USB') else .15,.18,.15 if name.startswith('USB') else .105),
             mats[cable_mat],root,.018)
        for i in range(3):
            cube(f'{name}_strain_rib_{i}',(port[0],port[1]+.204+i*.018,port[2]),
                 (.095-i*.015,.012,.077-i*.01),mats[cable_mat],root,.004)
    cube('USBPlug_cam_shell',(0,.385,0),(.13,.13,.075),mats['wire_black'],scan,.014)
    for name, port in (('PowerBank_pi_plug', bank['usb_a0']), ('PowerBank_driver_plug', bank['usb_a1']),
                       ('Pi_power_plug', pi_ports['usbc'])):
        cube(name,(port[0]+.08,port[1],port[2]),(.16,.115,.075),mats['wire_black'],root,.014)

    # Dupont jumpers: 2.54 mm black housings, 1.4 mm PVC wire. UART from the
    # Pi header to the Uno, then a six-wire ribbon from the Uno to each L298N
    # input header (ENA, IN1-IN4, ENB) on the driver's outer edge.
    uart_ends = [(uno["hdr_l"][0], uno["hdr_l"][1] - 0.18 + i * 0.046, uno["hdr_l"][2] + 0.02) for i in range(3)]
    jumper_ribbon("UART", pi_ports["gpio_pins"], uart_ends,
                  [(-0.46, -0.30, 1.56), (-0.45, 0.30, 1.49), (-0.44, 1.10, 1.66)],
                  ("wire_black", "wire_yellow", "wire_green"), mats, root, lift_a=0.05, lift_b=0.10)
    ribbon = ("wire_brown", "wire_red", "wire_orange", "wire_yellow", "wire_green", "wire_blue")
    for tag, drive, header, sign in (("L", drive_l, uno["hdr_l"], -1), ("R", drive_r, uno["hdr_r"], 1)):
        first = 0.096 if tag == "L" else 0.05  # left: pins 6-11, freeing 3-5 for the servo
        starts = [(header[0], header[1] + first + i * 0.046, header[2] + 0.02) for i in range(6)]
        jumper_ribbon(f"L298N_{tag}_control", starts, drive["logic"],
                      [(sign * 0.66, 1.84, 1.78), (sign * 1.02, 1.62, 1.82),
                       (sign * 1.17, 1.28, 1.82), (sign * 1.13, 0.98, 1.82)],
                      ribbon, mats, root, lift_a=0.12, lift_b=0.10)

    # Camera USB: a short loop up out of the plug, back over the USB stack,
    # then resting just above the board's components to the scanning head.
    webcam_cable = tube(
        "USB_webcam",
        [
            (usb_l[0], usb_l[1] + 0.242, usb_l[2]),
            (usb_l[0], usb_l[1] + 0.34, usb_l[2] + 0.08),
            (usb_l[0] + 0.04, usb_l[1] + 0.22, usb_l[2] + 0.26),
            (0.08, 0.92, 1.70),
            (0.14, 0.60, 1.52),
            (0.15, 0.30, 1.42),
            (0.15, -0.20, 1.39),
            (0.12, -0.70, 1.45),
            (0.00, -0.935, 1.54),
        ],
        0.021,
        mats["wire_black"],
        root,
    )
    # Bind only the final cable handle/endpoint to the existing scanning head.
    # This adds no animation keys and keeps the USB termination seated during
    # the original head movement.
    bpy.context.view_layer.update()
    hook = webcam_cable.modifiers.new('Camera cable endpoint follows scan', 'HOOK')
    hook.object = scan
    hook.matrix_inverse = scan.matrix_world.inverted() @ webcam_cable.matrix_world
    last = (len(webcam_cable.data.splines[0].bezier_points)-1)*3
    hook.vertex_indices_set((last,last+1,last+2))
    tube(
        "USB_uno",
        [
            (usb_r[0], usb_r[1] + 0.242, usb_r[2]),
            (usb_r[0] - 0.03, usb_r[1] + 0.40, usb_r[2] + 0.17),
            (0.22, 1.95, 1.62),
            (0.24, 2.39, 1.51),
            (uno["usb"][0]+.04,uno["usb"][1]+.35,uno["usb"][2]+.10),
            (uno["usb"][0],uno["usb"][1]+.242,uno["usb"][2]),
        ],
        0.020,
        mats["wire_white"],
        root,
    )
    # Pi power: from the bank's first USB port over the bank's top edge to the
    # USB-C at the board's front corner.
    pi_plug, usbc = bank['usb_a0'], pi_ports['usbc']
    tube(
        "USB_pi_power",
        [
            (pi_plug[0] + .16, pi_plug[1], pi_plug[2]),
            (pi_plug[0] + .22, pi_plug[1] - .08, pi_plug[2] + .08),
            (1.10, 0.05, 1.12),
            (0.97, -0.30, 1.16),
            (usbc[0] + .26, usbc[1], usbc[2] - .01),
            (usbc[0] + .16, usbc[1], usbc[2]),
        ],
        0.018,
        mats["wire_black"],
        root,
    )

    # Driver supply: a red/black pair from a USB lead in the bank's second
    # port to the right board's power terminal, then a second pair from that
    # terminal under the Pi (between its standoffs and the Ethernet jack) to
    # the left board.
    lead = bank['usb_a1']
    terminal_wires("Supply_R", [(lead[0] + .16, lead[1] - .017, lead[2]), (lead[0] + .16, lead[1] + .017, lead[2])],
                   drive_r["power"],
                   # One flat U-turn in plan view: out of the plug, round the
                   # bank's corner and back into the terminal, never twisting.
                   [(1.32, 0.80, 0.96), (1.38, 0.92, 1.04), (1.37, 1.07, 1.13), (1.30, 1.18, 1.19),
                    (1.22, 1.225, 1.21)],
                   ("wire_black", "wire_red"), mats, root, 0.016, lift_a=(0.05, 0, 0))
    # Second wires share the right board's screws, entering above the first.
    daisy = [(point[0] - 0.012, point[1], point[2] + 0.034) for point, _ in drive_r["power"]]
    terminal_wires("Supply_L", daisy, drive_l["power"],
                   [(1.19, 1.23, 1.29), (1.26, 1.14, 1.31), (1.22, 1.00, 1.28), (1.11, 0.84, 1.20),
                    (1.03, 0.74, 1.15), (0.80, 0.69, 1.142),
                    (0.50, 0.565, 1.137), (-0.50, 0.565, 1.137), (-0.80, 0.69, 1.142), (-1.03, 0.74, 1.15),
                    (-1.11, 0.84, 1.20), (-1.22, 1.00, 1.28), (-1.24, 1.15, 1.30), (-1.16, 1.225, 1.23)],
                   ("wire_black", "wire_red"), mats, root, 0.016, lift_a=(0.05, 0, 0.04))

    # Servo leads: brown/red/orange flat 26 AWG, back over the tower corner,
    # along the bank beside the Pi, over the driver heatsink to a 3-pin
    # housing on the Uno header (left: pins 3-5, right: pins 2-4).
    for lead, header, first in zip(servo_leads, (uno["hdr_l"], uno["hdr_r"]), (3, 2)):
        sx = 1 if header[0] > 0 else -1
        pins = [(header[0], header[1] - 0.18 + (first + i) * 0.046, header[2] + 0.02) for i in range(3)]
        cube(f"Servo_{sx}_housing", (header[0], pins[1][1], header[2] + 0.02 + DUPONT[2] / 2),
             (DUPONT[0], 0.046 * 3, DUPONT[2]), mats["black"], root, 0.004)
        tops = [(px, py, pz + DUPONT[2]) for px, py, pz in pins]
        # Leads leave the boot's rear face, arch over the Pi's USB-C plug, then
        # lie flat on the bank lid; close points keep the bezier from sagging.
        lay_wires(f"ServoLead_{sx}", [(lead[0] + d, lead[1] + 0.012, lead[2]) for d in (-0.025, 0, 0.025)], tops,
                  [(sx * 0.83, -1.02, 1.62), (sx * 0.76, -0.86, 1.48), (sx * 0.72, -0.70, 1.35),
                   (sx * 0.70, -0.57, 1.315), (sx * 0.70, -0.45, 1.26), (sx * 0.70, -0.33, 1.175),
                   (sx * 0.70, -0.20, 1.146), (sx * 0.70, -0.05, 1.146),
                   (sx * 0.70, 0.20, 1.146), (sx * 0.70, 0.38, 1.15), (sx * 0.69, 0.50, 1.20),
                   (sx * 0.68, 0.62, 1.34),
                   (sx * 0.60, 0.95, 1.70), (sx * 0.68, 1.50, 1.86)],
                  ("wire_brown", "wire_red", "wire_orange"), mats, root, 0.012,
                  lift_a=(0, 0.06, 0), lift_b=(0, 0, 0.13))

    # TT motor leads: red/black pairs soldered to the motor tabs. Front pairs
    # lie on the deck beside the bank, climb its side between the USB plugs
    # and enter the front output terminals; rear pairs drop straight to the
    # rear output terminals.
    for side, my in ((-1, -1.86), (1, -1.86), (-1, 1.86), (1, 1.86)):
        drive = drive_l if side < 0 else drive_r
        tabs = [(side * (1.33 + d), my, 1.452) for d in (-0.047, 0.047)]
        if my < 0:
            terminal_wires(f"MotorLeads_{side}_front", tabs, drive["out_front"],
                           [(side * 1.31, -1.68, 1.49), (side * 1.22, -1.58, 1.36), (side * 1.15, -1.50, 1.12),
                            (side * 1.11, -1.42, 0.90), (side * 1.093, -1.32, 0.77), (side * 1.087, -1.18, 0.737),
                            (side * 1.085, -0.90, 0.735), (side * 1.085, -0.50, 0.735),
                            (side * 1.085, -0.10, 0.735), (side * 1.085, 0.30, 0.735),
                            (side * 1.088, 0.56, 0.80), (side * 1.088, 0.62, 0.98), (side * 1.06, 0.62, 1.16),
                            (side * 0.92, 0.64, 1.21)],
                           ("wire_black", "wire_red"), mats, root, 0.012)
        else:
            terminal_wires(f"MotorLeads_{side}_rear", tabs, drive["out_rear"],
                           [(side * 1.30, 1.72, 1.47), (side * 1.14, 1.56, 1.30), (side * 0.93, 1.47, 1.215)],
                           ("wire_black", "wire_red"), mats, root, 0.012)

    return root, wheels, scan, arms


def revolve(name, profile, mat, parent, segments=64, radius_at=None, cap_bottom=None, cap_top=None):
    """Lathe a (radius, z) profile about z. `radius_at(r, z, angle)` may
    reshape the rings (ribs, petaloid feet); caps close the ends at a point."""
    vertices, faces = [], []
    for r, z in profile:
        for k in range(segments):
            angle = 2 * pi * k / segments
            rr = radius_at(r, z, angle) if radius_at else r
            vertices.append((cos(angle) * rr, sin(angle) * rr, z))
    rings = len(profile)
    for i in range(rings - 1):
        for k in range(segments):
            j = (k + 1) % segments
            faces.append((i * segments + k, i * segments + j, (i + 1) * segments + j, (i + 1) * segments + k))
    for z, ring, flip in ((cap_bottom, 0, True), (cap_top, rings - 1, False)):
        if z is None:
            continue
        centre = len(vertices)
        vertices.append((0, 0, z))
        for k in range(segments):
            j = (k + 1) % segments
            face = (ring * segments + k, ring * segments + j, centre)
            faces.append(tuple(reversed(face)) if flip else face)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    recalculate_normals(mesh)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    parent_local(obj, parent)
    obj.data.materials.append(mat)
    return obj


def build_bottle(mats):
    """Small clear PET bottle: petaloid base, two hoop ribs, a label panel,
    shoulder, neck support ring, and a knurled cap with its tamper band.
    The wall is a 0.4 mm solidified shell so it reads as thin plastic."""
    bottle = empty("BottleRoot")

    def petals(r, z, angle):
        if z < 0.11:
            # Five feet: valleys pull in toward the base.
            depth = 0.16 * (1 - z / 0.11) ** 1.4
            return r * (1 - depth * (0.5 - 0.5 * cos(5 * angle)))
        return r

    profile = [(0.20, 0.0), (0.27, 0.006), (0.315, 0.03), (0.335, 0.07), (0.34, 0.11), (0.34, 0.20),
               (0.326, 0.23), (0.34, 0.26), (0.34, 0.33), (0.326, 0.36), (0.34, 0.39),
               (0.34, 1.02), (0.337, 1.10), (0.326, 1.12), (0.334, 1.15), (0.315, 1.24),
               (0.27, 1.34), (0.21, 1.42), (0.165, 1.48), (0.152, 1.53), (0.152, 1.565),
               (0.19, 1.57), (0.19, 1.585), (0.152, 1.59), (0.148, 1.625)]
    shell = revolve("BottleBody", profile, mats["bottle"], bottle, 72, petals, cap_bottom=0.055)
    solid = shell.modifiers.new("PET wall", "SOLIDIFY")
    solid.thickness = 0.008
    solid.offset = -1
    solid.use_even_offset = True

    # Cap: 48 knurls around the skirt, a domed top and the tamper band below.
    knurl = lambda r, z, angle: r * (1 + 0.035 * (cos(48 * angle) > 0))
    revolve("BottleCap", [(0.172, 1.605), (0.172, 1.775)], mats["bottle_cap"], bottle, 96, knurl)
    revolve("BottleCapTop", [(0.172, 1.775), (0.165, 1.785), (0.12, 1.79)], mats["bottle_cap"], bottle, 48,
            cap_top=1.791)
    revolve("BottleTamperBand", [(0.166, 1.585), (0.17, 1.59), (0.17, 1.60), (0.166, 1.605)],
            mats["bottle_cap"], bottle, 48)

    # Wrap-around film label on the panel, with an overlapping seam.
    band = revolve("BottleLabel", [(0.3435, 0.52), (0.3435, 0.98)], mats["bottle_label"], bottle, 72)
    band.modifiers.new("Label film", "SOLIDIFY").thickness = 0.002
    revolve("BottleLabelStripe", [(0.345, 0.62), (0.345, 0.70)], mats["bottle_stripe"], bottle, 72)
    seam = cube("BottleLabelSeam", (0.3445, 0, 0.75), (0.004, 0.05, 0.46), mats["bottle_label"], bottle, 0)
    seam.rotation_euler.z = radians(-30)
    seam.location = (cos(radians(-30)) * 0.3445, sin(radians(-30)) * 0.3445, 0.75)

    bottle.location = (0, -4.42, 0.02)
    return bottle


def pet_material():
    """Clear PET: full transmission, faint blue-green body tint."""
    mat = material("Clear PET bottle", (0.92, 0.96, 0.97), 0.035)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Transmission Weight"].default_value = 1.0
    bsdf.inputs["IOR"].default_value = 1.57
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    return mat


def create_materials():
    return {
        "cream": material("Warm cream plywood", (0.68, 0.60, 0.45), 0.58),
        "cream_top": material("Cream top veneer", (0.82, 0.75, 0.61), 0.50),
        "ply_edge": material("Plywood laminated edge", (0.42, 0.29, 0.17), 0.68),
        "black": material("Satin black housings", (0.025, 0.028, 0.035), 0.38),
        "charcoal": material("Charcoal polymer", (0.065, 0.072, 0.082), 0.50),
        "powerbank": material("Power bank shell", (0.04, 0.045, 0.05), 0.42),
        "powerbank_lid": material("Power bank top", (0.07, 0.075, 0.082), 0.48),
        "print": material("Printed PLA", (0.10, 0.11, 0.12), 0.78),
        "arm_black": material("Collection arm black", (0.018, 0.021, 0.027), 0.32, 0.18),
        "rubber": material("Wheel rubber", (0.022, 0.024, 0.027), 0.82),
        "tread": material("Raised tread", (0.052, 0.055, 0.060), 0.88),
        "yellow": material("Utility yellow", (0.88, 0.55, 0.035), 0.44),
        "yellow_dark": material("Hub inset yellow", (0.48, 0.27, 0.015), 0.58),
        "steel": material("Brushed steel", (0.55, 0.60, 0.64), 0.28, 0.75),
        "steel_dark": material("Dark anodized metal", (0.16, 0.18, 0.21), 0.32, 0.62),
        "pcb": material("Main circuit board", (0.045, 0.15, 0.10), 0.48),
        "pcb_blue": material("Arduino Uno blue", (0.04, 0.16, 0.42), 0.42),
        "pcb_red": material("L298N red", (0.52, 0.04, 0.035), 0.46),
        "terminal_blue": material("Screw terminal blue", (0.08, 0.22, 0.62), 0.48),
        "lens": material("Camera glass", (0.015, 0.035, 0.055), 0.12, 0.24),
        "red_emit": material("Status LED", (0.40, 0.012, 0.008), 0.28, emission=((1.0, 0.015, 0.005), 4.0)),
        "wire_white": material("White cable", (0.72, 0.73, 0.72), 0.54),
        "wire_red": material("Red cable", (0.52, 0.025, 0.018), 0.52),
        "wire_orange": material("Orange cable", (0.78, 0.25, 0.025), 0.55),
        "wire_black": material("Black cable", (0.018, 0.020, 0.024), 0.62),
        "wire_brown": material("Brown jumper", (0.20, 0.075, 0.03), 0.52),
        "wire_yellow": material("Yellow jumper", (0.80, 0.58, 0.04), 0.50),
        "wire_green": material("Green jumper", (0.05, 0.32, 0.09), 0.52),
        "wire_blue": material("Blue jumper", (0.03, 0.12, 0.48), 0.50),
        "servo_case": material("Servo case", (0.03, 0.032, 0.036), 0.42),
        "servo_horn": material("Servo horn nylon", (0.85, 0.85, 0.82), 0.45),
        "servo_label": material("Servo label", (0.16, 0.17, 0.18), 0.55),
        "brass": material("Brass standoffs", (0.78, 0.57, 0.26), 0.30, 1.0),
        "bottle": pet_material(),
        "bottle_cap": material("Bottle cap", (0.035, 0.16, 0.42), 0.42),
        "bottle_label": material("Bottle label film", (0.86, 0.87, 0.85), 0.38),
        "bottle_stripe": material("Bottle label stripe", (0.05, 0.28, 0.55), 0.38),
    }


def animate(root, wheels, scan, arms, bottle):
    # Robot rolls in from the background, slows to scan, then completes collection.
    for frame, y, zrot in (
        (1, 4.75, radians(-4)),
        (48, 1.36, radians(1.5)),
        (74, 0.40, radians(0)),
        (92, 0.12, radians(0)),
        (120, -0.34, radians(-2.0)),
    ):
        root.location = (0, y, 0)
        root.rotation_euler = (0, 0, zrot)
        root.keyframe_insert("location", frame=frame)
        root.keyframe_insert("rotation_euler", frame=frame)

    wheel_radius = 0.55
    start_y = 4.75
    for wheel in wheels:
        for frame, y in ((1, start_y), (48, 1.36), (74, 0.40), (92, 0.12), (120, -0.34)):
            wheel.rotation_euler.x = -(start_y - y) / wheel_radius
            wheel.keyframe_insert("rotation_euler", frame=frame, index=0)

    scan.rotation_euler = (0.0, 0.0, 0.0)

    left, right = arms
    for arm, sign in ((left, -1), (right, 1)):
        for frame, degrees in ((1, 10), (53, 10), (70, 31), (82, 31), (96, 5), (120, 4)):
            arm.rotation_euler.z = radians(sign * degrees)
            arm.keyframe_insert("rotation_euler", frame=frame, index=2)

    # Bottle stays put until the arm tips meet it, then travels with the robot.
    for frame, y, z in ((1, -4.42, 0.02), (94, -4.42, 0.02), (104, -4.52, 0.16), (120, -4.86, 0.24)):
        bottle.location = (0, y, z)
        bottle.keyframe_insert("location", frame=frame)

    # Blender's default Bezier interpolation is shared by root translation and
    # matching wheel keys, so wheel angle stays proportional to distance.


def track_to(obj, target):
    constraint = obj.constraints.new("TRACK_TO")
    constraint.target = target
    constraint.track_axis = "TRACK_NEGATIVE_Z"
    constraint.up_axis = "UP_Y"


def add_area(name, location, energy, size, color, target):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    track_to(obj, target)
    return obj


def setup_camera_and_lights():
    target = empty("CameraTarget")
    cam_data = bpy.data.cameras.new("StoryCamera")
    cam_data.lens = 52
    cam_data.sensor_width = 36
    cam_data.clip_start = 0.05
    cam_data.clip_end = 100
    cam = bpy.data.objects.new("StoryCamera", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    track_to(cam, target)

    for frame, location, look in (
        (1, (8.9, -13.8, 7.8), (0, 0.65, 1.05)),
        (70, (8.55, -13.2, 7.35), (0, -0.10, 1.08)),
        (120, (8.0, -12.2, 6.85), (0, -0.72, 1.18)),
    ):
        cam.location = location
        cam.keyframe_insert("location", frame=frame)
        target.location = look
        target.keyframe_insert("location", frame=frame)

    add_area("CoolKey", (6.2, -5.4, 10.5), 1050, 6.0, (0.82, 0.89, 1.0), target)
    add_area("SoftFill", (-6.5, -1.0, 6.0), 720, 7.5, (0.72, 0.80, 0.92), target)
    add_area("TopStrip", (0, 4.5, 11.8), 1100, 5.5, (0.90, 0.94, 1.0), target)
    add_area("BlueRim", (-4.5, 6.0, 5.8), 900, 5.0, (0.38, 0.55, 0.78), target)

    world = bpy.context.scene.world or bpy.data.worlds.new("NeutralStudioWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.055, 0.065, 0.085, 1)
    bg.inputs["Strength"].default_value = 0.38
    return cam, target


def configure_scene(preview=False):
    scene = bpy.context.scene
    engine_items = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys()
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engine_items else "BLENDER_EEVEE"
    scene.frame_start = FRAME_START
    scene.frame_end = FRAME_END
    scene.render.fps = FPS
    scene.render.resolution_x = RES_X
    scene.render.resolution_y = RES_Y
    scene.render.resolution_percentage = 50 if preview else 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = True
    scene.render.use_file_extension = True
    scene.render.use_overwrite = True

    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 8 if preview else SAMPLES
        if hasattr(scene.eevee, "use_raytracing"):
            scene.eevee.use_raytracing = False
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.15


def build_scene(preview=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = create_materials()
    root, wheels, scan, arms = build_robot(mats)
    bottle = build_bottle(mats)
    animate(root, wheels, scan, arms, bottle)
    setup_camera_and_lights()
    configure_scene(preview)
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    return bpy.context.scene


def run(command):
    print("+", " ".join(map(str, command)), flush=True)
    subprocess.run([str(part) for part in command], check=True)


def composite_still(source, destination, bg_hex, width, height, jpeg=False):
    codec_args = ["-q:v", "2"] if jpeg else ["-c:v", "png"]
    run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c=0x{bg_hex}:s={width}x{height}",
            "-i",
            source,
            "-filter_complex",
            "[0:v][1:v]overlay=format=auto,format=rgb24",
            "-frames:v",
            "1",
            *codec_args,
            destination,
        ]
    )


def render_previews(scene):
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    for frame in (1, 60, 86, 120):
        scene.frame_set(frame)
        rgba = PREVIEWS / f"robot-{frame:03d}-rgba.png"
        scene.render.filepath = str(rgba)
        bpy.ops.render.render(write_still=True)
        for label, color in (("light", LIGHT_BG), ("dark", DARK_BG)):
            composite_still(
                rgba,
                PREVIEWS / f"robot-{frame:03d}-{label}.png",
                color,
                RES_X // 2,
                RES_Y // 2,
            )
    print(f"Representative previews written to {PREVIEWS}", flush=True)


def render_animation(scene):
    FRAMES.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(FRAMES / "robot_")
    scene.frame_set(FRAME_START)
    bpy.ops.render.render(animation=True)

    duration = FRAME_END / FPS
    for label, color in (("light", LIGHT_BG), ("dark", DARK_BG)):
        output = OUTPUT / f"robot-{label}.mp4"
        run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                f"color=c=0x{color}:s={RES_X}x{RES_Y}:r={FPS}:d={duration}",
                "-framerate",
                str(FPS),
                "-start_number",
                str(FRAME_START),
                "-i",
                FRAMES / "robot_%04d.png",
                "-filter_complex",
                "[0:v][1:v]overlay=shortest=1:format=auto,format=yuv420p",
                "-c:v",
                "libx264",
                "-preset",
                "slow",
                "-crf",
                "19",
                "-g",
                "1",
                "-x264-params",
                "keyint=1:min-keyint=1:scenecut=0",
                "-movflags",
                "+faststart",
                "-an",
                output,
            ]
        )
        composite_still(
            FRAMES / f"robot_{FRAME_END:04d}.png",
            OUTPUT / f"robot-{label}-poster.jpg",
            color,
            RES_X,
            RES_Y,
            jpeg=True,
        )
    print(f"Final story assets written to {OUTPUT}", flush=True)


def main():
    scene = build_scene(PREVIEW)
    if PREVIEW:
        render_previews(scene)
    else:
        render_animation(scene)


if __name__ == "__main__":
    main()
