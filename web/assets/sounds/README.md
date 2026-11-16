# Bundled sounds

`catalog.json` is connected to the application's library and `/assets/sounds/` routes. Its `sounds` list is currently empty. **Before distribution, prepare a licensed default set; no media are included yet.**

Add files in this directory or its subdirectories and entries in the `sounds` list. Each entry requires nonempty `id`, `name`, `file`, `author`, `license` and `source` fields. Use a stable ID beginning with `builtin-`, followed by up to 56 lowercase ASCII letters, digits, hyphens or underscores; the first suffix character must be a letter or digit. `file` is a relative path using forward slashes. External paths, parent traversal and symlinks outside the directory are rejected. Only catalog-listed files and the catalog itself are served.

Supported files: mono 16-bit PCM WAV, 16–48 kHz, up to 30 seconds and 4 MiB. Catalogs support up to 200 entries and 1 MiB of JSON. Adding entries requires no code changes.

Sound entries also require `group` (a stable `builtin-…` group ID), `labels` (a nonempty object with `en` and/or `cs` group names) and `gender` (`feminine` or `masculine`). Variants share a group ID and identical labels. Originals are immediately playable; missing voice conversions use the existing preparation queue and user cache. Catalog/source changes invalidate outdated conversions and in-flight publication.

Bundled entries are read-only, offered alongside user uploads and protected from modification or deletion through the application. They are never copied into the writable user catalog. Existing user uploads, edits and explicit empty user libraries are preserved; empty distribution catalogs add nothing.

Before including assets in a distribution, verify provenance, redistribution and modification permissions, usage restrictions and attribution. Keep required notices with the assets. Catalog metadata alone does not establish completed license review. The remaining content and licensing work is recorded in `FUTURE_WORK.md`.
