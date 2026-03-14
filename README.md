# Chromium Hotkey Extension

I wanted Arc-style keyboard workflows in Chromium, so I built this extension.

It gives me fast URL copy, Markdown links, vim-style tab movement (`j`/`k`), duplicate tab, and recent-tab cycling.

## What this extension can do

- Copy current URL
- Copy current URL as Markdown
- Focus tab above (`k`) / below (`j`)
- Duplicate current tab
- Toggle/cycle through the last 10 visited tabs (MRU)

## Shortcut defaults (and Chromium's 4-shortcut limit)

Chromium only allows **4 default shortcuts** (`suggested_key`) per extension.

So the defaults are:

- **Copy URL**
  - macOS: `Command + Shift + C`
  - Windows/Linux: `Ctrl + Shift + C`
- **Copy URL as Markdown**
  - macOS: `Command + Shift + M`
  - Windows/Linux: `Ctrl + Shift + M`
- **Focus tab above (vim `k`)**
  - macOS: `Command + K`
  - Windows/Linux: `Ctrl + K`
- **Focus tab below (vim `j`)**
  - macOS: `Command + J`
  - Windows/Linux: `Ctrl + J`

These are available, but unassigned by default (set them in `chrome://extensions/shortcuts`):

- **Duplicate current tab**
- **Toggle/cycle recent tabs (last 10)**

## Markdown output rules

- Normal pages: `[Page Title](url)`
- GitHub issue/PR pages: `[Issue/PR Title](issue/pr url)`
- GitHub blob pages (branch/tag/commit refs): `[path/after/ref#Lx](full-url)`

Examples:

- `[app/controllers/application_controller/application_layout_features.rb#L23](https://github.com/github/github/blob/d7ae0fc0fff82fa669ca96e7737cc773ce3a3ac6/app/controllers/application_controller/application_layout_features.rb#L23)`
- `[app/controllers/application_controller/application_layout_features.rb](https://github.com/github/github/blob/master/app/controllers/application_controller/application_layout_features.rb)`

## Tab behavior details

### Adjacent tab navigation (`j` / `k`)

- `Cmd/Ctrl + K` goes to the tab above (previous in strip order)
- `Cmd/Ctrl + J` goes to the tab below (next in strip order)
- Wraps at edges (first ↔ last)

### Recent-tab toggle (MRU, last 10)

- Tracks up to 10 recently visited tabs per window
- First press goes to the previously visited tab
- Keep pressing within ~2.5s to continue cycling through the same MRU list
- Manual tab switches reset the MRU cycle

## Install (unpacked)

1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this repo folder

## Configure shortcuts

1. Open `chrome://extensions/shortcuts`
2. Find **Chromium Hotkey Extension**
3. Assign shortcuts you want

Suggested setup (macOS):

- Copy URL → `Command + Shift + C`
- Copy URL as Markdown → `Command + Shift + M`
- Focus tab above → `Command + K`
- Focus tab below → `Command + J`
- Duplicate tab → `Command + D`
- Toggle recent tabs → `Command + Shift + Y` (or `Control + Tab` if Chromium allows it)

## Known Chromium quirks

- `Cmd/Ctrl + D` can conflict with bookmark actions
- `Cmd/Ctrl + J` and `Cmd/Ctrl + K` can conflict with built-in browser actions
- `Ctrl + Tab` is often browser-reserved

If something conflicts, remap in `chrome://extensions/shortcuts`.

## Debugging

1. Open `chrome://extensions`
2. Click **Service worker** → **Inspect**
3. Look for logs prefixed with `[Chromium Hotkey Extension]`

## Pre-publish QA checklist

Before cutting a release, I run this quick checklist:

- [ ] Fresh load from `chrome://extensions` (remove and re-add unpacked)
- [ ] `Cmd/Ctrl + Shift + C` copies raw URL
- [ ] `Cmd/Ctrl + Shift + M` copies Markdown URL
- [ ] GitHub issue/PR link title formatting looks right
- [ ] GitHub blob link formatting looks right (including `#Lx` anchors)
- [ ] `Cmd/Ctrl + J` and `Cmd/Ctrl + K` move between tabs correctly (with wraparound)
- [ ] Duplicate-tab and recent-tab commands work once assigned in `chrome://extensions/shortcuts`
- [ ] Recent-tab MRU behavior feels correct (first press previous tab, then cycle)
- [ ] No service worker runtime errors while exercising all commands
- [ ] Confirm only 4 commands declare `suggested_key` in manifest

## Permissions used

- `tabs`: read current tab metadata and switch/duplicate tabs
- `offscreen`: host clipboard write logic in MV3
- `clipboardWrite`: write copied values to clipboard

## Release notes

- Changelog: [`CHANGELOG.md`](./CHANGELOG.md)
- Publishing metadata and suggested GitHub description/topics: [`PUBLISHING.md`](./PUBLISHING.md)

## Notes

- Clicking the extension icon copies the current URL (same action as the copy URL command)
- Success shows a temporary green badge (`✓`)
- Failures show a temporary red badge (`!`)
