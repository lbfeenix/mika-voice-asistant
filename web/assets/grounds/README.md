# Bundled pedestals

`catalog.json` controls the preset GLB models offered under **Custom pedestal**, alongside user uploads. The `grounds` list is currently empty, like the default background and animation catalogs.

Place self-contained `.glb` files in this directory or its subdirectories. Each entry in `grounds` requires nonempty `id`, `name`, `file`, `author`, `license` and `source` fields. Use a stable ID beginning with `builtin-`, followed by up to 56 lowercase ASCII letters, digits, hyphens or underscores; the first suffix character must be a letter or digit. `file` is a relative path using forward slashes. Adding models or changing the list requires no application code changes.

Models must use binary glTF 2.0, contain mesh geometry and embed all buffers and textures. Each model may be up to 50 MiB; the catalog supports up to 200 entries and 1 MiB of JSON. External paths and parent traversal are rejected. Only catalog-listed models and `catalog.json` are served under `/assets/grounds/`.

Keep a standing surface at X=0, Z=0. The application detects its height with a downward ray and scales the largest horizontal dimension to the built-in pedestal diameter. The existing size, rotation and height offset controls also apply to bundled models; their materials and textures are preserved.

Bundled models are read-only and cannot be deleted through the application. They remain separate from user uploads and are not copied into user data or backups. An empty catalog adds no models. Keep IDs stable because saved selections refer to them.

Before distributing models, verify their provenance, redistribution and modification permissions, usage restrictions and attribution. Keep required notices alongside the files and record their author, license and source in the catalog.
