<div align="center">
  <img src="assets/logo.png" width="96" alt="Workspaces Lite Fast logo">
  <h1>Workspaces Lite Fast</h1>
  <h3>Tab workspaces for Firefox</h3>
  <p><strong>Keep each project in its own set of tabs and switch instantly. Other workspaces are hidden, never closed.</strong></p>
</div>

## Install

<p align="center">
  <a href="https://addons.mozilla.org/firefox/addon/workspaces-lite-fast/"><img src="assets/get-firefox.svg" width="178" alt="Get it for Firefox"></a>
</p>

Install it from **[Firefox Add-ons](https://addons.mozilla.org/firefox/addon/workspaces-lite-fast/)**. Firefox keeps it updated automatically. Requires Firefox 142 or newer.

The first time it hides tabs, Firefox asks what to do: choose **Keep Tabs Hidden**.

![Workspaces side panel](docs/screenshots/store-sidebar.png)

## Shortcuts

| Shortcut | Action |
| :--- | :--- |
| **Ctrl+Alt+→ / Ctrl+Alt+←** | Next / previous workspace |
| **Alt+W** | Open the workspace list |
| **Alt+Shift+W** | Show / hide the side panel |
| **1–9** | Jump to a workspace (inside the list) |
| **F2 · Ctrl+D · Del** | Rename · duplicate · delete |
| **Alt+↑↓** or drag | Reorder workspaces |

Change them from ⚙ → **Change shortcuts…**

## Features

- **Instant switching.** Tabs of other workspaces are hidden, not closed, so nothing reloads when you come back.
- **Icon and color** for every workspace. The toolbar button shows the icon of the workspace you are in.
- **Side panel** with the same list, always open on the left.
- **Find any tab** by title, address or workspace name, then jump to it or drag it to another workspace.
- **Right-click a workspace** to rename, duplicate, change icon or color, move all its tabs, copy all URLs or close them.
- **Right-click a tab** → Move to workspace.
- **Save the visible tabs** as a new workspace.
- **Undo** the last deleted workspace.
- **Backups:** export and import all workspaces, optionally encrypted with a password.
- **Containers:** workspaces can mix any Firefox Containers; copies keep each tab in its Container.
- Pinned tabs stay visible in every workspace, and each window can be on a different workspace.

## Memory

Hidden workspaces stay loaded for a while so jumping back is instant. After that their tabs are unloaded: they keep their title and icon but free their memory, and load again when you open them. Tabs playing audio are never unloaded. The delay is set in ⚙: right away, 5, 10 (default), 30 or 60 minutes, or never.

## Privacy

Everything stays in your browser: no accounts, no servers, no analytics. Private windows are not managed.

## License

MIT — see [LICENSE](LICENSE). Building from source: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

---

<p align="center">If this keeps your tabs in order and you'd like to support the project, buy me a coffee! ☕</p>

<p align="center">
  <a href="https://ko-fi.com/R6R51FQ52H"><img src="assets/kofi-support.svg" width="212" alt="Support me on Ko-fi"></a>
</p>
