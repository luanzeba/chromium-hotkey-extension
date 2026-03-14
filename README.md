# Chromium Hotkey Extension

A Manifest V3 extension that copies the active tab URL (plain or Markdown), duplicates tabs, jumps to adjacent tabs, and cycles through recently visited tabs with keyboard shortcuts.

## Default shortcuts

Chromium allows only **4 extension shortcuts per extension**. So this extension assigns defaults to the four most-used commands:

- **Copy URL**
  - macOS: `Command + Shift + C`
  - Windows/Linux: `Ctrl + Shift + C`
- **Copy URL as Markdown link**
  - macOS: `Command + Shift + M`
  - Windows/Linux: `Ctrl + Shift + M`
- **Focus tab above (vim `k`)**
  - macOS: `Command + K`
  - Windows/Linux: `Ctrl + K`
- **Focus tab below (vim `j`)**
  - macOS: `Command + J`
  - Windows/Linux: `Ctrl + J`

These commands are available but **unassigned by default** (set them in `chrome://extensions/shortcuts`):

- **Duplicate current tab**
- **Toggle/cycle recent tabs (last 10)**

> Shortcut defaults are only applied on install. If this extension was already installed, update shortcuts in `chrome://extensions/shortcuts`.
> On some Chromium builds, `Cmd/Ctrl + D` may be reserved by “Bookmark this tab/page”, and `Cmd/Ctrl + J` or `Cmd/Ctrl + K` may be reserved by browser actions, so remap them in the shortcuts page if needed.
> `Ctrl + Tab` is often browser-reserved; if your Chromium build doesn't allow assigning it, use another combination in the shortcuts page.

## Markdown behavior

- Standard pages: `[Page Title](url)`
- GitHub issue/PR pages: `[Issue/PR Title](issue/pr url)`
- GitHub code blob pages (branch/tag/commit refs): `[path/after/ref#Lx](full-url)`
  - Example (commit + line): `[app/controllers/application_controller/application_layout_features.rb#L23](https://github.com/github/github/blob/d7ae0fc0fff82fa669ca96e7737cc773ce3a3ac6/app/controllers/application_controller/application_layout_features.rb#L23)`
  - Example (master): `[app/controllers/application_controller/application_layout_features.rb](https://github.com/github/github/blob/master/app/controllers/application_controller/application_layout_features.rb)`

## Adjacent-tab behavior (vim motions)

- `Cmd/Ctrl + K` moves to the tab above (previous tab in strip order).
- `Cmd/Ctrl + J` moves to the tab below (next tab in strip order).
- Wraps around at the edges (first ↔ last tab).

## Recent-tab toggle behavior

- Tracks up to the last **10** visited tabs per window.
- First press switches to the previously visited tab.
- Repeated presses within ~2.5 seconds cycle through that recent-tab list.
- Manual tab switches reset the cycle order.

## Install (unpacked)

1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder:
   - `/Users/luan/projects/chromium-hotkey-extension`

## Configure shortcuts

1. Open `chrome://extensions/shortcuts`
2. Find **Chromium Hotkey Extension**
3. Set:
   - **Copy the current tab URL** → `Command + Shift + C`
   - **Copy the current tab as a Markdown link** → `Command + Shift + M`
   - **Duplicate the current tab** → `Command + D`
   - **Focus the tab above the current tab** → `Command + K`
   - **Focus the tab below the current tab** → `Command + J`
   - **Toggle/cycle through the last 10 visited tabs** → `Command + Shift + Y` (or `Control + Tab` if your Chromium build allows it)

## Troubleshooting

1. In `chrome://extensions`, click **Reload** on this extension.
2. Click **Service worker** → **Inspect**.
3. You should see logs starting with `[Chromium Hotkey Extension]`.
4. If shortcuts do not fire, verify they are not shown as `<unassigned>` in `chrome://extensions/shortcuts`.

## Notes

- The extension uses an offscreen document for reliable clipboard writes in MV3.
- Clicking the extension icon copies the current URL (same as `Command/Ctrl + Shift + C`).
- A green badge (`✓`) briefly appears on success.
- A red badge (`!`) briefly appears if copying fails.
