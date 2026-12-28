# Decisions

Choices made while implementing [SPEC.md](SPEC.md), mostly where it left room. Behaviour was checked on real
OpenCode 2.5.1, 2.6.0 and 2.6.7, against source commit `596e7271`.

## Behaviour of the host that shaped the design

- **The host drops a panel when you leave its session** (for example `/new` goes through the home screen), so
  "open it in the new session too" (R37) cannot rely on `ui.panel.current()`. The plugin remembers that you want
  the panel; only closing it while staying on its session forgets that.
- **A panel takes focus when it mounts.** When the panel follows a session switch and you were typing in the
  prompt, the plugin hands focus back (`pane.focus.left`).
- **2.5.1 reports `window.limit: 0`** on a fresh server, so the model-catalog fallback (R12) is used in practice.

## Numbers

- **Strip captions** show each step's prompt size for the first and last step, as the desktop does, also in
  Added mode (where the columns show what each step added). The peak in Added mode ignores the first step.
- **Added mode is scaled to the largest step after the first**, and the first column (the whole baseline
  prompt) is clipped to full height, as on the desktop (requested; the spec says "scaled to the largest
  value", which left later steps as slivers).
  Cache mode shows percentages.
- **The header bar** is empty when the estimates cannot be reconciled with the measured size, as on the desktop.
- **A server without the endpoint** is recognised by a route that answers without JSON (404) or with 501. The
  client hides the status of non-JSON replies (a 500 with an empty body looks the same as a 404), so the plugin
  confirms with one probe: it asks for a session id that is not one. A server with the route refuses that with a
  JSON error; then the first failure is shown as an ordinary error. Once data has been shown, a non-JSON reply
  is always an ordinary error (the last data is kept, marked stale).
- **Unattributed** gets a list row whenever it gets a map block (1.5% of used context), where the desktop also
  asks for 400 tokens for the row, so that every block can be opened by keyboard. It sits below a divider, outside
  the section totals.
- **Cache mode** draws a one-eighth stub for a step with no cache hit, so that the worst miss stays visible.

## Layout and colour

- **List fallback** thresholds stay as specified: 36 columns, 8 map rows. The map gets the terminal height minus
  16 rows, at most 16, so it appears from 24 rows.
- **Block separation** uses the first column (`▏`) and last row (`▁`) of a block in the background colour, so
  blocks still fill the map exactly.
- **Colours**: themes offer about five categorical hues for fifteen categories, so a category is a hue plus one
  of three shades, fixed by its position in a list. Unattributed uses the faint text colour, unknown ids the muted
  one.
- **The strip is three rows tall**, for finer height steps than a single row of `▁`…`█`.

## Packaging

- The npm package (the release tarball) ships the compiled `dist/tui.js`; the offline bundle is that same file with a minimal
  `package.json` and the license.
- The OpenTUI and Solid peer dependencies are marked optional, so installing does not fetch what OpenCode
  already provides.
- `.npmrc` sets `legacy-peer-deps` for development only, because `@opencode/plugin` lists GUI peers this
  project does not need.

- **No npm publishing** (requested after the spec was written, which asks for it). A release attaches the npm
  tarball and the offline bundle to the GitHub release, and the package is installed from there.
- **Pre-releases** (added on request): `v<version>-test` and `v<version>-rc` tags, optionally numbered, make a
  GitHub pre-release. `package.json` keeps the plain version.
- **The release workflow runs no tests, and CI does not run on pushes** (both requested; the spec asks for tests
  on a tag). CI runs on pull requests, weekly, and by hand.

- **No configurable key for `/context`.** The spec expects OpenCode's normal command keybinds to cover it, but
  the host builds key bindings only from its own command ids (`packages/tui/src/config/keybind.ts`), so a
  plugin command id in `keybinds` has no effect (checked on 2.5.1 and 2.6.7). A key option of the plugin's own
  would be plugin configuration, which the spec rules out for v1.

## Testing

- Parity tests run a vendored, unchanged copy of the desktop's `analyze.js` (`test/desktop/`) on recorded and
  constructed responses.
- The npm install is tested through a one-package local registry serving the `npm pack` output, so
  `"plugins": ["opencode-context-map"]` is exercised although the package is not on npm.
