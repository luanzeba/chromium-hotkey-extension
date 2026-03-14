# Copy URL Hotkeys (Chromium Extension)

A Manifest V3 extension that copies the active tab URL (plain or Markdown) and duplicates tabs with keyboard shortcuts.

## Default shortcuts

- **Copy URL**
  - macOS: `Command + Shift + C`
  - Windows/Linux: `Ctrl + Shift + C`
- **Copy URL as Markdown link**
  - macOS: `Command + Shift + M`
  - Windows/Linux: `Ctrl + Shift + M`
- **Duplicate current tab**
  - macOS: `Command + Shift + D`
  - Windows/Linux: `Ctrl + Shift + D`

> Shortcut defaults are only applied on install. If this extension was already installed, update shortcuts in `chrome://extensions/shortcuts`.
> On some Chromium builds, `Cmd/Ctrl + Shift + D` may be reserved by “Bookmark all tabs”, so remap it in the shortcuts page if needed.

## Markdown behavior

- Standard pages: `[Page Title](url)`
- GitHub issue/PR pages: `[Issue/PR Title](issue/pr url)`
- GitHub code blob pages (branch/tag/commit refs): `[path/after/ref#Lx](full-url)`
  - Example (commit + line): `[app/controllers/application_controller/application_layout_features.rb#L23](https://github.com/github/github/blob/d7ae0fc0fff82fa669ca96e7737cc773ce3a3ac6/app/controllers/application_controller/application_layout_features.rb#L23)`
  - Example (master): `[app/controllers/application_controller/application_layout_features.rb](https://github.com/github/github/blob/master/app/controllers/application_controller/application_layout_features.rb)`

## Install (unpacked)

1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder:
   - `/Users/luan/projects/chromium-copy-url-hotkey-extension`

## Configure shortcuts

1. Open `chrome://extensions/shortcuts`
2. Find **Copy URL Hotkeys**
3. Set:
   - **Copy the current tab URL** → `Command + Shift + C`
   - **Copy the current tab as a Markdown link** → `Command + Shift + M`
   - **Duplicate the current tab** → `Command + Shift + D`

## Troubleshooting

1. In `chrome://extensions`, click **Reload** on this extension.
2. Click **Service worker** → **Inspect**.
3. You should see logs starting with `[Copy URL Hotkeys]`.
4. If shortcuts do not fire, verify they are not shown as `<unassigned>` in `chrome://extensions/shortcuts`.

## Notes

- The extension uses an offscreen document for reliable clipboard writes in MV3.
- Clicking the extension icon copies the current URL (same as `Command/Ctrl + Shift + C`).
- A green badge (`✓`) briefly appears on success.
- A red badge (`!`) briefly appears if copying fails.
