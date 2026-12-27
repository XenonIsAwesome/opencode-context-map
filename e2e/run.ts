/**
 * End-to-end check against a real OpenCode TUI in tmux, with a mock model server.
 *
 *   bun e2e/run.ts --opencode <binary> [--install offline|npm] [--screenshots]
 *
 * Run `bun run build` first. `--screenshots` needs Xvfb, xterm and ImageMagick.
 */
import { $, type Subprocess } from "bun"
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { parseArgs } from "node:util"

const { values } = parseArgs({
  options: {
    opencode: { type: "string", default: "opencode" },
    install: { type: "string", default: "offline" },
    screenshots: { type: "boolean", default: false },
    theme: { type: "string", default: "dark" },
    colors: { type: "string", default: "truecolor" },
  },
})
const repo = path.resolve(import.meta.dir, "..")
const binary = path.resolve(Bun.which(values.opencode!) ?? values.opencode!)
const version = (await $`${binary} --version`.text()).trim().split("v").at(-1)!
const variant = [values.theme === "dark" ? "" : `-${values.theme}`, values.colors === "truecolor" ? "" : `-${values.colors}`].join("")
const out = path.join(repo, "e2e/out", `${version}-${values.install}${variant}`)
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

const root = await mkdtemp(path.join(tmpdir(), "ocm-e2e-"))
const home = path.join(root, "home")
const project = path.join(root, "project")
const config = path.join(home, ".config/opencode")
const mockLog = path.join(root, "mock.log")
const socket = `ocm-${process.pid}`
const children: Subprocess[] = []

// ---------------------------------------------------------------- fixture

await mkdir(config, { recursive: true })
await mkdir(path.join(project, ".opencode/skills/release"), { recursive: true })
await Bun.write(path.join(config, "AGENTS.md"), "# Global rules\nBe brief and precise.\n")
await Bun.write(path.join(project, "AGENTS.md"), `# Project rules\n${"Always write tests.\n".repeat(20)}`)
await Bun.write(
  path.join(project, ".opencode/skills/release/SKILL.md"),
  "---\nname: release\ndescription: Make a release of this project\n---\nTag and publish.\n",
)
await Bun.write(path.join(project, "big.txt"), Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n"))
await Bun.write(
  path.join(config, "opencode.json"),
  JSON.stringify({
    model: "mock/mock-model",
    permissions: [{ action: "*", resource: "*", effect: "allow" }],
    providers: {
      mock: {
        name: "Mock",
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: "http://127.0.0.1:4999/v1", apiKey: "x" },
        models: { "mock-model": { name: "Mock Model", limit: { context: 64000, output: 4000 } } },
      },
    },
    mcp: { servers: { fixture: { type: "local", command: [process.execPath, path.join(repo, "e2e/mcp-server.mjs")] } } },
  }),
)
await $`git -C ${project} init -q`

let plugin: string
const env: Record<string, string> = {
  PATH: process.env.PATH!,
  HOME: home,
  TERM: "tmux-256color",
  LANG: "C.UTF-8",
  ...(values.colors === "truecolor" ? { COLORTERM: "truecolor" } : {}),
}
if (values.install === "npm") {
  const packed = (await $`npm pack --ignore-scripts --pack-destination ${root}`.cwd(repo).text()).trim()
  children.push(
    Bun.spawn(["node", path.join(repo, "e2e/registry.mjs")], {
      env: { ...process.env, TARBALL: path.join(root, packed) },
      stdout: Bun.file(path.join(out, "registry.log")),
    }),
  )
  env.npm_config_registry = "http://127.0.0.1:4998/"
  plugin = "opencode-context-map"
} else {
  // Exactly what a user on an air-gapped machine does: unpack the release asset and point at the folder.
  const asset = (await readdir(path.join(repo, "dist-offline"))).find((f) => f.endsWith(".tar.gz"))!
  await $`tar -xzf ${path.join(repo, "dist-offline", asset)} -C ${root}`
  plugin = path.join(root, "opencode-context-map")
}
await Bun.write(path.join(config, "cli.json"), JSON.stringify({ plugins: [plugin], theme: { mode: values.theme } }))

children.push(
  Bun.spawn(["node", path.join(repo, "e2e/mock-llm.mjs")], {
    env: { ...process.env, MOCK_LOG: mockLog },
    stdout: "ignore",
  }),
)

// ---------------------------------------------------------------- helpers

const tmux = (...args: string[]) => $`tmux -L ${socket} ${args}`.env(env).quiet().text()
const screen = () => tmux("capture-pane", "-p", "-t", "t")
const sleep = (ms: number) => Bun.sleep(ms)
const key = async (...keys: string[]) => {
  for (const k of keys) {
    await tmux("send-keys", "-t", "t", k)
    await sleep(350)
  }
}
const type = async (text: string) => {
  await tmux("send-keys", "-t", "t", "-l", text)
  await sleep(700)
}

