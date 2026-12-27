"""Extend the drive-by-wire film with a swing to profile, then light it by lamp.

blender -b --python reel/render_drive_by_wire_lamps.py -- <cad.glb> <outdir> --part film|swing|lamps [--sample] [--poses 12,84] [--frames 1-118]

`film` renders any of the 118 frames in the studio with the lamps in place but
off: 1-84 go to <outdir>/film, the rest to <outdir>/swing. `swing`
continues frame 84 of render_drive_by_wire.py with the same scene and studio. `lamps` renders poses from the film with the studio off, so the car
can stay where it is when the light goes out. Each pose is three separate
light passes that add together in the page: a faint ambient, the front lamp
and the rear lamp. The lamps are simulated and their positions illustrative.
"""
import argparse
import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import material_realism  # noqa: E402
import render_drive_by_wire as film  # noqa: E402
import vehicle_wiring  # noqa: E402

SWING = 34
# Profile pose: azimuth and elevation in degrees, view centre, framed width.
PROFILE = {"azimuth": -7, "elevation": 9, "target": (.0, .018, .072), "width": .47}
# The lamp frame is larger than the film frame at the same scale, so light can
# fall off to black before the picture ends.
LAMP_WIDTH, LAMP_HEIGHT = 1.6, 1.5
AMBER = (1, .47, .12)
# Film frames to light, closer together where the car turns fastest. The page
# shows the nearest one; keep the list in slow-time.js the same.
POSES = (1, 12, 22, 32, 42, 52, 62, 74, 84, 92, 97, 101, 105, 110, 118)


def swing_pose(camera, pivots, t):
    film.pose(camera, pivots, 1, film.ASSEMBLY_FRAMING)
    if t <= 0:
        return
    start = Vector((.002, -.025, .070))
    offset = camera.location - start
    radius = offset.length
    azimuth = math.atan2(offset.y, offset.x)
    elevation = math.asin(offset.z / radius)
    width, shift_x, shift_y = camera.data.ortho_scale, camera.data.shift_x, camera.data.shift_y
    e = t * t * t * (t * (t * 6 - 15) + 10)
    mix = lambda a, b: a + (b - a) * e
    azimuth = mix(azimuth, math.radians(PROFILE["azimuth"]))
    elevation = mix(elevation, math.radians(PROFILE["elevation"]))
    target = start.lerp(Vector(PROFILE["target"]), e)
    # Orthographic, so distance changes nothing but clipping. Low views need it:
    # nearer, the bottom of the frame starts below the floor.
    camera.location = target + 3 * Vector((
        math.cos(elevation) * math.cos(azimuth), math.cos(elevation) * math.sin(azimuth), math.sin(elevation)))
    film.aim(camera, target)
    camera.data.ortho_scale = mix(width, PROFILE["width"])
    camera.data.shift_x, camera.data.shift_y = mix(shift_x, 0), mix(shift_y, 0)


def film_pose(camera, pivots, frame):
    """Any frame of the finished film, 1 to FRAME_COUNT + SWING."""
    if frame <= film.FRAME_COUNT:
        film.pose(camera, pivots, (frame - 1) / (film.FRAME_COUNT - 1), film.ASSEMBLY_FRAMING)
    else:
        swing_pose(camera, pivots, (frame - film.FRAME_COUNT) / SWING)


def area(name, location, target, width, height, power, color):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape, lamp.size, lamp.size_y = "RECTANGLE", width, height
    lamp.energy, lamp.color = power, color
    result = bpy.data.objects.new(name, lamp)
    bpy.context.collection.objects.link(result)
    result.location = location
    film.aim(result, target)
    result.visible_camera = False
    return result


def beam(name, location, power):
    lamp = bpy.data.lights.new(name, "POINT")
    lamp.energy, lamp.color, lamp.shadow_soft_size = power, AMBER, .008
    result = bpy.data.objects.new(name, lamp)
    bpy.context.collection.objects.link(result)
    result.location = location
    return result


def lens(name, x, z, facing):
    """A small round lamp seated on the body: dark bezel with an emissive face."""
    hit, point, *_ = bpy.context.scene.ray_cast(
        bpy.context.evaluated_depsgraph_get(), Vector((x, facing * .8, z)), Vector((0, -facing, 0)))
    assert hit, f"{name}: no body surface at x={x}, z={z}"
    print(f"{name} at y={point.y:.4f}")
    location = (x, point.y + facing * .002, z)
    bpy.ops.mesh.primitive_cylinder_add(radius=.0055, depth=.005, vertices=64, location=location,
                                        rotation=(math.radians(90), 0, 0))
    bezel = bpy.context.object
    bezel.data.materials.append(film.material(f"{name} bezel", (.02, .02, .02), .4, .35))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.0044, segments=48, ring_count=24,
                                         location=(location[0], location[1] + facing * .0025, location[2]))
    face = bpy.context.object
    face.scale.y = .45
    glow = film.material(f"{name} lens", (.35, .16, .03), 0, .3)
    face.data.materials.append(glow)
    return glow.node_tree.nodes["Principled BSDF"]


# Lamp positions across the body, from its centre at x = 2.5 mm.
near, far = lambda half: .0025 + half, lambda half: .0025 - half


def add_lamps():
    """The four small lamps, switched off."""
    # A pair per end, like the board's four corner LEDs. The front pair sits on its margin, clear of the grille.
    return {"front": [lens("Front near", near(.058), .046, -1), lens("Front far", far(.058), .046, -1)],
             "rear": [lens("Rear near", near(.056), .031, 1), lens("Rear far", far(.056), .031, 1)]}


