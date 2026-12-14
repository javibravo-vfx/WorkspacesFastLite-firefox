# Development

## Layout

```
extension/          extension source (Manifest V3, no build step, no dependencies)
test/               logic tests against a simulated Firefox API
amo-metadata.json   listing text sent to addons.mozilla.org
docs/               store screenshots, listing notes, Brave investigation
```

## Run and test

```
node --test test/*.test.js
npx web-ext lint -s extension
npx web-ext run -s extension      # opens Firefox with the extension loaded
```

To try a build by hand: `about:debugging` → This Firefox → Load Temporary Add-on… and pick `extension/manifest.json` (removed when Firefox closes).

## Releases

Every push to `main` runs the tests and the linter and builds the `.xpi` (kept as a workflow artifact).

When the version in `extension/manifest.json` has no GitHub release yet and the repo has the `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` secrets (addons.mozilla.org API keys), GitHub Actions submits it to the public listing on addons.mozilla.org and creates the GitHub release. Bump the version to publish.

Store screenshots and the fields set by hand in the Developer Hub: [amo-listing.md](amo-listing.md).

## Technical notes

- **Backups** export workspaces, URLs, icons, colors and the memory setting to JSON. Optional encryption uses AES-256-GCM with a PBKDF2-derived key; the password is never stored. Importing lets you pick workspaces and only adds, never deletes.
- **Local backups** are opt-in: three daily snapshots stored locally in plain text.
- **Undo** restores the most recently deleted workspace and its URLs in the current window during the Firefox session. It does not restore form state, history or logged-in sessions.
- **Containers:** copies preserve their original Container; imports match by ID/name and skip unavailable or ambiguous Containers instead of opening in the wrong identity. The `cookies` permission is only required by Firefox to open tabs in a Container; cookies are never read or backed up.
- **Memory:** the extension only discards tabs it hid itself, and skips audible, sharing, active, pinned or non-discardable tabs.
- Private windows are not managed or backed up.

## Brave

The Brave port is an investigation, not a supported build. See [brave-feasibility.md](brave-feasibility.md).
