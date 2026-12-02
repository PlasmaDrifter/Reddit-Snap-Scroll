# Firefox AMO Submission Guide - Reddit Snap Scroll v1.0

Use this reference when submitting **Reddit Snap Scroll** to the Mozilla Add-ons Developer Hub (AMO).

## 1. Package & Icons

- **Upload ZIP**: `reddit-snap-scroll-v1.0.zip`
- **Add-on ID (`manifest.json`)**: `reddit-snap-scroll-jmc@addons.mozilla.org` (if AMO reports the ID is already registered, change `browser_specific_settings.gecko.id` in `manifest.json` and rebuild the ZIP).
- **AMO Website Listing Icons** (in `amo-assets/`):
  - `amo-assets/amo-icon-128.png` (128x128 PNG — recommended AMO listing icon upload)
  - `amo-assets/amo-icon-256.png` (256x256 PNG)
  - `amo-assets/amo-icon-512.png` (512x512 PNG)
  - `amo-assets/amo-icon.svg` (scalable SVG source icon)

## 2. Store Listing Copy

### Add-on Name
`Reddit Snap Scroll`

### Summary (max 250 chars)
`Snap partially hidden bottom posts to the top of Reddit feeds on a single downward wheel tick, using smooth browser compositor scrolling with configurable thresholds and zero tracking.`

### Description
```markdown
Reddit Snap Scroll makes browsing long Reddit feeds effortless by aligning partially cut-off posts cleanly to the top of your screen.

When scrolling down a Reddit feed and the next post is peeking into the bottom of the viewport, a single downward mouse wheel tick brings that post cleanly right underneath Reddit's sticky header.

Key Features:
- Dynamic Post & Header Detection: Measures sticky header height and post card positions directly in the DOM so it adapts to window sizes, zoom levels, and layout customizations.
- Smooth Compositor Scrolling: Defaults to Firefox's GPU-composited smooth scroll (`Compositor`), with optional `Timed` (`480 ms` default, adjustable) and `Instant` modes.
- Normal Tall-Post & Upward Scrolling: Tall posts scroll normally until the next post peeks into view. Scrolling up is always normal and cancels any active snap.
- Fast Scroll Passthrough: Spinning the wheel rapidly hands off directly to native scrolling without interruption.
- Smart Context Awareness: Automatically stays paused on `/comments/` threads, modal dialogs, text inputs, and sidebars, and skips promoted ad posts by default.
- Privacy First: Runs 100% locally in your browser using `storage.local` only. No analytics, tracking, or external requests.
```

## 3. Permission Justifications (for AMO Reviewers)

- **`storage`**: Used solely to store the user's local extension preferences (snap mode, animation duration, header gap, bottom peek threshold, cooldown, and filter/override toggles) in `browser.storage.local`.
- **`activeTab`**: Used only when the user opens the toolbar popup to display whether the active tab is a Reddit feed, a `/comments/` page, or a non-Reddit tab.
- **Content script match (`*://*.reddit.com/*`, `*://reddit.com/*`)**: Required so the content script can listen to wheel events on Reddit feed pages and measure feed post positions to align partially visible bottom posts cleanly below the header.
- **Data Collection**: Declared `"data_collection_permissions": { "required": ["none"] }` in `manifest.json`. No user data is collected or transmitted.

## 4. Recommended AMO Screenshots (1280x800 or 640x400)

1. A Reddit feed showing a partially visible post at the bottom edge before snapping.
2. The toolbar popup open over a Reddit tab showing the `Compositor` / `Timed` / `Instant` selector and threshold controls.
