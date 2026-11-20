# Bundled avatars

Keep bundled, self-contained VRM models in this directory or its subdirectories.
`catalog.json` controls the models offered alongside user uploads. Adding a model requires no code changes.

Each entry in `avatars` has:

- `id`: a stable identifier. Keep `builtin` for the fallback model; use `builtin-<name>` for additional models, with lowercase ASCII letters, digits, hyphens or underscores.
- `file`: the relative `.vrm` path within this directory, using forward slashes. External paths and parent-directory traversal are rejected.
- `name`, `author`, `version`, `license`: nonempty display metadata. Additional provenance fields may be included.

Keep at least the `builtin` entry. Do not rename IDs after release because saved selections refer to them.
All catalog models are protected from deletion through the application. User-uploaded models stay in the user library.

The current `avatar.vrm` is the existing pixiv sample, moved without changing its contents.
Its recorded license URL comes from the previous application metadata; it is not a completed license review.
Before distribution, verify each model's provenance, embedded restrictions, redistribution and modification permissions, and required attribution. Preserve the relevant notices alongside the model.

The **Jarvis** system avatar has catalog ID `builtin-jarvis` and `renderer: "jarvis"`. It has no `file` field and uses no VRM model; its hologram is drawn by a dedicated application renderer. Name, author and license remain in the catalog as for other entries. Geographic data and its source are documented in `../jarvis/README.cs.md`. Jarvis cannot be deleted and can be selected like other avatars.
