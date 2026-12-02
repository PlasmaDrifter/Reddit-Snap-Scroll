# Release Notes - Reddit Snap Scroll v1.0

Initial public release of Reddit Snap Scroll (`v1.0`) for Firefox and Zen Browser.

## Highlights

- **Bottom-Post Snap Scrolling**: On Reddit feeds, a single downward mouse wheel tick detects any post partially peeking at the bottom edge of the viewport and smoothly brings its top cleanly below the sticky top bar.
- **GPU-Composited Smooth Mode (Default)**: Uses Firefox's native compositor smooth scroll (`Compositor` mode) so snap glides stay responsive even during heavy infinite-scroll DOM updates or dynamic page styling.
- **Additional Modes**: Includes `Timed` mode (custom duration with `easePulse` smoothing and stall protection) and `Instant` mode.
- **Normal Reading & Upward Scrolling**:
  - Tall posts that still extend below the bottom of the screen scroll normally until the next post enters view.
  - Upward scrolling (`deltaY < 0`) is always normal and cancels any active snap immediately.
  - `Fast Scroll Passthrough` hands rapid multi-tick wheel spins directly to native scrolling.
- **Smart Context Guards**:
  - Pauses automatically on post comment threads (`/comments/...`), submission/settings/chat pages, open modal dialogs, and inside scrollable sidebars or menus.
  - Skips promoted/ad cards by default and preserves `Alt` (configurable), `Ctrl`, `Shift`, and `Meta` wheel behaviors.
- **Zero Data Collection**: Runs entirely client-side with local extension storage (`storage.local`) and no network requests or telemetry.

## Default Configuration

- **Snap Mode**: `Compositor` (`native`)
- **Timed Snap Duration**: `480 ms`
- **Gap Below Header**: `2 px`
- **Bottom Peek Threshold**: `4 px`
- **Bounce Cooldown**: `0 ms`
- **Fast Scroll Passthrough**: Enabled
- **Skip Promoted / Ad Posts**: Enabled
- **Hold Alt for Normal Scroll**: Enabled
