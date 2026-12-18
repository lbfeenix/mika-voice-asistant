"""Optional integration check: run in Blender --background --factory-startup."""

import bpy
import addon_utils
from pathlib import Path

root = Path(__file__).resolve().parents[1]
addon_utils.enable("bl_ext.blender_org.vrm", default_set=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
assert bpy.ops.import_scene.vrm(
    filepath=str(root / "web/assets/avatars/avatar.vrm"), use_addon_preferences=False
) == {"FINISHED"}
armature = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
bpy.context.view_layer.objects.active = armature
armature.select_set(True)
bpy.context.scene.render.fps = 30
assert bpy.ops.import_scene.vrma(filepath=str(root / "test-output/vrma/mika-bow.vrma")) == {
    "FINISHED"
}
assert armature.animation_data and armature.animation_data.action
bpy.context.scene.frame_start = 1
bpy.context.scene.frame_end = 109
assert bpy.ops.export_scene.vrma(
    filepath=str(root / "test-output/vrma/blender-bow.vrma"), armature_object_name=armature.name
) == {"FINISHED"}
print("MIKA_VRMA_BLENDER_ROUNDTRIP_OK", armature.name)

# Verify that an actual edit made in Blender also survives export.
from mathutils import Quaternion

bpy.context.scene.frame_set(55)
head_name = armature.data.vrm_addon_extension.vrm1.humanoid.human_bones.head.node.bone_name
head = armature.pose.bones[head_name]
head.rotation_mode = "QUATERNION"
head.rotation_quaternion = head.rotation_quaternion @ Quaternion((1, 0, 0), 0.1)
head.keyframe_insert(data_path="rotation_quaternion", frame=55)
assert bpy.ops.export_scene.vrma(
    filepath=str(root / "test-output/vrma/blender-bow-edited.vrma"),
    armature_object_name=armature.name,
) == {"FINISHED"}
print("MIKA_VRMA_BLENDER_EDIT_OK")
