# Publishing Notes

## Suggested GitHub repository description

Arc-style hotkeys for Chromium: copy URL/Markdown, vim tab navigation, duplicate tab, and recent-tab MRU switching.

## Suggested GitHub topics

- chromium-extension
- browser-extension
- keyboard-shortcuts
- productivity
- vim
- tabs
- markdown

## Suggested first release title

v1.6.0 — Arc-style hotkeys for Chromium

## Suggested first release notes

This release brings a keyboard-first workflow to Chromium:

- Copy current URL (`Cmd/Ctrl + Shift + C`)
- Copy current URL as Markdown (`Cmd/Ctrl + Shift + M`)
- Move between adjacent tabs with vim motions (`Cmd/Ctrl + J`, `Cmd/Ctrl + K`)
- Duplicate current tab (assign in shortcuts page)
- Toggle/cycle through last 10 visited tabs (assign in shortcuts page)

It also includes:

- Better clipboard reliability for MV3/offscreen contexts
- Better GitHub Markdown link title extraction for issues/PRs and blob URLs
- Cleaner internal command routing and logging

## Optional `gh` commands once the repo exists

```bash
# Set repository description
# Replace <owner>/<repo>
gh repo edit <owner>/<repo> --description "Arc-style hotkeys for Chromium: copy URL/Markdown, vim tab navigation, duplicate tab, and recent-tab MRU switching."

# Add topics (run multiple times or script)
gh repo edit <owner>/<repo> --add-topic chromium-extension

gh repo edit <owner>/<repo> --add-topic browser-extension

gh repo edit <owner>/<repo> --add-topic keyboard-shortcuts

gh repo edit <owner>/<repo> --add-topic productivity

gh repo edit <owner>/<repo> --add-topic vim

gh repo edit <owner>/<repo> --add-topic tabs

gh repo edit <owner>/<repo> --add-topic markdown
```
