"""Route each stepper's four leads into the printed housing (render only).

The 17HM15 STEP export ends its red, green, blue and black leads as 20 mm
straight stubs above the motor. This removes those stub faces and replaces
each lead with a curve that leaves the motor's top slot, lies along the motor
top as a tight 2x2 bundle and rises gently into the nearest rectangular
opening in the housing's side wall (about 7 x 6 mm, just above motor height).
The run is about 20 mm and keeps only a slight lift, with no loop to the bench.

Lengths are metres in the source CAD frame. `normal` is the builder's
presentation transform, applied last so the routes follow the rescaled scene.
Call after build_matcher_exhibit.py's normalisation; the live exhibit export
happens before that and is unchanged.
"""
import bmesh
import bpy
from mathutils import Vector

LEAD_RADIUS = .00055        # 22 AWG PVC lead, about 1.1 mm across
MOTOR_TOP_Z = .0291         # motor top face; the stubs start in a slot at .0272
STUB_BASE_Z = .0272
HOUSING_X = (.0052, .0873)  # housing side walls
# Side-wall openings (centre y, centre z) found by ray casting the housing.
OPENINGS = {
    'right': [(-.0710, .0355), (-.0560, .0365)],
    'left': [(-.0635, .0385), (-.0448, .0385)],
}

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


def _route(stub, centre, inward, housing_face, opening):
    """Control points for one lead, in CAD metres."""
    hole_y, hole_z = opening
    # Keep the bundle's 2x2 order: offset across the motor becomes height.
    dy = stub.y - centre.y
    dz = (stub.x - centre.x) * -inward
    lie = MOTOR_TOP_Z + LEAD_RADIUS + .0006  # bundle centre resting on the top

    def along(t):
        x = centre.x + (housing_face - centre.x) * t
        y = centre.y + (hole_y - centre.y) * t + dy
        z = lie + (hole_z - lie) * t * t + dz
        return (x, y, z)

    return [
        (stub.x, stub.y, STUB_BASE_Z - .0010),   # hidden in the slot
        (stub.x, stub.y, MOTOR_TOP_Z + .0006),
        (centre.x + .0035 * inward, centre.y + dy, lie + dz),
        along(.45),
        along(.80),
        (housing_face - .0020 * inward, hole_y + dy, hole_z + dz),
        (housing_face + .0010 * inward, hole_y + dy, hole_z + dz),
        # Ends just inside the wall: the leads stay with the motors when the
        # film slides the housing away, so a longer hidden tail would show.
        (housing_face + .0030 * inward, hole_y + dy, hole_z + dz),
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
        side = 'right' if inward < 0 else 'left'
        opening = min(OPENINGS[side], key=lambda o: abs(o[0] - centre.y))
        origin = normal @ centre
        for key, stub in stubs.items():
            colour, rgb = LEAD_COLOURS[key]
            curve = bpy.data.curves.new(f'{stepper.name} lead {colour}', 'CURVE')
            curve.dimensions = '3D'
            curve.bevel_depth = LEAD_RADIUS * scale
            curve.bevel_resolution = 3
            curve.use_fill_caps = True
            spline = curve.splines.new('BEZIER')
            points = [normal @ Vector(p) - origin for p in _route(stub, centre, inward, housing_face, opening)]
            spline.bezier_points.add(len(points) - 1)
            for bezier, point in zip(spline.bezier_points, points):
                bezier.co = point
                bezier.handle_left_type = bezier.handle_right_type = 'AUTO'
            curve.materials.append(_lead_material(colour, rgb))
            obj = bpy.data.objects.new(curve.name, curve)
            obj.location = origin
            collection.objects.link(obj)
            leads.append(_as_mesh(obj, collection))
    return leads


def _as_mesh(obj, collection):
    """Bake a bevelled lead curve into a mesh object.

    Cycles' persistent data (render_monograph.py) kept the curve leads in the
    film's first frame only; from frame 1 on they vanished even before the
    motors moved. A mesh behaves like every other part of the film.
    """
    bpy.context.view_layer.update()
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(evaluated)
    lead = bpy.data.objects.new(obj.name, mesh)
    lead.matrix_world = obj.matrix_world.copy()
    curve = obj.data
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    lead.name = mesh.name = curve_name = lead.name
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    # Travel with the motor in the matcher film's assembly.
    lead['exhibit_group'] = 'motors'
    collection.objects.link(lead)
    return lead
