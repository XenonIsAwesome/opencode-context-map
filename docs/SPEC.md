# opencode-context-map: specification

This file is the source of truth. Save it in the repository as `docs/SPEC.md`.
Tracking ticket: Kaneo **MSC-36** (you don't need access to it; mention it in the PR title).

## 1. Summary

An OpenCode **TUI-only** plugin that shows what fills the current session's context window, in a side panel (the same kind of split panel that `/terminal` opens). It brings the OpenCode Desktop (Rune) "Context" panel to the terminal: a usage header, a map of coloured blocks sized by token share, a growth strip, and category lists with drill-down.

- Name (package, repo, plugin): `opencode-context-map`
- Slash command: `/context`
- Command palette entry: `Context breakdown`

## 2. Background

- OpenCode 2.6.0 rewrote Desktop on Rune and overhauled its Context panel. The TUI has no equivalent.
- The desktop panel does not compute the breakdown itself. It calls the server:
  `GET /api/experimental/session/:sessionID/context/usage`. This plugin calls the same endpoint, so it needs **no server plugin** and works against remote servers.
- Other community plugins (`tzasadil/opencode-context-breakdown`, `jasonwaleryszak/opencode-context`) open a dialog and estimate the split with their own server half. This project differs: side panel, block map, server-provided numbers.

### Reference code (read it before designing)
Repository `anomalyco/opencode` (MIT). Details below were checked at commit `596e7271` (v2.6.7, 2026-12-27).

| What | Where |
| --- | --- |
| Response schema | `packages/schema/src/session-context-usage.ts` |
| Endpoint | `packages/protocol/src/groups/session.ts` (`session.contextUsage`) |
| Server computation | `packages/core/src/session/context-usage.ts` |
| Desktop data handling | `packages/desktop/plugins/context/analyze.js` |
| Desktop UI | `packages/desktop/plugins/context/tab.js`, `tab_charts.js`, `tab_ledger.js`, `tab_shared.js`, `indicator.js` |
| Labels | `packages/desktop/plugins/context/locales/en.json` |
| TUI plugin types | `packages/plugin/src/tui/context.ts` |
| TUI plugin docs | `services/site/src/docs/content/build/plugins/cli.mdx` |

## 3. Scope

**In v1:** usage header and bar, block map, "Added over time" strip, Session and Setup lists, drill-down into categories (mouse and keyboard), live updates, online and offline install, tests, CI, release workflow.

**Not in v1:** raw context viewer, JSON export, any server plugin, any change to what is sent to the model, settings UI, languages other than English, the Desktop/Web GUI, and the preview native Rust TUI (`packages/cli-rs`).

## 4. Decisions already made

Do not re-open these.

1. TUI-only plugin; data from the server endpoint above; no token estimation of our own.
2. Core desktop panel plus growth strip; no raw viewer or export.
3. Drill-down works with both mouse and keyboard.
4. Graphic block map with blocks sized by share. Where that would be unreadable, fall back to a list with small coloured squares as bullets.
5. Live updates, including following session switches.
6. Must install online (npm) and on air-gapped networks (single-file offline bundle).
7. Public GitHub repo, MIT license, GitHub Actions, npm publish on tag.

## 5. Requirements

### 5.1 Commands
- **R1** `/context` opens the side panel in the current session.
- **R2** The command palette lists `Context breakdown`, which does the same.
- **R3** Both are one command (for example id `context-map.open`, with `slash: { name: "context" }` and `palette: true`), registered from an `app` slot render as the docs show.
- **R4** If the panel is already open, the command focuses it instead of opening a second one.
- **R5** Outside a session (`ui.panel.open` returns `false`), show a toast: "Open a session to see its context."
- **R6** The command adds nothing to the conversation and makes no model request.

### 5.2 Panel
- **R7** Use the `session.panel` slot with `append`, render only when `panel.name` is this plugin's prefixed name.
- **R8** Open as a side panel by default. The host shows narrow terminals full screen; accept that. `f` calls `toggleFullscreen`.
- **R9** The panel scrolls vertically when content is taller than the screen, and re-lays out when its width or the terminal height changes.
- **R10** Sections, top to bottom: header, "Context used" map, "Added over time", "Session", "Setup & rules".

### 5.3 Data
- **R11** Fetch with `context.client.experimental.session.contextUsage({ sessionID, topItems: 50 })` (returns the `data` object directly). Do not set `includeText`.
- **R12** Port the desktop's number handling from `analyze.js` (`snapshotFromServer`, `computeReconcile`, `finalizeSnapshot`, `resolveLimit`, `fmtTok`, `fmtPct`) into a pure, typed module, so that the TUI shows the same figures as the desktop for the same response. This includes:
  - adding `prompt.system[0]` to the System bucket and `prompt.tools[]` to the Tool catalog bucket when they are not already there;
  - scaling estimates to the measured prompt size (the `under`, `tolerance`, `drift` and `mismatch` cases), and showing "Unattributed" tokens the way the desktop does;
  - `~` prefix on values when nothing has been measured yet;
  - the compaction trigger fallback when the server omits it;
  - the model limit fallback from the model catalog (`context.data.location.model`) when `window.limit` is 0.
- **R13** Keep a short attribution note in that module (ported from OpenCode, MIT).

### 5.4 Category names

| Bucket id | Label | Short label | Section |
| --- | --- | --- | --- |
| `compaction` | Checkpoint | | Session |
| `shell` | Shell | | Session |
| `agents` | Subagents | | Session |
| `codemode` | Code Mode | | Session |
| `files` | Files | | Session |
| `media` | Images (or Media if any non-image) | | Session |
| `chat` | Messages | | Session |
| `reasoning` | Thinking | | Session |
| `notices` | Notices | | Session |
| `skills` | Skills | | Setup & rules |
| `cm_catalog` | Tool catalog | Catalog | Setup & rules |
| `mcp` | MCP instructions | MCP | Setup & rules |
| `agents_local` | AGENTS.md (project), or "AGENTS.md (N dirs)" | Project AGENTS | Setup & rules |
| `agents_global` | AGENTS.md (global), or "AGENTS.md (N global)" | Global AGENTS | Setup & rules |
| `baseline` | System | | Setup & rules |

- **R14** Unknown bucket ids from a newer server are shown under Session with the raw id as label and a neutral colour. They never crash the panel. (The desktop drops them; we don't.)

### 5.5 Header
- **R15** Text: `<used %> · <used> / <limit> · Cache hit <n.nn>%`, with cache hit computed as the desktop does (session cache read over input + read + write, two decimals). Omit parts that are unknown rather than showing `0`.
- **R16** Below it, a full-width one-row bar of the whole context window: coloured segments per category, empty remainder, and a marker at the compaction trigger.
- **R17** If usage exceeds the limit, show it in the theme's error colour.

### 5.6 Block map ("Context used")
- **R18** A treemap of the used context: one filled rectangle per category, area proportional to its tokens, largest first. Use a squarified (or similar) layout in character cells, correcting for cells being about twice as tall as wide.
- **R19** Each block shows name, percentage of used context and token count, as much as fits. Truncate the name before dropping it. A block too small for text stays a plain coloured block and is still selectable.
- **R20** Adjacent blocks are visually separate. Blocks do not overlap and fill the map area exactly.
- **R21** A category that would round to zero cells is grouped with the other such categories into one "Other" block; selecting it lists them.
- **R22** **List fallback:** when the panel is narrower than 36 columns, or fewer than 8 rows are available for the map, hide the map. The lists (5.8), with coloured `■` bullets, then serve as the breakdown. You may tune both thresholds after looking at screenshots; record the final values in the README.
- **R23** Category colours come from the theme (`theme.categorical` and semantic tokens), are stable per category across refreshes and sessions, are the same in map, bar, strip and lists, and stay readable in dark and light themes. No hard-coded hex colours.

### 5.7 "Added over time"
- **R24** One column per step from `steps[]`, height scaled to the largest value, using block characters (`▁`…`█`), coloured by the step's `primary` category where that applies (as the desktop does).
- **R25** Three modes, as in the desktop: **Added** (default), **Total**, **Cache**. Switch by clicking the mode name or pressing `m`. The chosen mode persists (`context.storage`).
- **R26** Caption: first step and its value, peak, last step and its value.
- **R27** When there are more steps than columns, show the most recent ones and let left/right scroll when the strip is selected.
- **R28** With no steps, show "No requests yet".

### 5.8 Session and Setup lists
- **R29** Each section header shows its token total. Each row: coloured `■`, label, a small proportion bar (dropped when narrow), tokens, percentage of used context. Sorted by tokens, largest first. Empty sections are hidden.

### 5.9 Drill-down and input
- **R30** Selecting a block or row opens that category's item view: title, total, then each item's label, tokens and share of the category, sorted by tokens. Show input/output split (`inTok`/`outTok`) when present. If the server returned fewer items than `count`, say how many are not shown.
- **R31** Mouse: click a block or row to open it, click a "back" control to return, wheel scrolls. Hover highlights if it is cheap to do.
- **R32** Keys, active only while the panel owns input: arrows or `j`/`k` move the selection, `Enter` opens, `Esc` or `Backspace` goes back (on the overview, `Esc` closes), `m` strip mode, `f` full screen, `r` refresh. Show a one-line key hint at the bottom.
- **R33** When the panel does not have focus, all typing goes to the prompt as usual.

### 5.10 Live updates
- **R34** While open, the panel refreshes when the session's messages or steps change, after compaction, and on model change. Choose the events from `context.data.on` by reading the event types; do not poll on a timer unless no suitable event exists.
- **R35** Coalesce bursts (at most about one request per 500 ms), never run two requests for one session at once, and do one final refresh when the session goes idle.
- **R36** A refresh keeps the current selection, drill-down level and scroll position.
- **R37** Panels belong to one session in OpenCode. If the user switches sessions while it is open, open it in the new session too. If the user closed it, it stays closed.
- **R38** A response for a session that is no longer shown is discarded.
- **R39** When the panel is closed, no requests are made and listeners are released.

### 5.11 States and failures
- **R40** Loading: show a loading line on first fetch only; keep old data during refresh.
- **R41** Server without the endpoint (404/501 for the route): "This OpenCode server has no context usage API. Version 2.5.1 or later is needed."
- **R42** Other errors: show the message and "press r to retry"; keep the last good data, marked stale. No crash, no toast spam.
- **R43** Empty or new session: show the baseline data if the server returns it, otherwise an empty state.
- **R44** After compaction, show the current epoch as the server reports it.
- **R45** If `panel.sessionID` is empty (a known OpenCode compatibility bug), use the current session from `context.ui.router.current()`.

## 6. Architecture and stack

- TypeScript, `@opencode/plugin/tui` (`Plugin.define({ id, setup })`), SolidJS with `@opentui/solid`.
- `package.json` exports `./tui`. OpenTUI and Solid are peer dependencies supplied by OpenCode; do not bundle them.
- Suggested layout: `src/tui.tsx` (registration), `src/data/` (fetching, ported maths), `src/layout/` (treemap, strip, truncation; pure functions), `src/ui/` (components), `test/`, `docs/`.
- Keep maths and layout free of UI imports so they can be unit tested.
- The endpoint is marked experimental. Validate the response shape in one place, tolerate extra and missing optional fields, and show R42 instead of crashing on an incompatible shape.

## 7. Platforms and environment

- OpenCode **2.5.1 and later**, TypeScript TUI. Newer 2.x releases should keep working.
- Linux is the required and tested platform. Don't add anything that would stop it working on macOS or Windows.
- Truecolor terminals are the target; 256-colour must remain usable. Check inside tmux.
- **Air-gapped:** at runtime the plugin contacts only the OpenCode server it is attached to. No downloads, telemetry or update checks. Loading the offline bundle must work with no network and no package registry.

## 8. Installation and configuration

- Online: add `"opencode-context-map"` to `plugins` in `cli.json`.
- Offline: a release asset holding one bundled JavaScript file (plus only the minimal `package.json` OpenCode needs to load it), referenced by local path in `cli.json`. Prove it loads with networking disabled.
- The `/context` keybinding can be configured through OpenCode's normal command keybinds. No plugin config file in v1.
- README: screenshots, both install methods, keys, supported versions, how the numbers are obtained, and a note that another plugin registering `/context` will conflict.

## 9. Testing

- **Unit:** ported number handling (each reconcile case, missing limit, unknown bucket, nothing measured, overflow), treemap (exact fill, no overlap, proportionality, one category, many tiny ones), list fallback thresholds, strip scaling, formatting.
- **Parity:** for recorded endpoint responses, compare our totals and per-category values with what the desktop's `analyze.js` produces.
- **Component:** render the panel at several widths (for example 30, 40, 60, 100, 160 columns) with OpenTUI's test renderer; cover keyboard and mouse navigation.
- **Real OpenCode, on 2.5.1, 2.6.0 and latest:** run the real server and TUI with the plugin installed, against a **mock OpenAI-compatible model server** (no paid keys), with a fixture project containing AGENTS.md files, skills and an MCP server. Check `/context`, the palette entry, live updates, session switching, drill-down and narrow terminals.
- Test both the npm package (from `npm pack`) and the offline bundle.
- Take PNG screenshots of the real TUI in a terminal emulator on a virtual display. Look at them and fix layout problems.

## 10. CI and release

- GitHub Actions on pull requests: lint, typecheck, unit and component tests, build, real-OpenCode matrix; upload screenshots as artifacts.
- A scheduled weekly run against the latest OpenCode, to catch changes to the experimental API.
- On a `v*` tag: check that the tag matches `package.json`, run tests, publish to npm (secret `NPM_TOKEN`), and create a GitHub release with the offline bundle and the npm tarball attached. The user adds the secret and pushes the first tag; don't do either.

## 11. Instructions for the implementer

- Work fully independently in a cloud session. Ask the user only if something is truly blocking or cannot be undone; otherwise take your recommended option and note it in `docs/DECISIONS.md`.
- No approval between milestones. Suggested order: (1) skeleton that opens a panel from `/context` in a real TUI; (2) data module with parity tests; (3) header and lists; (4) map and strip; (5) drill-down and live updates; (6) packaging, CI, docs.
- First confirm on a real 2.5.1 that the panel and endpoint behave as described here. The spec was written from source and docs, not from a running system.
- After each TUI change that alters what the user sees, show a screenshot and explain it briefly.
- Do not publish to npm, tag a release, or post anywhere outside the repository and its PR.

## 12. Acceptance criteria

1. In a real session, `/context` and `Context breakdown` open a side panel without adding a message or calling the model.
2. Totals and category values match the desktop's handling of the same response.
3. On a wide panel the map is readable with area proportional to tokens; on a narrow one the list with coloured squares appears.
4. Every category can be opened by mouse and by keyboard.
5. The panel updates during an agent run and follows a session switch.
6. The offline bundle loads with no network.
7. CI is green on 2.5.1, 2.6.0 and latest.

## 13. Assumptions

- Repository: `github.com/XenonIsAwesome/opencode-context-map`, default branch `main`.
- Package name `opencode-context-map` was unclaimed on npm on 2026-12-27.
- License holder in `LICENSE`: "Xenon".
- English only; first version `0.1.0`.

## 14. Completion and verification

When you believe you are done:

1. **Open a PR.** Push your branch and open a pull request against `main` on GitHub. If there is no git repository, skip this.
2. **Turn on autofix for the PR** if your environment supports it, so failing CI or the user's PR comments notify you. If you can't, say so in the final report; it is not a failure.
3. **Start a verification sub-agent with minimal context.** Give it only these three sentences and nothing else: "opencode-context-map is an OpenCode TUI plugin that shows a session's context usage in a side panel. The specification is in `docs/SPEC.md`. Check that the implementation meets it." Do not give it this conversation, a summary of your work, your reasoning, or hints about where things are.
4. **The sub-agent** reads the whole spec, checks every requirement against the code and tests, and runs the plugin where it can. It returns a table of only important findings, with columns *requirement (spec section)*, *status (missing / different)* and *what was found instead*. It leaves out trivia, and differences that are justified in the documentation and that it finds acceptable. If nothing important is wrong, the table is empty.
5. **Fix** whatever is needed to meet the spec 100%, and push to the same PR.
6. **Loop:** start a new sub-agent with the same minimal context and repeat until the table is empty. If a gap truly can't be closed, or a difference is clearly better, document the justification and list it in the final report. If the same item returns after three rounds, stop and report it.
7. **Final report:** PR link, whether autofix is on, number of verification rounds, and justified deviations.
