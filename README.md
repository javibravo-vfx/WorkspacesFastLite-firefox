# Workspaces Lite Fast (Firefox)

Tab workspaces for Firefox. Just that: switch between sets of tabs instantly.

Tabs from other workspaces are **hidden, not closed**, so switching is instant while pages are still loaded. No cloud service or runtime dependencies.

![Workspaces side panel](docs/screenshots/store-sidebar.png)

## Usage

| | |
|---|---|
| **Ctrl+Alt+→ / Ctrl+Alt+←** | Next / previous workspace |
| **Alt+W** | Open the workspace list |
| **Alt+Shift+W** | Show / hide the side panel |
| **1–9** / **↑↓ + Enter** | Switch workspace (inside the list) |
| Type + **Enter** | New empty workspace |
| **Save N visible tabs as new workspace** | Copies the tabs you see into a new workspace; nothing moves |
| **Right-click** a workspace (or ⋯, or its icon) | Switch, rename, duplicate, icon, color, tab actions, move, delete |
| **F2** | Rename |
| **Ctrl+D** | Duplicate (copies its tabs, unloaded until you open them) |
| Drag a workspace / **Alt+↑↓** | Reorder |
| **Del** | Delete (asks first: closes its tabs) |

- Every workspace has its own **icon and color**. The toolbar button shows the icon of the active workspace.
- **Tab actions** in the workspace menu: move all its tabs to another workspace, copy all URLs, close all tabs.
- **Side panel**: the same list, always open on the left, updating live.
- **Find tabs** by title, URL or workspace name. The **Tabs** button lists the current workspace; drag a result onto another workspace to move it, keeping its Container.
- **Backup** (⚙ → Backup): export workspaces, URLs, icons, colors and the memory setting to JSON; optionally encrypt with a password (AES-256-GCM and PBKDF2). Select which workspaces to import. Import adds workspaces, never deletes existing ones.
- **Local backups** are opt-in: three daily snapshots are stored locally in plain text. Turn the option off and clear copies if you don't want them stored. Manual encrypted exports don't save the password.
- **Undo** restores the most recently deleted workspace and its URLs in the current window during this Firefox session. It does not restore form state, history or logged-in sessions.
- **Containers** remain independent: workspaces can mix any existing Containers. Copies preserve their original Container; imports match by ID/name and skip unavailable or ambiguous Containers rather than opening in the wrong identity. No cookies are read or backed up.
- Private windows are not managed or backed up.
- Right-click a tab → **Move to workspace**.
- Pinned tabs are shown in every workspace.
- Each window can be on a different workspace.
- Survives Firefox restarts (uses Firefox's own session data; no servers, no data leaves the browser).
- Shortcuts can be changed from ⚙ → **Change shortcuts…** (or `about:addons` → ⚙ → Manage Extension Shortcuts).

The first time tabs are hidden, Firefox asks what to do: choose **Keep Tabs Hidden**.

## Memory

Hidden workspaces stay loaded for a while so jumping back and forth is instant. After that their tabs are unloaded: they keep their title and icon but release most page memory. When you come back, the active tab loads right away and the rest load when you click them. The extension only discards tabs it hid itself, and avoids audible, sharing, active, pinned or non-discardable tabs.

The delay is set in ⚙ (settings): right away, 5, 10 (default), 30 or 60 minutes, or never.

## Install

Install it from **Firefox Add-ons** (addons.mozilla.org) once Mozilla approves the listing; Firefox then keeps it updated automatically. Firefox 142+.

To try an unsigned build: `about:debugging` → This Firefox → Load Temporary Add-on… (removed when Firefox closes).

## Development

```
extension/   extension source (Manifest V3)
test/        logic test against a simulated Firefox API
```

```
node --test test/*.test.js
npx web-ext lint -s extension
npx web-ext run -s extension      # opens Firefox with the extension loaded
```

Every push to `main` runs tests + lint and builds the `.xpi`. If the version in `extension/manifest.json` has no GitHub release yet and the repo has the `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` secrets (addons.mozilla.org API keys), GitHub Actions submits it to the public listing on addons.mozilla.org (`amo-metadata.json` holds the listing text) and creates the GitHub release. Store screenshots and listing notes: [docs/amo-listing.md](docs/amo-listing.md).

The Brave port is an investigation, not a supported build. See [Brave feasibility](docs/brave-feasibility.md).

## License

MIT. See [LICENSE](LICENSE).

---

<p align="center">If this keeps your tabs in order and you'd like to support the project, buy me a coffee! ☕</p>

<p align="center">
  <a href="https://ko-fi.com/R6R51FQ52H"><img src="assets/kofi-support.svg" width="212" alt="Support me on Ko-fi"></a>
</p>
