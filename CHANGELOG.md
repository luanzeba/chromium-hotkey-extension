# Changelog

All notable changes to this project are documented in this file.

## [1.6.0] - 2026-03-14

### Added
- URL copy hotkey (`copy-current-url`) with default `Cmd/Ctrl + Shift + C`
- Markdown URL copy hotkey (`copy-current-url-markdown`) with default `Cmd/Ctrl + Shift + M`
- Duplicate tab command (`duplicate-current-tab`)
- Vim-style adjacent tab navigation:
  - `focus-tab-up` (`Cmd/Ctrl + K`)
  - `focus-tab-down` (`Cmd/Ctrl + J`)
- Recent-tab MRU toggle command (`toggle-recent-tab`) that tracks the last 10 visited tabs per window

### Changed
- Renamed project/extension to **Chromium Hotkey Extension**
- Improved clipboard reliability in MV3 using offscreen document + fallback copy path
- GitHub Markdown title parsing now supports:
  - issue/PR links (`[Issue/PR Title](url)`)
  - blob links using path-after-ref titles (including line anchors)
- Command routing and logging were refactored for readability and easier maintenance

### Notes
- Chromium enforces a maximum of 4 `suggested_key` defaults per extension.
- Commands beyond that limit are still available and can be assigned in `chrome://extensions/shortcuts`.