async function waitFor(what: string, test: (text: string) => boolean, timeout = 30000) {
  const end = Date.now() + timeout
  let text = ""
  while (Date.now() < end) {
    text = await screen()
    if (test(text)) return text
    await sleep(250)
  }
  await Bun.write(path.join(out, "failure.txt"), text)
  throw new Error(`timed out waiting for ${what}\n${text}`)
}
const has = (pattern: string | RegExp) => (text: string) =>
  typeof pattern === "string" ? text.includes(pattern) : pattern.test(text)
const lacks = (pattern: string | RegExp) => (text: string) => !has(pattern)(text)

/** Left click on the first occurrence of `text` on screen (SGR mouse sequences). */
async function click(text: string, after = 0) {
  const lines = (await screen()).split("\n")
  const row = lines.findIndex((line) => line.indexOf(text, after) >= 0)
  if (row < 0) throw new Error(`nothing to click: ${text}\n${lines.join("\n")}`)
  await clickAt(lines[row]!.indexOf(text, after), row)
}
async function clickAt(x: number, y: number) {
  await tmux("send-keys", "-t", "t", "-l", `\x1b[<0;${x + 1};${y + 1}M`)
  await sleep(100)
  await tmux("send-keys", "-t", "t", "-l", `\x1b[<0;${x + 1};${y + 1}m`)
  await sleep(600)
}

let step = 0
function passed(name: string) {
  console.log(`  ok ${++step} ${name}`)
}

let display: string | undefined
async function screenshot(name: string) {
  await Bun.write(path.join(out, `${name}.txt`), await screen())
  if (!values.screenshots) return
  if (!display) {
    display = `:${90 + (process.pid % 100)}`
    children.push(Bun.spawn(["Xvfb", display, "-screen", "0", "1600x1000x24"], { stdout: "ignore", stderr: "ignore" }))
    await sleep(1000)
  }
  const size = (await tmux("display-message", "-p", "-t", "t", "#{window_width}x#{window_height}")).trim()
  const xterm = Bun.spawn(
    ["xterm", "-u8", "-fa", "DejaVu Sans Mono", "-fs", "10", "-tn", "xterm-direct", "-bg", "black", "-b", "0",
      "-geometry", `${size}+0+0`, "-e", "tmux", "-L", socket, "-u", "-T", "RGB", "attach", "-t", "t"],
    { env: { ...env, DISPLAY: display }, stdout: "ignore", stderr: "ignore" },
  )
  await sleep(1500)
  await $`import -window root -trim ${path.join(out, `${name}.png`)}`.env({ ...env, DISPLAY: display })
  xterm.kill()
  await sleep(300)
}

const requests = async () => ((await Bun.file(mockLog).text().catch(() => "")).match(/^POST/gm) ?? []).length
const resize = async (width: number, height: number) => {
  await tmux("resize-window", "-t", "t", "-x", String(width), "-y", String(height))
  await sleep(1500)
}

/** Run the slash command from the prompt. */
async function slash() {
  await type("/context")
  await waitFor("slash completion", has("Context breakdown"))
  await key("Enter")
}
const PANEL = /Context used|Added over time/
/** Click the transcript side so typing goes to the prompt again. */
const focusPrompt = async () => {
  await clickAt(5, 10)
  await waitFor("prompt focus", has("click to use keys"))
}

// ---------------------------------------------------------------- scenario

