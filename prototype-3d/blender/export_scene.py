"""Create editable Blender assets and export the matching glTF model library."""
import pathlib
import sys

import bpy

sys.dont_write_bytecode = True
source = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(source))

from bikes import build_fat_boy, build_xr100
from riders import build_john, build_t800
from truck import build_entry_truck, build_truck

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
roots = []
full = '--' in sys.argv and 'full' in sys.argv[sys.argv.index('--') + 1:]
models = [
    ("Honda XR100R", build_xr100, -5.5),
    ("Harley-Davidson Fat Boy", build_fat_boy, -2.8),
    ("John", build_john, 2.7),
    ("T-800", build_t800, 4.6),
    ("Road Ranger", build_truck, 8),
]
if full:
    models.append(('Road Ranger intact', build_entry_truck, 13))
for title, builder, x in models:
    before = set(bpy.data.objects)
    root = builder()
    collection = bpy.data.collections.new(title)
    scene.collection.children.link(collection)
    for model in set(bpy.data.objects) - before:
        for previous in tuple(model.users_collection):
            previous.objects.unlink(model)
        collection.objects.link(model)
    roots.append((root, x))

out = source.parent / "assets"
out.mkdir(exist_ok=True)
name = "pursuit" if full else "rescue"
bpy.ops.export_scene.gltf(
    filepath=str(out / (name + ".glb")),
    export_format="GLB",
    export_yup=True,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
)

for root, x in roots:
    root.location.x = x
scene.unit_settings.system = "METRIC"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out / (name + ".blend")), compress=True)
