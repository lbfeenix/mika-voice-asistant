# Picture frame assets

Each frame has its own numbered directory, such as `01/`, `02/` or `03/`.
Place these two images in each directory:

- `corner.png`: the top-left corner, with the frame continuing right and down. The other corners will be rotated copies.
- `side.png`: a repeatable horizontal section of the top edge, with the outside of the frame at the top and the picture opening at the bottom. The other edges will be rotated copies.

Use PNG with transparency. A square corner is recommended. For a simple consistent layout, use the same native pixel size for the corner width, corner height and side height; the side can have any width. For example, a 128 × 128 corner and a 256 × 128 side. Avoid extra transparent padding outside the frame.

The left and right ends of `side.png` must tile seamlessly. The right and bottom ends of `corner.png` must meet the corresponding straight sections without visible seams. Preserve matching scale, color and ornament alignment. The inner opening can contain transparent pixels.

Keep the source assets at sufficient resolution for the intended frame thickness. Rotating the assets also rotates painted highlights and shadows, so prefer lighting that works on every edge.

The `01/` directory contains the first pair. These files are bundled application assets, not user uploads. The Picture frame selector offers No frame and entries from `catalog.json`. To add a frame, create another directory and add a catalog entry: `id`, `name`, `corner` and `side` paths, displayed corner size `cornerSize`, source corner size `sourceUnit`, and side image dimensions `sideSize`. These sizes set the shared scale of corners and edges; transparent space below an edge is clipped by the part height. Changing the frame list requires no code changes.

The frame is a separate layer above the scene that does not intercept mouse input. It extends beyond the avatar view by the current `main` padding, 24 px above and below and 32 px on either side on desktop; it does not enlarge the 3D canvas itself.