console.log(`OpenCode ${version}, ${values.install} install`)
try {
  await tmux("new-session", "-d", "-s", "t", "-x", "160", "-y", "50", `cd ${project} && exec ${binary} --standalone`)
  await tmux("set-option", "-g", "status", "off")
  await waitFor("the TUI", has("Ask anything"), 60000)
  // Plugins load after the first frame.
  await sleep(4000)

  await slash()
  await waitFor("toast outside a session", has("Open a session to see its context."))
  passed("outside a session /context shows a toast")

  await type("hello tool:read")
  await key("Enter")
  await waitFor("first reply", has("Mock reply."), 60000)
  await sleep(2500)
  const before = await requests()

  await slash()
  await waitFor("the panel", has(/Setup & rules/))
  await sleep(1500)
  let text = await screen()
  for (const wanted of [/\d+% · [\d.]+k \/ 64k/, "Context used", "Added over time", "Session", "Files", "MCP instructions", "AGENTS.md (project)", "AGENTS.md (global)", "Skills", "Tool catalog", "System"])
    if (!has(wanted)(text)) throw new Error(`panel is missing ${wanted}\n${text}`)
  if ((await requests()) !== before) throw new Error("/context made a model request")
  if (/\/context\b/.test(text.split("\n").slice(0, 30).join("\n"))) throw new Error("/context was added to the conversation")
  passed("/context opens the side panel without a message or model request")
  await screenshot("01-wide")

  await key("Down", "Enter")
  await waitFor("drill-down", has("‹ Back"))
  await screenshot("02-drilldown")
  await key("Escape")
  await waitFor("overview again", has("Added over time"))
  await key("Down", "Down", "Enter")
  await waitFor("another drill-down", has("‹ Back"))
  await key("BSpace")
  await waitFor("overview again", has("Added over time"))
  passed("keyboard: select, open, back with Esc and Backspace")

  await click("Skills", 76)
  await waitFor("click opens a row", (t) => t.includes("‹ Back") && t.includes("skill-guidance"))
  await click("‹ Back")
  await waitFor("back by click", has("Added over time"))
  await click("Catalog", 76)
  await waitFor("click opens a block", has("‹ Back"))
  await click("‹ Back")
  passed("mouse: open a row and a map block, go back")

  await click("Total", 76)
  await waitFor("total mode", has("Cumulative growth"))
  await key("m")
  await waitFor("cache mode", has("Cache hit rate"))
  await screenshot("03-cache")
  await key("m")
  await waitFor("added mode", has("Added over time"))
  passed("strip modes by click and by m")

  await key("f")
  await waitFor("full screen", (t) => !t.includes("hello tool:read") && PANEL.test(t))
  await screenshot("04-fullscreen")
  await key("f")
  await waitFor("side panel again", has("hello tool:read"))
  passed("f toggles full screen")

  await focusPrompt()
  await type("run it tool:shell")
  await key("Enter")
  await waitFor("live update", has(/■ Shell/), 60000)
  await screenshot("05-live")
  passed("the panel updates during a run, and typing goes to the prompt when unfocused")

  await focusPrompt()
  await slash()
  await waitFor("focus by command", has("↑↓ select"))
  passed("/context focuses the open panel")

  await focusPrompt()
  await type("/new")
  await key("Enter")
  await waitFor("home", lacks("Setup & rules"))
  await type("second session")
  await key("Enter")
  await waitFor("panel follows to the new session", (t) => t.includes("second session") && PANEL.test(t) && t.includes("Setup & rules"), 60000)
  await sleep(1500)
  text = await screen()
  if (/■ Shell/.test(text)) throw new Error(`stale data from the previous session\n${text}`)
  if (!text.includes("click to use keys")) throw new Error(`following a session switch stole focus\n${text}`)
  await screenshot("06-second-session")
  passed("the panel follows a session switch and leaves focus on the prompt")

  // Straight from one session to another: the list is newest first, with the current one selected.
  await type("/sessions")
  await key("Enter")
  await waitFor("session switcher", has("Search"))
  await key("Down", "Enter")
  await waitFor("panel in the first session", (t) => t.includes("hello tool:read") && /■ Shell/.test(t), 60000)
  await sleep(1500)
  if (!(await screen()).includes("click to use keys")) throw new Error("switching sessions stole focus")
  passed("the panel follows a direct switch between sessions")

  await type("/compact")
  await key("Enter")
  await waitFor("checkpoint after compaction", has(/■ Checkpoint/), 60000)
  await screenshot("07-compacted")
  passed("after compaction the panel shows the new epoch")

  await click("Added over time")
  await waitFor("panel focus", has("↑↓ select"))
  await key("Escape")
  await waitFor("closed", lacks(PANEL))
  await type("third message")
  await key("Enter")
  await sleep(5000)
  if (PANEL.test(await screen())) throw new Error("a closed panel came back")
  passed("Esc closes the panel and it stays closed")

  await key("C-p")
  await waitFor("palette", has("Search commands"))
  await type("Context breakdown")
  await key("Enter")
  await waitFor("panel from the palette", has("Setup & rules"))
  passed("the command palette entry opens the panel")

  await resize(90, 50)
  await waitFor("full screen on a narrow terminal", (t) => !t.includes("third message") && t.includes("Context used"))
  await screenshot("08-width-90")
  await resize(40, 40)
  await waitFor("map at 40 columns", has("Context used"))
  await screenshot("09-width-40")
  await resize(32, 40)
  await waitFor("list only at 32 columns", (t) => t.includes("Setup & rules") && !t.includes("Context used"))
  await screenshot("10-width-32")
  passed("narrow terminals: full screen, then the list fallback")

  await resize(160, 22)
  await waitFor("short terminal", (t) => !t.includes("Context used") && t.includes("Added over time"))
  await resize(160, 50)
  await waitFor("map again", has("Context used"))
  passed("the layout follows the terminal height")

  await screenshot("10-final")
  console.log(`all ${step} checks passed; captures in ${out}`)
} catch (error) {
  await screenshot("failure").catch(() => {})
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await tmux("kill-server").catch(() => {})
  for (const child of children) child.kill()
  await rm(root, { recursive: true, force: true })
}
