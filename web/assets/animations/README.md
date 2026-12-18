# Bundled animations

`catalog.json` is connected to the application's library and `/assets/animations/` routes. Its `animations` list is currently empty. **Before distribution, prepare a licensed default set; no media are included yet.**

Add files in this directory or its subdirectories and entries in the `animations` list. Each entry requires nonempty `id`, `name`, `file`, `author`, `license` and `source` fields. Use a stable ID beginning with `builtin-`, followed by up to 56 lowercase ASCII letters, digits, hyphens or underscores; the first suffix character must be a letter or digit. `file` is a relative path using forward slashes. External paths, parent traversal and symlinks outside the directory are rejected. Only catalog-listed files and the catalog itself are served.

Supported files: self-contained VRMA 1.0 up to 10 MiB. Catalogs support up to 200 entries and 1 MiB of JSON. Adding entries requires no code changes.

Optional `rules` provide the same `description`, `repeatCount`, `heightOffsetCm` and `danceBpm` fields as uploaded animations. Playback metadata is read from the VRMA file. Bundled animations appear among built-in animations and can be assigned to events or emoji and downloaded. Upload a copy to edit its properties.

Bundled entries are read-only, offered alongside user uploads and protected from modification or deletion through the application. They are never copied into the writable user catalog. Existing user uploads, edits and explicit empty user libraries are preserved; empty distribution catalogs add nothing.

Before including assets in a distribution, verify provenance, redistribution and modification permissions, usage restrictions and attribution. Keep required notices with the assets. Catalog metadata alone does not establish completed license review. The remaining content and licensing work is recorded in `FUTURE_WORK.md`.