def light_by_lamp(scene):
    for obj in [o for o in scene.objects if o.type == "LIGHT" or getattr(o, "is_shadow_catcher", False)]:
        bpy.data.objects.remove(obj, do_unlink=True)
    world = scene.world.node_tree
    world.nodes.clear()
    black = world.nodes.new("ShaderNodeBackground")
    black.inputs["Strength"].default_value = 0
    world.links.new(black.outputs[0], world.nodes.new("ShaderNodeOutputWorld").inputs[0])
    for obj in scene.objects:
        if obj.type == "MESH":
            for slot in obj.material_slots:
                shader = slot.material and slot.material.use_nodes and slot.material.node_tree.nodes.get("Principled BSDF")
                if shader and not shader.inputs["Emission Strength"].is_linked:
                    shader.inputs["Emission Strength"].default_value = 0
    scene.render.film_transparent = False
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.exposure = 0
    floor = film.material("Dark bench", (.055, .055, .060), 0, .5)
    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, .003))
    bench = bpy.context.object
    bench.data.materials.append(floor)
    # The helper lights must not appear as mirrored shapes in the bench.
    floor.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    faces = add_lamps()
    lights = {
        "ambient": [
            area("Top edge", (-.35, .02, .60), (0, .02, .06), .9, .10, 1.5, (.66, .78, 1)),
            area("Side", (.8, .02, .55), (0, .02, .07), .7, .5, .2, (.74, .84, 1)),
        ],
        "front": [
            beam("Front near beam", (near(.058), -.170, .046), .5),
            beam("Front far beam", (far(.058), -.170, .046), .5),
            area("Front wash", (.20, -.31, .11), (.03, -.06, .06), .07, .07, .8, AMBER),
            area("Front far wash", (-.195, -.31, .11), (-.025, -.06, .06), .07, .07, .6, AMBER),
            area("Front edge", (-.14, -.32, .26), (0, -.05, .08), .12, .05, 1.0, AMBER),
        ],
        "rear": [
            beam("Rear near beam", (near(.056), .222, .034), .7),
            beam("Rear far beam", (far(.056), .222, .034), .7),
            area("Rear wash", (.20, .37, .12), (.03, .13, .07), .07, .07, 1.0, AMBER),
            area("Rear far wash", (-.195, .37, .12), (-.025, .13, .07), .07, .07, .8, AMBER),
            area("Rear edge", (-.14, .38, .28), (0, .11, .10), .12, .05, 1.3, AMBER),
        ],
    }
    # Washes light the car only; one would end in a hard line across the bench.
    car = bpy.data.collections.new("Car")
    for obj in scene.objects:
        # The harnesses are curves.
        if obj.type in ("MESH", "CURVE") and obj is not bench:
            car.objects.link(obj)
    for light in sum(lights.values(), []):
        if light.name.endswith(("wash", "edge")):
            light.light_linking.receiver_collection = car
    return faces, lights


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--part", choices=("film", "swing", "lamps"), required=True)
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--scale", type=int, default=100)
    parser.add_argument("--sample", action="store_true", help="Swing: first, middle and last frames only")
    parser.add_argument("--poses", type=lambda text: [int(n) for n in text.split(",")], default=POSES)
    parser.add_argument("--frames", default="1-118", help="Film: 1-40, or 1,84,118")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    pivots = film.assembly_steering_pivots(film.load_assembly(args.source))
    vehicle_wiring.add()
    scene, camera = film.setup_scene(args.samples)
    material_realism.apply_vehicle(scene)
    scene.render.resolution_percentage = args.scale
    for obj in scene.objects:
        if obj.type == "LIGHT":
            obj.visible_camera = False
    if args.part == "swing":
        for step in ([0, SWING // 2, SWING] if args.sample else range(1, SWING + 1)):
            swing_pose(camera, pivots, step / SWING)
            scene.render.filepath = str(args.output / f"frame-{film.FRAME_COUNT + step:04d}.png")
            bpy.ops.render.render(write_still=True)
        return
    if os.environ.get("NEED_GPU") and scene.cycles.device != "GPU":
        raise SystemExit("NO GPU")
    film_pose(camera, pivots, film.FRAME_COUNT + SWING)
    if args.part == "film":
        add_lamps()
        scene.cycles.denoising_use_gpu = scene.cycles.device == "GPU"
        first, _, last = args.frames.partition("-")
        for frame in range(int(first), int(last) + 1) if last else map(int, args.frames.split(",")):
            film_pose(camera, pivots, frame)
            folder = "film" if frame <= film.FRAME_COUNT else "swing"
            scene.render.filepath = str(args.output / folder / f"frame-{frame:04d}.png")
            bpy.ops.render.render(write_still=True)
        return
    faces, passes = light_by_lamp(scene)
    scene.cycles.denoising_use_gpu = True
    scene.render.resolution_x = round(film.WIDTH * LAMP_WIDTH)
    scene.render.resolution_y = round(film.HEIGHT * LAMP_HEIGHT)
    for frame in args.poses:
        film_pose(camera, pivots, frame)
        # Blender's ortho_scale and lens shift both go by the longer side, which
        # is the width here.
        camera.data.ortho_scale *= LAMP_WIDTH
        camera.data.shift_x /= LAMP_WIDTH
        camera.data.shift_y /= LAMP_WIDTH
        for name in os.environ.get("PASSES", "ambient front rear").split():
            path = args.output / f"lamps-{frame:03d}-{name}.png"
            if path.exists():  # a stopped run picks up where it left off
                continue
            for other, lights in passes.items():
                for light in lights:
                    light.hide_render = other != name
            for lamp, shaders in faces.items():
                for shader in shaders:
                    shader.inputs["Emission Color"].default_value = (1, .60, .22, 1)
                    shader.inputs["Emission Strength"].default_value = 26 if lamp == name else 0
            scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
