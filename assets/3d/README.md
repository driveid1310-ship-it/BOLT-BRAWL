# BOLT BRAWL — 3D Asset Preparation Guide (Blender + Three.js)

> **Status:** Preparation only. The current game renders in 2D HTML5 Canvas; Three.js 3D conversion has not been implemented yet.

---

## 1. Blender Installation

1. Download **Blender LTS** (4.2+ recommended) from [blender.org/download](https://www.blender.org/download/).
2. Install with default settings; the built-in **glTF 2.0 (`.glb` / `.gltf`)** exporter is included out of the box.
3. Optional: Enable `Edit > Preferences > Add-ons` and verify **Import-Export: glTF 2.0 format** is active.

---

## 2. Intended GLB Asset Workflow

1. **Authoring**: Create source `.blend` files inside `assets/3d/source/`. Never commit `.blend1` auto-backup files (ignored by `.gitignore`).
2. **Coordinate & Scale Alignment**:
   - Use **+Y Up** on export (Blender's glTF exporter converts Z-up to Y-up automatically when `+Y Up` is checked).
   - Face robots toward **+X** (or align with `angle = 0` in Three.js) and center chassis pivots at `(0, 0, 0)` on the ground plane (`Y = 0`).
   - Match bounding radii to `shared/config.ts` (`spinner: 26`, `flipper: 28`, `shooter: 24` scaled to world units, e.g. `100 px = 1.0 m`).
3. **Export Settings (`File > Export > glTF 2.0 (.glb)`)**:
   - Format: `glTF Binary (.glb)`
   - Include: `Selected Objects`, `Custom Properties` (optional)
   - Transform: `+Y Up` enabled
   - Mesh: `Apply Modifiers`, `UVs`, `Normals`, `Tangents`
   - Compression: Enable Draco compression (or optimize post-export with `gltf-transform`)
4. **Runtime Loading**: Exported `.glb` files are placed in `assets/3d/models/` (and served/bundled via Vite for Three.js `GLTFLoader`).

---

## 3. Asset Folder Structure

```text
assets/3d/
├── README.md                 # This workflow & convention guide
├── source/                   # Working .blend source files
├── models/
│   ├── robots/               # Exported robot .glb models
│   ├── arenas/               # Modular arena floors, walls & bunkers (.glb)
│   └── props/                # Hazards, kinetic bumpers & projectiles (.glb)
└── textures/                 # Shared PBR maps, decals & trim sheets
```

---

## 4. Naming Conventions

Use lowercase `snake_case` with category prefixes:
- **Robots**: `robot_<type>_<variant>.glb` (e.g., `robot_spinner_base.glb`, `robot_flipper_base.glb`, `robot_shooter_base.glb`)
- **Weapons / Moving Parts** (named nodes inside GLB for runtime animation):
  - `part_chassis`, `part_treads_l`, `part_treads_r`
  - `part_sawblade` (Vortex Spinner)
  - `part_wedge_arm` (Hydra Flipper)
  - `part_rail_turret`, `part_rail_barrel` (Rail-MK4 Shooter)
- **Arenas & Props**: `arena_<id>.glb`, `prop_bumper_kinetic.glb`, `prop_hazard_grinder.glb`, `prop_hazard_plasma.glb`
- **Materials**: `mat_<surface>_<finish>` (e.g., `mat_armor_gunmetal`, `mat_weapon_plasma`)

---

## 5. Model Optimization Guidelines

- **Triangle Budgets**:
  - Robot chassis + weapon: `3,000 – 8,000` triangles max per robot.
  - Arena props (bumpers, hazards, wall segments): `300 – 1,500` triangles each.
- **Draw Calls & Materials**:
  - Combine static parts into 1–3 meshes per robot; keep only animated weapon/tread nodes separate.
  - Target `<= 4` materials per robot; use PBR `Principled BSDF` (Base Color, Metallic, Roughness, Emissive).
- **Textures**:
  - Power-of-two dimensions (`512x512` or `1024x1024` max for props/robots).
  - Pack ORM (Occlusion / Roughness / Metallic) maps where possible.
- **Transforms**:
  - Always `Ctrl+A > Apply All Transforms` (Location, Rotation, Scale) before exporting `.glb`.

---

## 6. Planned 3D Implementation Scopes (Not Yet Implemented)

1. Three.js foundation and Blender asset integration.
2. Robot models, weapons, materials and animations.
3. 3D arenas, lighting, camera and combat effects.
4. Multiplayer compatibility, optimization, QA and documentation.
