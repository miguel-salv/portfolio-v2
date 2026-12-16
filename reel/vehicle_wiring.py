"""Photo-referenced harnesses, battery and connectors for the Drive-by-Wire car.

References: the owner's photos of the assembled car (bench and floor), the
Lab 4 KiCad board (connector positions) and the Lab 4 accessory BOM.

- J700 BATTERY, blue four-position terminal: red/black 16 AWG (Alpha Wire
  1858/19) on pins 1 and 2 to a mated FIT0587 XT60 pair hanging at the side,
  then to a Jex BHAA10F ten-AA holder (150 x 57 x 15 mm) on the middle layer.
  The holder sits across the car because lengthwise it hits the encoder boards.
- J105 LED strip 1: red/white/green lead with white heat-shrink down the right
  side to an Adafruit 2538 NeoPixel segment under the lower plate (unlit; the
  film has no floor to receive its light). One segment is shown; the second
  (J106) is not visible in the photos.
- J302 Line out: purple/gray twisted pair under the upper plate to the speaker
  box in the rear pod.
- J652 SERVO: black/red/white lead down the left side to the steering servo.
- J650/J651 MOTOR A/B: black six-wire JST PH harnesses over the board's side
  edges and down through the upper plate's rear slot to the encoder boards.

Coordinates are metres in the chassis frame, shared by the archived chassis
data and the assembled GLB once its display root is cleared. KiCad positions
map with chassis = (0.109232 - x/1000, y/1000 - 0.101959). Routes, the holder's
placement and the strip length are estimates from the photos.
"""
import math

import bmesh
import bpy
from mathutils import Vector

BOARD_TOP = .0926
DUPONT_TOP = .1091      # female housing seated over 2.54 mm headers
LOWER_PLATE_TOP = .0291
LOWER_PLATE_BOTTOM = .0271
UPPER_PLATE_X = (-.0578, .0627)


def _mat(name, rgb, roughness=.42, metallic=0, specular=.45, sss=0, coat=0):
    full = f'Wiring — {name}'
    mat = bpy.data.materials.get(full)
    if mat is None:
        mat = bpy.data.materials.new(full)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (*rgb, 1)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Specular IOR Level'].default_value = specular
        bsdf.inputs['Subsurface Weight'].default_value = sss
        bsdf.inputs['Subsurface Scale'].default_value = .001
        bsdf.inputs['Coat Weight'].default_value = coat
    return mat


PVC = {
    'red': (.40, .020, .015), 'black': (.014, .014, .015), 'white': (.72, .72, .70),
    'purple': (.16, .040, .30), 'gray': (.28, .28, .29), 'green': (.020, .26, .17),
}


def _link(obj, collection):
    collection.objects.link(obj)
    return obj


def _curve(name, points, radius, material, collection):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points) - 1)
    for bezier, point in zip(spline.bezier_points, points):
        bezier.co = point
        bezier.handle_left_type = bezier.handle_right_type = 'AUTO'
    curve.materials.append(material)
    return _link(bpy.data.objects.new(name, curve), collection)


def _bundle(name, path, colours, radius, collection, spread=(0, 1, 0), twist=0.0):
    """Lay wires side by side along a centreline; twist turns pairs (turns per metre).

    `spread` is the direction the flat row lies in, one vector or one per point;
    it is made perpendicular to the path at each point.
    """
    path = [Vector(p) for p in path]
    spreads = [Vector(v) for v in spread] if isinstance(spread[0], (tuple, list, Vector)) \
        else [Vector(spread)] * len(path)
    pitch = radius * 2.05
    wires = [[] for _ in colours]
    length = 0.0
    for index, point in enumerate(path):
        before = path[max(index - 1, 0)]
        after = path[min(index + 1, len(path) - 1)]
        tangent = (after - before).normalized()
        side = spreads[index] - tangent * spreads[index].dot(tangent)
        if side.length < 1e-4:
            side = tangent.cross(Vector((0, 0, 1)))
        side.normalize()
        up = side.cross(tangent).normalized()
        if index:
            length += (point - path[index - 1]).length
        angle = 2 * math.pi * twist * length
        for slot in range(len(colours)):
            offset = (slot - (len(colours) - 1) / 2) * pitch
            direction = side * math.cos(angle) + up * math.sin(angle)
            wires[slot].append(point + direction * offset)
    return [_curve(f'{name} {colour}', points, radius, _mat(f'{colour} PVC', PVC[colour]), collection)
            for colour, points in zip(colours, wires)]


def _box(name, centre, size, material, collection, bevel=.0003):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for vertex in bm.verts:
        vertex.co = Vector((vertex.co.x * size[0], vertex.co.y * size[1], vertex.co.z * size[2]))
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = _link(bpy.data.objects.new(name, mesh), collection)
    obj.location = centre
    if bevel:
        modifier = obj.modifiers.new('Edge round', 'BEVEL')
        modifier.width, modifier.segments = bevel, 2
    return obj


