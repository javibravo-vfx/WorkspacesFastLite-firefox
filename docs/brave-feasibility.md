# Brave / Chromium feasibility

Brave 1.92 introduced native Containers on desktop: https://brave.com/blog/containers/.
They isolate site storage separately from Workspaces. Brave's documentation confirms history, bookmarks and extension settings remain profile-wide.

Firefox uses its WebExtensions tabs.hide/show and session tab/window values. These are not part of Chromium's documented extension APIs:
- https://developer.chrome.com/docs/extensions/reference/api/tabs
- https://developer.chrome.com/docs/extensions/reference/api/tabGroups
- https://developer.chrome.com/docs/extensions/reference/api/sessions

A non-destructive Brave prototype could group tabs by workspace, then expand the active group and collapse others using tabGroups.update. Group headers remain visible; users' existing tab groups need protection, and group IDs do not provide durable workspace identity by themselves. No attempt should be made to close/reopen tabs to simulate hiding. A port must verify Brave's Container API behavior in a real browser (native Container UI alone does not establish an extension API). Do not recreate a tab in the default identity when the source identity cannot be preserved.

Recommended next step: a separate Chromium MV3 prototype with capability detection and no cookie permissions until documented, using a temporary profile for real-browser verification. Reuse the UI and backup envelope only after mapping persistence/containers safely. Do not ship the Firefox manifest as a Brave build.
