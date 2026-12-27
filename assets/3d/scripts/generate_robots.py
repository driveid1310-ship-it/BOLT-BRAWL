"""
BOLT BRAWL — Blender Python Asset Generator (Development Tool)
Run via: blender --background --python assets/3d/scripts/generate_robots.py
Creates .blend source files in assets/3d/source/ and exports optimized .glb files
into assets/3d/models/robots/ matching the exact node naming conventions.
"""
import math
import os
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SOURCE_DIR = os.path.join(ROOT, "source")
MODELS_DIR = os.path.join(ROOT, "models", "robots")
os.makedirs(SOURCE_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_metal_mat(name, base_color, metallic=0.85, roughness=0.35):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def export_robot(robot_name):
    blend_path = os.path.join(SOURCE_DIR, f"robot_{robot_name}.blend")
    glb_path = os.path.join(MODELS_DIR, f"robot_{robot_name}_base.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
    )


def build_spinner():
    clear_scene()
    steel = make_metal_mat("mat_armor_gunmetal", (0.15, 0.19, 0.25), 0.85, 0.35)
    orange = make_metal_mat("mat_accent_orange", (1.0, 0.48, 0.0), 0.7, 0.28)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.24, depth=0.14, location=(0, 0, 0.09))
    chassis = bpy.context.active_object
    chassis.name = "part_chassis"
    chassis.data.materials.append(steel)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.41, depth=0.03, location=(0, 0, 0.09))
    blade = bpy.context.active_object
    blade.name = "part_sawblade"
    blade.data.materials.append(orange)
    export_robot("spinner")


def build_flipper():
    clear_scene()
    steel = make_metal_mat("mat_armor_gunmetal", (0.14, 0.18, 0.24), 0.88, 0.32)
    cyan = make_metal_mat("mat_accent_cyan", (0.0, 0.9, 1.0), 0.75, 0.25)
    bpy.ops.mesh.primitive_cube_add(size=0.46, location=(0, 0, 0.10))
    chassis = bpy.context.active_object
    chassis.name = "part_chassis"
    chassis.scale = (1.15, 0.95, 0.38)
    chassis.data.materials.append(steel)

    bpy.ops.mesh.primitive_cube_add(size=0.35, location=(0.24, 0, 0.07))
    wedge = bpy.context.active_object
    wedge.name = "part_wedge_arm"
    wedge.scale = (0.7, 1.0, 0.25)
    wedge.data.materials.append(cyan)
    export_robot("flipper")


def build_shooter():
    clear_scene()
    steel = make_metal_mat("mat_armor_gunmetal", (0.16, 0.20, 0.26), 0.85, 0.34)
    lime = make_metal_mat("mat_accent_lime", (0.64, 0.9, 0.21), 0.8, 0.22)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.22, depth=0.12, location=(0, 0, 0.08))
    chassis = bpy.context.active_object
    chassis.name = "part_chassis"
    chassis.data.materials.append(steel)

    bpy.ops.mesh.primitive_cube_add(size=0.22, location=(0.06, 0, 0.18))
    turret = bpy.context.active_object
    turret.name = "part_rail_turret"
    turret.scale = (1.4, 0.7, 0.45)
    turret.data.materials.append(lime)
    export_robot("shooter")


if __name__ == "__main__":
    build_spinner()
    build_flipper()
    build_shooter()
    print("[BOLT BRAWL] Exported 3 Blender robot GLBs to", MODELS_DIR)
