# opencode-context-map

What fills your [OpenCode](https://opencode.ai) session's context window, in a side panel of the terminal UI:
a usage header, a map of coloured blocks sized by token share, a growth strip, and category lists you can
drill into. It is the OpenCode Desktop "Context" panel, for the terminal.

Open it with `/context`, or **Context breakdown** in the command palette.

![The panel beside a session](docs/screenshots/wide.png)

| Drill-down | Light theme | Narrow (list fallback) |
| --- | --- | --- |
| ![Items of one category](docs/screenshots/drilldown.png) | ![Light theme](docs/screenshots/light.png) | ![32 columns](docs/screenshots/narrow.png) |

## Install

This is a TUI-only plugin. It goes in the terminal client's `cli.json` (`~/.config/opencode/cli.json`), needs no
server plugin, and works when OpenCode is attached to a remote server.

### From npm

The package is not on npm yet. Each [release](https://github.com/XenonIsAwesome/opencode-context-map/releases)
has its tarball (`opencode-context-map-<version>.tgz`); until it is published, use the offline install below.
Once it is:

```json
{
  "plugins": ["opencode-context-map"]
}
```

### Offline (air-gapped)

1. Download `opencode-context-map-offline-<version>.tar.gz` from the
   [releases](https://github.com/XenonIsAwesome/opencode-context-map/releases) and copy it to the machine.
2. Unpack it. It holds a folder with one bundled JavaScript file, a minimal `package.json` and the license.

   ```sh
   mkdir -p ~/.config/opencode/vendor
   tar -xzf opencode-context-map-offline-<version>.tar.gz -C ~/.config/opencode/vendor
   ```

3. Point `cli.json` at the folder by path:

   ```json
   {
     "plugins": ["/home/you/.config/opencode/vendor/opencode-context-map"]
   }
   ```

At runtime the plugin talks only to the OpenCode server it is attached to: no downloads, telemetry or update checks.

## Supported versions

OpenCode **2.5.1 and later** with the TypeScript TUI. CI runs the real TUI on 2.5.1, 2.6.0 and the latest release,
and weekly on the latest, because the API it reads is experimental. Linux is the tested platform. The preview
native TUI (`packages/cli-rs`) and the desktop and web apps are not supported.

## Using the panel

Click a block or a row to see its items; `‹ Back` returns. The wheel scrolls. Keys work while the panel has
focus (click it, or run `/context` again); otherwise typing goes to the prompt.

| Key | Action |
| --- | --- |
| `↑` `↓` or `k` `j` | Move the selection |
| `←` `→` | Move the selection; on the strip, scroll to older and newer steps |
| `Enter` | Open the selected category |
| `Esc`, `Backspace` | Go back; on the overview, close the panel |
| `m` | Strip mode: Added, Total, Cache |
| `f` | Full screen |
| `r` | Refresh |

The panel updates while the agent runs and follows you to another session until you close it. Narrow terminals
show it full screen.

The block map is hidden, leaving the lists with their coloured squares, when the panel is narrower than
**36 columns** or the terminal is shorter than **24 rows** (fewer than 8 rows would be left for the map).

To bind a key to the command, use OpenCode's keybinds in `cli.json`; the command id is `context-map.open`.

Another plugin that registers `/context` will conflict with this one.

## Where the numbers come from

The plugin estimates nothing itself. It calls the server endpoint the desktop panel uses,
`GET /api/experimental/session/:sessionID/context/usage`, and handles the response the way the desktop does
(ported from OpenCode, and checked against the desktop's own code in the tests):

- **Used** is the prompt size the model provider measured for the last request. Before any request, or right
  after a compaction, it is the server's estimate, marked `~`.
- **Per category** values are server estimates. When they add up to more than the measured size they are scaled
  down to it (up to 15% over). Beyond that they are shown unscaled, without percentages, under a warning. When they
  add up to less, the rest is **Unattributed**.
- **Limit** comes from the server, or else from the model catalog.
- **Cache hit** is the session's cache reads over input + cache reads + cache writes.

Category ids this version does not know are listed under Session with their raw id.

## Development

```sh
npm ci
npm test              # unit, parity and component tests (needs Bun)
npm run build         # dist/tui.js and the offline bundle
bun e2e/run.ts --opencode "$(which opencode)" --screenshots   # real TUI in tmux, mock model, no API keys
sudo env "PATH=$PATH" e2e/airgap.sh --opencode "$(which opencode)"   # the same with no network
```

The specification is in [docs/SPEC.md](docs/SPEC.md), choices made while building it in
[docs/DECISIONS.md](docs/DECISIONS.md).

## Releasing

Set the version in `package.json` and push a matching `v*` tag (`v0.1.0` for version 0.1.0). This makes a
GitHub release with the npm tarball and the offline bundle attached.

Publishing to npm is off. To turn it on, add the `NPM_TOKEN` repository secret and set the repository variable
`NPM_PUBLISH` to `true`; the next release is then published too.

To rehearse first, push the tag with `-test` appended (`v0.1.0-test`, `-test2`, ...). It runs the same checks,
tests and packaging, then `npm publish --dry-run`: nothing is published, no GitHub release is made, and the
files are attached to the workflow run. No secret is needed. It does not check that `NPM_TOKEN` works.

## License

MIT. Number handling is ported from [OpenCode](https://github.com/anomalyco/opencode) (MIT).
