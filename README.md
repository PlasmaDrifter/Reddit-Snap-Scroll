# Reddit Snap Scroll

**Snap partially hidden bottom posts to the top of Reddit feeds on a single downward scroll wheel tick.**

[![Firefox Add-on](https://img.shields.io/badge/Firefox-WebExtension%20MV3-FF7139?logo=firefox-browser&logoColor=white)](https://github.com/PlasmaDrifter/Reddit-Snap-Scroll)
[![Version](https://img.shields.io/badge/version-v1.0-38BDF8)](https://github.com/PlasmaDrifter/Reddit-Snap-Scroll/releases/tag/v1.0)
[![License](https://img.shields.io/badge/license-MIT-22C55E)](LICENSE)
[![Reddit](https://img.shields.io/badge/Reddit-Feeds%20Supported-FF4500?logo=reddit&logoColor=white)](https://www.reddit.com)

---

## Overview

**Reddit Snap Scroll** is a lightweight Manifest V3 WebExtension for Firefox and Zen Browser that eliminates awkward multi-tick scrolling between feed posts on Reddit.

Whenever a post is partially visible at the bottom edge of your viewport, a single downward mouse wheel tick measures the sticky header and post positions dynamically in the DOM and smoothly brings that bottom post right underneath Reddit's sticky header.

---

## Key Features

- **Dynamic Post & Header Detection**: Measures Reddit's sticky header height and post bounding boxes dynamically so snapping adapts automatically to any window size, zoom level, or layout extension (such as Reddit Enhancer).
- **Compositor Smooth by Default**: Uses Firefox/Zen's GPU-composited smooth scroll (`Compositor`) so snap glides stay responsive even during infinite-scroll DOM updates or dynamic page styling.
- **Timed & Instant Modes**: Switch between `Compositor`, `Timed` (customizable `60–600 ms` duration using an `easePulse` curve with stall protection), and `Instant`.
- **Normal Tall-Post & Upward Scrolling**:
  - Posts taller than the viewport scroll normally until the next post peeks into the bottom edge.
  - Upward scrolling (`deltaY < 0`) is always normal and cancels any active snap immediately.
- **Fast Scroll Passthrough**: Rapid multi-tick wheel spins hand off cleanly to native scrolling without interruption or hitching.
- **Smart Context Guards**:
  - Automatically pauses on post comment threads (`/comments/...`), submit/settings/chat pages, open modal dialogs, text inputs, and scrollable sidebars or menus.
  - Skips promoted ad posts by default (`Skip Promoted / Ad Posts`).
  - Preserves `Alt` (configurable bypass), `Ctrl`, `Shift`, and `Meta` wheel behaviors.
- **Broad Reddit Feed Support**: Supports modern Reddit feeds (`shreddit-feed` / `shreddit-post`), search results (`data-testid="search-post-unit"`), and Old Reddit (`#siteTable > .thing.link`).

---

## Settings Reference

| Setting | Default | Description |
| :--- | :--- | :--- |
| **Extension Toggle** | `On` | Enable or disable snapping across Reddit tabs |
| **Snap Mode** | `Compositor` | `Compositor` (GPU APZ smooth), `Timed` (custom ms), or `Instant` |
| **Snap Animation** | `480 ms` | Duration used when `Timed` mode is selected (`60–600 ms`) |
| **Gap Below Header** | `2 px` | Vertical breathing room left below Reddit's sticky top bar |
| **Bottom Peek Threshold** | `4 px` | Minimum visible height at the bottom edge before 1 tick snaps |
| **Bounce Cooldown** | `0 ms` | Optional post-snap window absorbing extra downward ticks |
| **Fast Scroll Passthrough** | `On` | Rapid wheel spins pass directly to native browser scrolling |
| **Skip Promoted / Ad Posts** | `On` | Ignores sponsored ad cards when snapping |
| **Hold Alt for Normal Scroll** | `On` | Temporarily bypass snapping while holding `Alt` |

---

## Installation

### From GitHub Releases (`.xpi` / Temporary Load)
1. Download `reddit-snap-scroll.xpi` or `reddit-snap-scroll-v1.0.zip` from [Releases](https://github.com/PlasmaDrifter/Reddit-Snap-Scroll/releases).
2. For temporary testing in Firefox or Zen Browser:
   - Open `about:debugging#/runtime/this-firefox`.
   - Click **Load Temporary Add-on...** and select `manifest.json` (or the `.zip`).
3. For builds requiring signed extensions in standard release channels, submit or install the signed AMO package (note: release `.xpi` archives built directly from source are unsigned unless signed via AMO).

### Packaging Locally
```bash
chmod +x build.sh
./build.sh
```
This builds `reddit-snap-scroll-v1.0.zip` and `reddit-snap-scroll.xpi`.

---

## Project Structure

```text
reddit-snap-scroll/
├── manifest.json
├── content.js
├── popup.html
├── popup.css
├── popup.js
├── build.sh
├── icons/
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   ├── icon-96.png
│   └── icon-128.png
├── amo-assets/
│   ├── amo-icon.svg
│   ├── amo-icon-128.png
│   ├── amo-icon-256.png
│   └── amo-icon-512.png
├── AMO_PUBLISHING.md
├── RELEASE_NOTES.md
├── LICENSE
└── README.md
```

---

## Privacy & Security

- Runs 100% locally in your browser using `browser.storage.local`.
- Zero analytics, zero telemetry, zero remote requests, and declared `"data_collection_permissions": { "required": ["none"] }`.

---

## License

MIT License. See [LICENSE](LICENSE) for details.
