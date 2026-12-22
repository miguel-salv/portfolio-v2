"""Render the four climbing holds on the homepage's Say hi wall.

blender --background --python reel/render_climbing_holds.py -- src/assets/climbing [size] [samples] [kind ...]

Each hold is a sculpted resin block, bolted through a countersunk hole at the exact
center of its frame, so the page can turn it there. The page also casts its shadow;
a baked one would swing around with the turn.
"""
import sys
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector, noise

args = sys.argv[sys.argv.index("--") + 1:]
OUT = Path(args[0]); SIZE = int(args[1]) if len(args) > 1 else 720
SAMPLES = int(args[2]) if len(args) > 2 else 160
ONLY = args[3:]
FRAME = 2.9

# Outline radii every 30 degrees from the right, counterclockwise, then height.
HOLDS = {
    "sloper": dict(color="#4f9268", height=.66, seed=3, radii=[1.3, 1.12, .84, .8, .98, 1.12, 1.02, .86, .84, .74, .78, 1.08]),
    "pinch": dict(color="#d2573b", height=.8, seed=11, radii=[.46, .62, 1.02, 1.2, 1.04, .66, .5, .62, 1.06, 1.28, .94, .58]),
    "crimp": dict(color="#3f74b2", height=.5, seed=23, radii=[1.36, 1.04, .62, .5, .6, .98, 1.3, 1.1, .78, .6, .62, .92]),
    "jug": dict(color="#d56a96", height=.86, seed=37, radii=[1.04, 1.1, 1.02, .92, .98, 1.12, 1.1, .96, .92, .96, .86, .92]),
}


