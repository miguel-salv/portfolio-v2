"""Route each stepper's four leads into the printed housing (render only).

The 17HM15 STEP export ends its red, green, blue and black leads as 20 mm
straight stubs above the motor. This removes those stub faces and replaces
each lead with a curve that leaves the motor top, drapes over the front edge,
runs down the motor face onto the bench and inward under the housing's
overhanging front lip, then turns into the housing's lower front wall. The
lip hides the bench run and the ends from the hero and inspection cameras.

Lengths are metres in the source CAD frame. `normal` is the builder's
presentation transform, applied last so the routes follow the rescaled scene.
Call after build_matcher_exhibit.py's normalisation; the live exhibit export
happens before that and is unchanged.
"""
import math

import bmesh
import bpy
from mathutils import Vector

LEAD_RADIUS = .00055        # 22 AWG PVC lead, about 1.1 mm across
PITCH = .00118              # leads laid side by side
BENCH_Z = -.0225            # underside of the enclosure and housing
LANE_Y = -.0778             # under the front lip: 4.7 mm clear at -0.0785
WALL_Y = -.0742             # housing's lower front wall (closed floor from -0.0735)
STUB_BASE_Z = .0272         # top face of the motor where the stubs start
HOUSING_X = (.0052, .0873)  # housing side walls
FRONT_Y = -.0710            # motor front face

# 17HM15-0904S lead colours, keyed by the STEP colour material names.
LEAD_COLOURS = {
    '1.000000_0.000000_0.000000': ('red', (.42, .018, .012)),
    '0.000000_0.501961_0.250980': ('green', (.020, .19, .055)),
    '0.000000_0.501961_1.000000': ('blue', (.012, .085, .36)),
    '0.000000_0.000000_0.000000': ('black', (.012, .012, .013)),
}


def _lead_material(colour, rgb):
    name = f'Exhibit — stepper lead {colour}'
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (*rgb, 1)
        bsdf.inputs['Roughness'].default_value = .38
        bsdf.inputs['Specular IOR Level'].default_value = .45
    return mat


def _colour_key(material):
    if material is None:
        return None
    for key in LEAD_COLOURS:
        if material.name.startswith(key):
            return key
    return None


def _measure_stubs(stepper, to_cad):
    """{colour key: stub centre in CAD metres} for one motor."""
    mesh = stepper.data
    keys = {index: _colour_key(mat) for index, mat in enumerate(mesh.materials)}
    sums = {}
    for polygon in mesh.polygons:
        key = keys.get(polygon.material_index)
        if key:
            for vertex in polygon.vertices:
                point = to_cad @ (stepper.matrix_world @ mesh.vertices[vertex].co)
                total, count = sums.get(key, (Vector(), 0))
                sums[key] = (total + point, count + 1)
    return {key: total / count for key, (total, count) in sums.items()}


def _strip_stubs(mesh):
    keys = {index: _colour_key(mat) for index, mat in enumerate(mesh.materials)}
    bm = bmesh.new()
    bm.from_mesh(mesh)
    doomed = [face for face in bm.faces if keys.get(face.material_index)]
    bmesh.ops.delete(bm, geom=doomed, context='FACES')
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _route(stub, slot, inward, housing_face):
    """Control points for one lead, in CAD metres."""
    x, y = stub.x, stub.y
    # Fan the 2x2 bundle into a flat row over the edge and down the face.
    row_x = x + (slot - 1.5) * PITCH
    lane_y = LANE_Y - slot * PITCH
    sag = .0009 * math.sin(1.7 + slot)  # leads never lie perfectly parallel
    floor = BENCH_Z + LEAD_RADIUS
    return [
        (x, y, STUB_BASE_Z - .0010),                       # hidden in the motor top
        (x, y, STUB_BASE_Z + .0035),
        (row_x, FRONT_Y + .0010, STUB_BASE_Z + .0042),      # over the front edge
        (row_x, FRONT_Y - .0022, STUB_BASE_Z - .0010),
        (row_x + sag, FRONT_Y - .0028 - .0002 * slot, .0080),
        (row_x + .0012 * inward, FRONT_Y - .0040 - .0003 * slot, -.0150),
        (row_x + .0050 * inward, lane_y + .0012, floor + .0005),
        (housing_face + .0040 * inward, lane_y, floor),     # under the lip
        (housing_face + (.0150 + .0015 * slot) * inward, lane_y + .0004, floor + .0002),
        (housing_face + (.0185 + .0015 * slot) * inward, WALL_Y - .0006, floor + .0016),
        (housing_face + (.0190 + .0015 * slot) * inward, WALL_Y + .0012, floor + .0020),  # into the wall
    ]


def route(scene, normal, collection=None):
    """Replace the stepper lead stubs; return the new lead objects."""
    collection = collection or scene.collection
    to_cad = normal.inverted()
    scale = normal.to_scale().x
    centre_x = sum(HOUSING_X) / 2
    leads = []
    steppers = sorted((obj for obj in scene.objects if obj.name.startswith('17HM15')),
                      key=lambda obj: obj.name)
    # Measure every motor before deleting: the two may share one mesh.
    stubs_by_motor = {obj.name: _measure_stubs(obj, to_cad) for obj in steppers}
    for mesh in {obj.data for obj in steppers}:
        _strip_stubs(mesh)
    for stepper in steppers:
        stubs = stubs_by_motor.get(stepper.name, {})
        if not stubs:
            continue
        centre = sum(stubs.values(), Vector()) / len(stubs)
        inward = -1 if centre.x > centre_x else 1
        housing_face = HOUSING_X[1] if inward < 0 else HOUSING_X[0]
        # Order across the row so neighbours on the motor stay neighbours.
        ordered = sorted(stubs.items(), key=lambda item: (item[1].x * -inward, item[1].y))
        origin = normal @ centre
        for slot, (key, stub) in enumerate(ordered):
            colour, rgb = LEAD_COLOURS[key]
            curve = bpy.data.curves.new(f'{stepper.name} lead {colour}', 'CURVE')
            curve.dimensions = '3D'
            curve.bevel_depth = LEAD_RADIUS * scale
            curve.bevel_resolution = 3
            curve.use_fill_caps = True
            spline = curve.splines.new('BEZIER')
            points = [normal @ Vector(p) - origin for p in _route(stub, slot, inward, housing_face)]
            spline.bezier_points.add(len(points) - 1)
            for bezier, point in zip(spline.bezier_points, points):
                bezier.co = point
                bezier.handle_left_type = bezier.handle_right_type = 'AUTO'
            curve.materials.append(_lead_material(colour, rgb))
            obj = bpy.data.objects.new(curve.name, curve)
            obj.location = origin
            # Travel with the motor in the matcher film's assembly.
            obj['exhibit_group'] = 'motors'
            collection.objects.link(obj)
            leads.append(obj)
    return leads