def _cylinder(name, centre, radius, depth, axis, material, collection, vertices=32):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=vertices, radius1=radius, radius2=radius, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = abs(polygon.normal.z) < .5
    mesh.materials.append(material)
    obj = _link(bpy.data.objects.new(name, mesh), collection)
    obj.location = centre
    obj.rotation_euler = {'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0), 'z': (0, 0, 0)}[axis]
    return obj


def _dupont(name, centre, pins, along, collection):
    """Black female housing over a 1xN 2.54 mm header; returns wire exit points."""
    length = pins * .00254
    size = (length, .0025, .014) if along == 'x' else (.0025, length, .014)
    _box(f'{name} housing', (centre[0], centre[1], DUPONT_TOP - .007), size,
         _mat('black nylon housing', (.016, .016, .017), .5), collection)
    exits = []
    for pin in range(pins):
        offset = (pin - (pins - 1) / 2) * .00254
        x, y = (centre[0] + offset, centre[1]) if along == 'x' else (centre[0], centre[1] + offset)
        exits.append(Vector((x, y, DUPONT_TOP)))
    return exits


def battery_holder(collection, centre=(0.0, 0.0)):
    """Jex BHAA10F: ten AA cells side by side, axes across the holder."""
    cx, cy = centre
    z0 = LOWER_PLATE_TOP + .0002
    abs_black = _mat('black ABS holder', (.018, .018, .019), .55)
    _box('Battery holder base', (cx, cy, z0 + .00075), (.150, .057, .0015), abs_black, collection)
    for sign in (-1, 1):
        _box('Battery holder end', (cx + sign * .0744, cy, z0 + .0075), (.0012, .057, .015), abs_black, collection)
        _box('Battery holder side', (cx, cy + sign * .0279, z0 + .0045), (.150, .0012, .009), abs_black, collection)
    wrapper = _mat('AA NiMH wrapper', (.80, .80, .78), .32, coat=.25)
    band = _mat('AA wrapper band', (.20, .30, .48), .35, coat=.25)
    nickel = _mat('nickel contacts', (.70, .70, .68), .28, metallic=1)
    for cell in range(10):
        x = cx - .0666 + cell * .0148
        z = z0 + .0015 + .00725
        _cylinder(f'AA cell {cell + 1}', (x, cy, z), .00725, .0480, 'y', wrapper, collection)
        _cylinder(f'AA cell {cell + 1} band', (x, cy + .0175, z), .00728, .006, 'y', band, collection)
        # Series pack: the positive nub alternates ends.
        sign = 1 if cell % 2 else -1
        _cylinder(f'AA cell {cell + 1} terminal', (x, cy + sign * .0245, z), .0026, .0012, 'y', nickel, collection, 16)
        _cylinder(f'AA cell {cell + 1} spring', (x, cy - sign * .0262, z), .0045, .0020, 'y', nickel, collection, 16)
    # Pre-attached leads leave the +x end.
    return Vector((cx + .0752, cy + .004, z0 + .006)), Vector((cx + .0752, cy - .004, z0 + .006))


def xt60_pair(collection, centre):
    """Mated FIT0587 pair hanging vertically; returns (top, bottom) lead points."""
    yellow = _mat('XT60 yellow nylon', (.80, .50, .015), .45, sss=.15)
    x, y, z = centre
    _box('XT60 female', (x, y, z + .0085), (.0081, .0158, .0160), yellow, collection, .0006)
    _box('XT60 male', (x, y, z - .0075), (.0081, .0158, .0140), yellow, collection, .0006)
    top = [Vector((x, y - .0035, z + .0165)), Vector((x, y + .0035, z + .0165))]
    bottom = [Vector((x, y - .0035, z - .0145)), Vector((x, y + .0035, z - .0145))]
    return top, bottom


def led_strip(collection, x, y0, count=6, pitch=1 / 30):
    """NeoPixel strip under the lower plate, LEDs facing down; returns pad point."""
    pcb = _mat('black flex strip', (.02, .02, .02), .4)
    led = _mat('5050 LED body', (.82, .82, .80), .35, sss=.2)
    lens = _mat('5050 LED lens', (.90, .88, .80), .08, coat=.6)
    length = pitch * count
    z = LOWER_PLATE_BOTTOM - .0005
    _box('LED strip', (x, y0 + length / 2, z), (.010, length, .0004), pcb, collection, 0)
    for index in range(count):
        ly = y0 + pitch * (index + .5)
        _box(f'LED {index + 1}', (x, ly, z - .0010), (.005, .005, .0016), led, collection, .0002)
        _cylinder(f'LED {index + 1} lens', (x, ly, z - .0019), .0018, .0002, 'z', lens, collection, 20)
    return Vector((x, y0 + .002, z - .0008))


def add(collection=None):
    """Build every harness; returns the new objects' collection."""
    scene = bpy.context.scene
    if collection is None:
        collection = bpy.data.collections.new('Photo-referenced wiring')
        scene.collection.children.link(collection)

    # J700 is the blue four-position terminal on the built car.
    for mat in bpy.data.materials:
        if mat.name.split('.')[0] == 'mat_50' and mat.use_nodes:
            mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.018, .11, .48, 1)

    # Battery path: J700 pins 1 (BATT_IN, red) and 2 (PGND, black), entries face +x.
    # The XT60 pair hangs outside the holder's corner, between the wheels.
    holder_red, holder_black = battery_holder(collection)
    top, bottom = xt60_pair(collection, (.0795, .030, .062))
    for colour, pin_y, lead in (('red', .0841, top[1]), ('black', .0791, top[0])):
        _curve(f'J700 {colour} 16 AWG', [
            (.0560, pin_y, .0952), (.0612, pin_y, .0952), (.0665, pin_y - .003, .0912),
            (.0740, pin_y - .020, .0870), (lead.x, lead.y + .005, lead.z + .009), lead + Vector((0, 0, .001)),
        ], .0011, _mat(f'{colour} PVC', PVC[colour]), collection)
    for colour, lead, end in (('red', bottom[1], holder_red), ('black', bottom[0], holder_black)):
        _curve(f'Holder {colour} lead', [
            end, (end.x + .0030, end.y, end.z + .0002), (lead.x - .0005, end.y + .010, end.z + .0030),
            (lead.x, lead.y - .002, lead.z - .009), lead - Vector((0, 0, .001)),
        ], .0006, _mat(f'{colour} PVC', PVC[colour]), collection)

    # J105 LED strip 1 (front edge, pins along y): out the right side with
    # white heat-shrink near the bottom of the loop, then under the plate.
    exits = _dupont('J105', (.0156, -.0461), 3, 'y', collection)
    pad = led_strip(collection, .046, -.040, count=3)  # 100 mm fits before the rear motor mount
    path = [exits[1], exits[1] + Vector((0, 0, .006)), (.034, -.050, .1150), (.062, -.046, .1050),
            (.0680, -.041, .0800), (.0670, -.039, .0450), (.0640, -.039, .0235), (.052, -.039, .0240), pad]
    _bundle('J105 LED lead', path, ['red', 'white', 'green'], .00055, collection, spread=(0, 1, 0))
    _cylinder('LED lead heat-shrink', (.0678, -.040, .062), .0024, .020, 'z',
              _mat('white heat-shrink', (.80, .80, .78), .48), collection, 24)

    # J302 Line out: purple/gray twisted pair over the left edge, then rearward
    # in the gap between the left motor and the upper plate into the pod.
    exits = _dupont('J302', (-.0475, .0232), 2, 'y', collection)
    path = [exits[0] + Vector((0, .00127, 0)), exits[0] + Vector((0, .00127, .007)), (-.052, .020, .1130),
            (-.0620, .024, .0980), (-.0635, .034, .0860), (-.0600, .044, .0770), (-.0530, .058, .0748),
            (-.0525, .080, .0745), (-.0522, .100, .0745), (-.0520, .1165, .0745)]
    _bundle('J302 speaker pair', path, ['purple', 'gray'], .0005, collection, spread=(1, 0, 0), twist=55)

    # J652 servo: black/red/white over the left side, above the steering bracket to the servo.
    exits = _dupont('J652', (-.0110, -.0461), 3, 'y', collection)
    path = [exits[1], exits[1] + Vector((0, 0, .006)), (-.030, -.050, .1160), (-.0560, -.046, .1040),
            (-.0640, -.044, .0820), (-.0580, -.050, .0670), (-.0300, -.064, .0640), (-.0120, -.072, .0590),
            (-.0080, -.074, .0480)]
    _bundle('J652 servo lead', path, ['black', 'red', 'white'], .00055, collection, spread=(0, 1, 0))

    # J650/J651 motor/encoder harnesses: JST PH plugs at the rear board edge,
    # over the board's side edge, under the board, down through the upper
    # plate's 4 mm slot at y = 0.0992 to plugs on top of the vertical encoder boards.
    natural = _mat('JST PH natural nylon', (.82, .78, .66), .45, sss=.25)
    for name, cx, edge, slot_x, encoder_x in (('J650 MOTOR A', .0391, .0615, .0220, .0163),
                                              ('J651 MOTOR B', -.0347, -.0570, -.0180, -.0113)):
        sign = 1 if cx > 0 else -1
        _box(f'{name} plug', (cx, .1170, .0985), (.0139, .0045, .0060), natural, collection, .0003)
        path = [(cx, .1170, .1015), (cx, .1170, .1060), (cx + .0110 * sign, .1110, .1050),
                (edge, .1050, .0960), (edge + .0003 * sign, .1015, .0880), (edge - .0060 * sign, .0995, .0858),
                (slot_x + .0090 * sign, .0992, .0856), (slot_x, .0992, .0815), (slot_x, .0992, .0770),
                (encoder_x + .0015 * sign, .0950, .0752), (encoder_x, .0900, .0745)]
        x_row, y_row = (1, 0, 0), (0, 1, 0)
        spreads = [x_row, x_row, x_row, y_row, y_row, y_row, y_row, x_row, x_row, y_row, y_row]
        _bundle(name, path, ['black'] * 6, .00052, collection, spread=spreads)
        _box(f'{name} encoder plug', (encoder_x, .0900, .0712), (.0045, .0139, .0050), natural, collection, .0003)
    return collection
