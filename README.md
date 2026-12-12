# Workspaces Lite Fast (Firefox)

Tab workspaces for Firefox. Just that: switch between sets of tabs instantly.

Tabs from other workspaces are **hidden, never closed**, so switching is instant and nothing reloads.

## Usage

| | |
|---|---|
| **Alt+W** | Open the workspace list |
| **1–9** / **↑↓ + Enter** | Switch workspace |
| Type + **Enter** | New empty workspace |
| Type + **Shift+Enter** | New workspace from the visible tabs (they move into it) |
| **Right-click** a workspace | Switch, rename, duplicate, color, move up/down, delete |
| **F2** / double-click | Rename |
| **Ctrl+D** | Duplicate (copies its tabs, unloaded until you click them) |
| **Alt+↑↓** | Reorder |
| **Del** | Delete (asks first: closes its tabs) |
| **Alt+PageDown / Alt+PageUp** | Next / previous workspace without opening the list |

- Right-click a tab → **Move to workspace**.
- Pinned tabs are shown in every workspace.
- Each window can be on a different workspace.
- Survives Firefox restarts (uses Firefox's own session data; no servers, no data leaves the browser).
- Shortcuts can be changed in `about:addons` → ⚙ → Manage Extension Shortcuts.

The first time tabs are hidden, Firefox asks what to do: choose **Keep Tabs Hidden**.

## Memory

Hidden workspaces stay loaded for a while so jumping back and forth is instant. After that their tabs are unloaded: they keep their title and icon but use no memory. When you come back, the active tab loads right away and the rest load when you click them. Tabs playing audio are never unloaded.

The delay is set at the bottom of the popup: right away, 5, 10 (default), 30 or 60 minutes, or never.

## Install

Download the `.xpi` from [Releases](../../releases) and drag it onto Firefox (Firefox 142+).

To try an unsigned build: `about:debugging` → This Firefox → Load Temporary Add-on… (removed when Firefox closes).

## Development

```
extension/   extension source (Manifest V3)
test/        logic test against a simulated Firefox API
```

```
node test/sim.test.js
npx web-ext lint -s extension
npx web-ext run -s extension      # opens Firefox with the extension loaded
```

Every push to `main` runs tests + lint and builds the `.xpi`. If the version in `extension/manifest.json` has no release yet and the repo has the `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` secrets (addons.mozilla.org API keys), GitHub Actions gets it signed by Mozilla (unlisted channel, not listed in the store) and publishes the release.
