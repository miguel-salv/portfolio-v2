"""Extract the Drive-by-Wire CAD Raspberry Pi 4 into a reusable model file.

The assembled drive-by-wire GLB carries the archived Raspberry Pi 4 Model B
STEP (mesh names end in ", RPi4ModelB"). The collection robot used the same
board, so its renders reuse this part instead of a block model.

Run once (the GLB is not in the repo):
  blender --background --python reel/extract_pi_asset.py -- ~/Downloads/drive-by-wire-cad.glb

Writes reel/models/raspberry-pi-4.blend: the Pi parts in metres, unparented,
with the PCB's underside centred on the origin, USB/Ethernet toward +Y and
the GPIO header on -X. Materials are the drive-by-wire script's Pi finishes
before the realism pass.
"""
from pathlib import Path
import hashlib
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'reel'))
import render_drive_by_wire as dbw  # noqa: E402

OUT = ROOT / 'reel/models/raspberry-pi-4.blend'
TAG = ', RPi4ModelB'
GLB_SHA256 = 'af1210d8f283689ea417d8fdcd295c2c32b7461347042cb375a3bc4b4aa1b070'


def main():
    glb = Path(sys.argv[sys.argv.index('--') + 1]).expanduser()
    digest = hashlib.sha256(glb.read_bytes()).hexdigest()
    if digest != GLB_SHA256:
        raise SystemExit(f'Unexpected GLB {digest}')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dbw.load_assembly(glb)
    parts = [obj for obj in bpy.data.objects if obj.type == 'MESH' and TAG in obj.data.name]
    pcb = next(obj for obj in parts if obj.data.name.startswith('PCB' + TAG))
    corners = [pcb.matrix_world @ Vector(c) for c in pcb.bound_box]
    centre = Vector((sum(c.x for c in corners) / 8, sum(c.y for c in corners) / 8, min(c.z for c in corners)))
    to_local = Matrix.Translation(-centre)
    baked = {obj: to_local @ obj.matrix_world for obj in parts}
    for obj in list(bpy.data.objects):
        if obj not in baked:
            bpy.data.objects.remove(obj, do_unlink=True)
    collection = bpy.data.collections.new('Raspberry Pi 4 CAD')
    bpy.context.scene.collection.children.link(collection)
    for obj, matrix in baked.items():
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        collection.objects.link(obj)
        obj.parent = None
        obj.matrix_world = matrix
        obj.name = 'Pi CAD ' + obj.data.name.split(TAG)[0]
        obj['source'] = f'drive-by-wire-cad.glb (SHA-256 {GLB_SHA256[:12]}…), RPi4ModelB STEP'
    for _ in range(3):
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT), compress=True)
    print('PI ASSET', OUT, len(baked), 'parts; PCB centre', tuple(round(v, 5) for v in centre))


if __name__ == '__main__':
    main()