def smooth(low, high, value):
    t = max(0, min(1, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def grip(name, x, y, t):
    """What fingers hold: how much of the dome is left at this point."""
    if name == "pinch":  # Two flat faces meeting at a thumb ridge.
        return 1.12 - .62 * smooth(0, .62, abs(x + .1 * y))
    if name == "crimp":  # A thin ledge across the top, sloping away below it.
        lip = .24 + .1 * x * x
        return .55 + .62 * smooth(-.6, lip, y) - .72 * smooth(lip, lip + .1, y)
    if name == "jug":  # A deep pocket behind a rounded lip.
        bend = .56 - .16 * x * x
        fall = (x / .72) ** 2 + ((y - bend) / .2) ** 2
        return 1.05 - .82 / (1 + fall ** 2.6)
    return 1 - .3 * smooth(.1, .9, -y - .25 * x)  # One big slab facing up.



def linear(value):
    parts = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in parts) + (1,)


def radius_at(radii, angle):
    t = (angle % (2 * pi)) / (2 * pi) * len(radii)
    i = int(t); f = t - i
    a, b, c, d = (radii[(i + k - 1) % len(radii)] for k in range(4))
    return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


def material(name, color, roughness, bump=0, metallic=0):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Base Color"].default_value = color
    if not bump:
        return mat
    # Cast resin: sand-fine grain, and chalk rubbed into the higher spots.
    coord = nodes.new("ShaderNodeTexCoord")
    grain = nodes.new("ShaderNodeTexNoise"); grain.inputs["Scale"].default_value = 62; grain.inputs["Detail"].default_value = 6
    links.new(coord.outputs["Object"], grain.inputs["Vector"])
    relief = nodes.new("ShaderNodeBump"); relief.inputs["Strength"].default_value = bump; relief.inputs["Distance"].default_value = .02
    links.new(grain.outputs["Fac"], relief.inputs["Height"]); links.new(relief.outputs["Normal"], shader.inputs["Normal"])
    cloud = nodes.new("ShaderNodeTexNoise"); cloud.inputs["Scale"].default_value = 2.3; cloud.inputs["Detail"].default_value = 8; cloud.inputs["Roughness"].default_value = .7
    links.new(coord.outputs["Object"], cloud.inputs["Vector"])
    ramp = nodes.new("ShaderNodeMapRange")
    for key, value in {"From Min": .56, "From Max": .85, "To Min": 0, "To Max": .2}.items(): ramp.inputs[key].default_value = value
    links.new(cloud.outputs["Fac"], ramp.inputs["Value"])
    mix = nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs[6].default_value = color; mix.inputs[7].default_value = (.86, .83, .78, 1)
    links.new(ramp.outputs["Result"], mix.inputs["Factor"]); links.new(mix.outputs[2], shader.inputs["Base Color"])
    return mat


def hold(name, spec):
    rings, spokes = 120, 288
    mesh = bpy.data.meshes.new(name); bm = bmesh.new()
    offset = Vector((spec["seed"] * 1.7, spec["seed"] * -.9, 0))
    grid = []
    for r in range(rings + 1):
        t = r / rings; row = []
        for s in range(spokes):
            angle = s / spokes * 2 * pi
            reach = radius_at(spec["radii"], angle)
            # A full, soft dome that turns under at the wall.
            x, y = cos(angle) * reach * sin(t * pi / 2) ** .92, sin(angle) * reach * sin(t * pi / 2) ** .92
            z = spec["height"] * max(0, cos(t * pi / 2)) ** .62
            form = noise.noise(Vector((x * 1.1, y * 1.1, 0)) + offset) * .2 + noise.noise(Vector((x * 2.6, y * 2.6, 4)) + offset) * .06
            z *= 1 + form
            z *= 1 + (grip(name, x, y, t) - 1) * smooth(0, .16, 1 - t)
            # The seat around the bolt is machined flat, then the hole drops in.
            d = (x * x + y * y) ** .5
            seat = spec["height"] * .84
            k = max(0, min(1, (d - .2) / .2)); k = k * k * (3 - 2 * k)
            z = seat * (1 - k) + z * k
            hole = max(0, min(1, (.185 - d) / .02)); z -= hole * .17
            row.append(bm.verts.new((x, y, max(0, z))))
        grid.append(row)
    for r in range(rings):
        for s in range(spokes):
            n = (s + 1) % spokes
            if r == 0:
                continue
            bm.faces.new((grid[r][s], grid[r + 1][s], grid[r + 1][n], grid[r][n]))
    bm.faces.new(grid[1])
    for vert in grid[0]: bm.verts.remove(vert)
    bm.to_mesh(mesh); bm.free()
    for face in mesh.polygons: face.use_smooth = True
    obj = bpy.data.objects.new(name, mesh); bpy.context.collection.objects.link(obj)
    mesh.materials.append(material(name, linear(spec["color"]), .66, .45))
    return obj


def bolt(z):
    steel = material("steel", (.32, .32, .33, 1), .3, metallic=1)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=.15, depth=.13, location=(0, 0, z))
    head = bpy.context.object; head.data.materials.append(steel)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=.078, depth=.12, location=(0, 0, z + .05))
    socket = bpy.context.object; socket.hide_render = True
    cut = head.modifiers.new("socket", "BOOLEAN"); cut.operation = "DIFFERENCE"; cut.object = socket
    bevel = head.modifiers.new("edge", "BEVEL"); bevel.width = .012; bevel.segments = 3
    return [head, socket]


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"; scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"; prefs.get_devices()
    for device in prefs.devices: device.use = True
    scene.cycles.device = "GPU"
except Exception as error:
    print("CPU:", error)
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"

camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera")); bpy.context.collection.objects.link(camera)
camera.data.type = "ORTHO"; camera.data.ortho_scale = FRAME; camera.location = (0, 0, 8); scene.camera = camera

# The wall only bounces its yellow into the edges.
bpy.ops.mesh.primitive_plane_add(size=20)
bpy.context.object.data.materials.append(material("wall", linear("#f1d48f"), .9)); bpy.context.object.visible_camera = False


def lamp(name, location, energy, size):
    data = bpy.data.lights.new(name, "AREA"); data.energy = energy; data.size = size
    obj = bpy.data.objects.new(name, data); obj.location = location
    obj.rotation_euler = (-Vector(location)).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(obj)


lamp("key", (-1.8, 5.6, 4.6), 420, 1.3)
lamp("fill", (5, -1, 5), 70, 5)
scene.world = bpy.data.worlds.new("world"); scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (1, .97, .92, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .36

OUT.mkdir(parents=True, exist_ok=True)
for name, spec in HOLDS.items():
    if ONLY and name not in ONLY: continue
    parts = [hold(name, spec), *bolt(spec["height"] * .84 - .1)]
    scene.render.filepath = str(OUT / f"{name}.png"); bpy.ops.render.render(write_still=True)
    for part in parts: bpy.data.objects.remove(part, do_unlink=True)
