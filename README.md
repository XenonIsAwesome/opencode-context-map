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

The plugin is not on npm. Install it from a release, with either file; both work on air-gapped machines.

### Offline bundle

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

### npm tarball

The release also has `opencode-context-map-<version>.tgz`, the package as npm would publish it. It unpacks to a
folder named `package`; point `cli.json` at that folder by path:

```sh
mkdir -p ~/.config/opencode/vendor/context-map
tar -xzf opencode-context-map-<version>.tgz -C ~/.config/opencode/vendor/context-map
```

```json
{
  "plugins": ["/home/you/.config/opencode/vendor/context-map/package"]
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

The command cannot be given its own key: OpenCode's `keybinds` in `cli.json` cover only its built-in commands,
not plugin commands. Use `/context` or the command palette.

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
GitHub release with the npm tarball (`opencode-context-map-<version>.tgz`) and the offline bundle attached.
The release workflow runs no tests; CI runs them on pull requests, so tag a commit that passed there.

For a pre-release, append `-test` or `-rc` to the tag, optionally numbered (`v0.1.0-rc1`, `v0.1.0-rc.2`).
It attaches the same files, and GitHub marks the release as a pre-release. The version
in `package.json` and the file names stay without the suffix.

## License

MIT. Number handling is ported from [OpenCode](https://github.com/anomalyco/opencode) (MIT).
