# Firefox Add-ons listing

The listing text (summary, description, category, license, homepage, support link) is sent automatically from [`amo-metadata.json`](../amo-metadata.json) the first time a version is submitted to the public channel.

The description uses AMO's Markdown (HTML is not supported). The same text is in [amo-description.md](amo-description.md), ready to paste.

Screenshots and the donation link are set by hand in the AMO Developer Hub → **Edit Product Page**.

## Screenshots (1280×800)

Upload in this order, with these captions:

| File | Caption |
|---|---|
| `screenshots/store-sidebar.png` | Keep each project in its own set of tabs. Switching is instant. |
| `screenshots/store-popup.png` | One click, or Ctrl+Alt+→, to switch. Each workspace has its own icon and color. |
| `screenshots/store-menu.png` | Icons, colors and tab actions for every workspace. |
| `screenshots/store-search.png` | Find any tab, in any workspace. |
| `screenshots/store-settings.png` | Free memory of hidden workspaces, backups and shortcuts. |

## Other fields

- **Category:** Tabs
- **Tags:** workspaces, tabs, tab groups, sessions, productivity, containers
- **Contributions URL:** https://ko-fi.com/R6R51FQ52H
- **Support site:** https://github.com/javibravo-vfx/WorkspacesLiteFast-firefox/issues
- **License:** MIT
- **Privacy policy:** not needed: the extension collects no data.

## Notes for reviewers

Plain, unminified source; no build step and no third-party libraries. The `cookies` permission is only there because Firefox requires it to open tabs in a Container (`tabs.create` with `cookieStoreId`); cookies are never read.
