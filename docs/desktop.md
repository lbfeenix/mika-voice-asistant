# Desktop app

[Documentation index](../README.md)

## Desktop prototype: companion on the desktop

**Working development variant confirmed by the user on November 19, 2026.** After
joint testing and subsequent fixes, the user confirmed that the desktop companion
works as expected. This variant remains the basis for further development; controls
still need refinement. Confirmation of everyday use does not complete distribution
packaging or comprehensive validation of devices, monitors and prolonged operation.

**Current direction agreed on November 19, 2026:** prioritize everyday use, GUI and
control refinement, and especially the entire settings experience. Further expansion,
including desktop window and icon awareness, remains deferred; FUTURE_WORK.md records the ideas.

The first Windows development version uses [Electron](https://www.electronjs.org/) and the existing Python backend. In a prepared
checkout, run `npm ci` and `npm run setup:desktop` once, then `start-desktop.cmd` or `npm run desktop`.
The `start-desktop.cmd` launcher hands startup to the windowed Python executable and exits immediately; a console may flash briefly. Mika keeps running independently. Launcher errors appear in a dialog, and desktop process output is saved to `logs/desktop-launcher.log`. The `npm run desktop` command retains its terminal for development diagnostics.
The separate `setup:desktop` step downloads the pinned Electron runtime. A Python environment
prepared using the regular installation procedure is still required; this is not yet a clean-machine installer.
Close the regular browser Mika and its server first to avoid running two assistants against the
same data. Desktop mode uses the existing settings, history, models and custom assets; its embedded
browser profile and device permissions are separate. The desktop wrapper supports named
microphone, camera and audio output lists for the main local application page. After updating
the desktop permission checks, completely quit and restart the application. When the desktop wrapper
was selected, the [pywebview](https://pywebview.flowrl.com/) documentation did not list support for transparent windows on Windows.

Run `node scripts/check_desktop_media.cjs` to check permissions in actual Electron: it uses a
synthetic microphone and camera to verify device lists and opening and releasing both stream types.
The `--legacy` option reproduces the original device-list denial. The `--hardware-list` option
only counts actual devices without opening a microphone or camera stream; saved diagnostic
output belongs in `logs/`. The development check listed 8 microphone inputs, 2 cameras and 10 audio outputs.

- The **Desktop companion** icon in the title bar switches the same window to a transparent
  companion. **Open main window** restores the complete interface. The page, conversation and voice tasks continue while switching.
- A spoken or typed request to open a visualization expands the companion window into the main
  workspace with a small avatar or Jarvis. Closing the last view restores companion mode and
  its position. Both modes share speech and conversation.
- Drag the left side of the title bar, which shows the active avatar icon and Mika's name, to
  move the window. In companion mode, the pin keeps the window above others. The pointer icon
  toggles click-through outside the character geometry and controls.
  Transparent texture areas inside the geometry may still capture clicks. Character double-clicks
  remain available. With Clicks enabled, the camera is locked. Disabling Clicks unlocks the same
  controls as the main window: left drag orbits, right drag pans and the wheel zooms. Toggling
  Clicks does not itself reset the view; the initial companion framing is full-body.
- The native window and tray icons use files from `web/assets/favicon`. Both update when switching between Avatar and Jarvis.
- Image backgrounds, decorative frames, floors, pedestals and the cast floor shadow are temporarily
  hidden in companion mode. Returning preserves the original settings. The status bubble and
  microphone indicator remain visible; the toolbar does not auto-hide in this prototype.
- The tray icon provides the main window, companion mode and quitting. Minimizing does not quit;
  double-click the tray icon to return. The close button quits the app and its owned backend.
- The backend uses an available local port and writes operational output to `logs/desktop.log`.
  Closing desktop requests orderly backend shutdown including voice processes. Launching the same
  desktop again activates the existing window. Its technical profile is in `.local/desktop-profile/`.

The rounded corners of the main window remain transparent when scrolling.

Both modes can be resized by dragging any window edge or corner. Custom handles preserve
transparency and remain interactive with Clicks enabled. The minimum size is 360 × 240 points
(or a smaller available work area); resizing stays within the work area of the monitor where
the drag started. Click **Maximize** beside Minimize to fill the current monitor’s work area.
The Windows taskbar stays visible on any edge. Click again to restore the previous size and
position. Switching between the main window and companion mode ends maximization.

Default dimensions and options live under `desktop` in
`config.defaults.json`; custom values belong in the matching section of `.local/config.json`.
The pin and click-through switches last until application exit and leave saved configuration intact. A theme-colored underline marks an active control. Its tooltip also gives the current state. Window
positions are retained between modes during one run and constrained to an available monitor's work area.

Multiple monitors and mixed DPI, games and prolonged voice operation require further practical
validation. Packaging, automatic updates, automatic startup and complete optional voice installation
validation remain future work. Browser startup through `start.cmd` remains available.
