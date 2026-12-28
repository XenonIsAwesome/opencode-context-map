/** @jsxImportSource @opentui/solid */
import { afterEach, describe, expect, test } from "bun:test"
import { RGBA } from "@opentui/core"
import { testRender } from "@opentui/solid"
import { createSignal } from "solid-js"
import { createStore } from "solid-js/store"
import { createFeed } from "../src/data/feed"
import type { Mode } from "../src/layout/strip"
import { ContextPanel } from "../src/ui/panel"
import { createViewState } from "../src/ui/view-state"
import { recorded, usage } from "./helpers"

const color = (hex: string) => RGBA.fromHex(hex)
const scale = (hex: string) => Object.fromEntries([100, 200, 300, 400, 500, 600, 700, 800, 900].map((s) => [s, color(hex)]))
const theme = {
  categorical: ["#5070c0", "#8060a0", "#409050", "#a07050", "#a05050"].map(scale),
  text: { base: color("#eeeeee"), muted: color("#999999"), faint: color("#666666"), feedback: { error: { base: color("#ff5555") }, warning: { base: color("#ffaa00") } } },
  background: { base: color("#101010"), raised: { base: color("#181818"), high: color("#222222"), max: color("#303030") } },
  scrollbar: { base: color("#444444") },
}

let destroy: (() => void) | undefined
afterEach(() => destroy?.())

async function mount(options: { width?: number; height?: number; data?: unknown; fail?: unknown; focused?: boolean } = {}) {
  const width = options.width ?? 80
  const height = options.height ?? 48
  const commands: { bind: string; run: () => void }[] = []
  const [prefs, setPrefs] = createSignal<Mode>("added")
  const [store] = createStore({ focused: options.focused ?? true })
  const actions: string[] = []
  let response: unknown = options.data ?? recorded.shell
  const context = {
    theme,
    themeMode: "dark",
    location: undefined,
    data: {
      session: { get: () => ({ model: { providerID: "mock", id: "mock-model" } }) },
      location: {
        default: () => ({ directory: "/fixture" }),
        model: { sync: async () => {}, list: () => [{ providerID: "mock", id: "mock-model", limit: { context: 32000 } }] },
      },
    },
    keymap: { layer: (factory: () => { commands: typeof commands }) => commands.push(...factory().commands) },
    ui: { router: { current: () => ({ type: "session", sessionID: "ses_fixture" }) } },
  }
  const panel = {
    name: "p",
    sessionID: "ses_fixture",
    width,
    presentation: "panel",
    get focused() {
      return store.focused
    },
    focus: () => {},
    close: () => actions.push("close"),
    toggleFullscreen: () => actions.push("fullscreen"),
  }
  const feed = createFeed({
    throttleMs: 0,
    fetch: async () => {
      if (options.fail) throw options.fail
      return response
    },
    listen: () => () => {},
  })
  const view = createViewState()
  const setup = await testRender(
    () => <ContextPanel context={context as never} panel={panel as never} feed={feed} view={view} mode={prefs} setMode={setPrefs} />,
    { width, height },
  )
  destroy = () => setup.renderer.destroy()
  const frame = async () => {
    await Bun.sleep(50)
    await setup.renderOnce()
    return setup.captureCharFrame()
  }
  const press = async (bind: string) => {
    commands.find((c) => c.bind.split(",").includes(bind))!.run()
    return frame()
  }
  const click = async (text: string) => {
    const lines = (await frame()).split("\n")
    const y = lines.findIndex((line) => line.includes(text))
    expect(y).toBeGreaterThanOrEqual(0)
    await setup.mockMouse.click(lines[y]!.indexOf(text), y)
    return frame()
  }
  return { setup, frame, press, click, actions, view, prefs, respond: (value: unknown) => (response = value), feed }
}

describe("panel at several widths", () => {
  for (const width of [30, 40, 60, 100, 160]) {
    test(`${width} columns`, async () => {
      const p = await mount({ width })
      const text = await p.frame()
      expect(text).toContain("31%")
      expect(text).toContain("Session")
      expect(text).toContain("Setup & rules")
      expect(text).toContain("Added over time")
      // Below 36 columns the lists stand in for the map.
      expect(text.includes("Context used")).toBe(width >= 36)
      expect(text).toContain("■")
      for (const line of text.split("\n")) expect(Bun.stringWidth(line.trimEnd())).toBeLessThanOrEqual(width)
      expect(text).toMatchSnapshot()
    })
  }
  test("a short terminal hides the map", async () => {
    const p = await mount({ height: 20 })
    expect(await p.frame()).not.toContain("Context used")
  })
})

describe("keyboard", () => {
  test("select, open, go back, close", async () => {
    const p = await mount()
    await p.frame()
    let text = await p.press("return")
    expect(text).toContain("‹ Back")
    expect(text).toContain("% of used context")
    text = await p.press("escape")
    expect(text).toContain("Setup & rules")
    await p.press("down")
    text = await p.press("return")
    expect(text).toContain("‹ Back Shell")
    await p.press("backspace")
    await p.press("escape")
    expect(p.actions).toEqual(["close"])
  })
  test("every category can be opened", async () => {
    const p = await mount()
    await p.frame()
    const ids = ["files", "shell", "chat", "cm_catalog", "baseline", "skills", "agents_local", "agents_global"]
    const opened = new Set<string>()
    for (let i = 0; i < 16; i++) {
      await p.press("return")
      if (p.view.state.stack.length > 1) {
        opened.add(p.view.frame().id)
        await p.press("escape")
      }
      await p.press("j")
    }
    for (const id of ids) expect(opened).toContain(id)
  })
  test("m cycles the strip mode, f asks for full screen", async () => {
    const p = await mount()
    expect(await p.press("m")).toContain("Cumulative growth")
    expect(await p.press("m")).toContain("Cache hit rate")
    expect(await p.press("m")).toContain("Added over time")
    await p.press("f")
    expect(p.actions).toEqual(["fullscreen"])
  })
  test("left and right scroll the strip when it is selected", async () => {
    const steps = Array.from({ length: 150 }, (_, i) => ({ prompt: 100 + i, delta: 1, primary: "chat" }))
    const p = await mount({ data: usage({ steps }) })
    await p.frame()
    await p.press("up")
    expect(await p.press("left")).toContain("← ")
    expect(p.view.state.stripOffset).toBe(1)
    await p.press("right")
    expect(p.view.state.stripOffset).toBe(0)
  })
  test("no steps yet", async () => {
    const p = await mount({ data: usage({ steps: [] }) })
    expect(await p.frame()).toContain("No requests yet")
  })
})

describe("mouse", () => {
  test("click a row, a block and the back control", async () => {
    const p = await mount()
    expect(await p.click("Tool catalog")).toContain("‹ Back Tool catalog")
    expect(await p.click("‹ Back")).toContain("Setup & rules")
    expect(await p.click("Catalog")).toContain("‹ Back Tool catalog")
    await p.click("‹ Back")
    expect(await p.click("Total")).toContain("Cumulative growth")
  })
  test("the wheel scrolls content taller than the panel", async () => {
    const p = await mount({ height: 16 })
    expect(await p.frame()).not.toContain("AGENTS.md (project)")
    for (let i = 0; i < 30; i++) await p.setup.mockMouse.scroll(10, 5, "down")
    expect(await p.frame()).toContain("AGENTS.md (project)")
  })
  test("Other lists the grouped categories", async () => {
    const buckets = [
      { id: "files", tokens: 100000, count: 1, items: [] },
      { id: "chat", tokens: 10, count: 1, items: [] },
      { id: "shell", tokens: 9, count: 3, items: [{ id: "x", label: "ls", tokens: 9 }] },
    ]
    const p = await mount({ data: usage({ window: { measured: 100019, limit: 200000 }, buckets }) })
    await p.frame()
    await p.press("up")
    await p.press("up")
    let text = await p.press("return")
    expect(text).toContain("‹ Back Other")
    expect(text).toContain("Messages")
    text = await p.press("down")
    text = await p.press("return")
    expect(text).toContain("‹ Back Shell")
    expect(text).toContain("2 more not shown")
    expect(await p.press("escape")).toContain("‹ Back Other")
  })
})

describe("refresh and failures", () => {
  test("a refresh keeps the drill-down and selection", async () => {
    const p = await mount()
    await p.frame()
    await p.press("down")
    await p.press("return")
    p.respond(recorded["after-compaction"]!)
    const data = structuredClone(recorded.shell!)
    data.buckets.find((b) => b.id === "shell")!.tokens = 999
    p.respond(data)
    const text = await p.press("r")
    expect(text).toContain("‹ Back Shell")
    expect(text).toContain("999 tokens")
    expect(await p.press("escape")).toContain("▸■ Shell")
  })
  test("a small unattributed share can be reached and opened by keyboard", async () => {
    const p = await mount({ data: usage({ window: { measured: 1200, limit: 10000 } }) })
    expect(await p.frame()).toContain("━━━")
    for (let i = 0; i < 10; i++) await p.press("down")
    expect(await p.frame()).toContain("▸■ Unattributed")
    expect(await p.press("return")).toContain("‹ Back Unattributed")
  })
  test("a refresh leaves the scroll position where the user put it", async () => {
    const p = await mount({ height: 20 })
    await p.frame()
    for (let i = 0; i < 12; i++) await p.press("down")
    const before = await p.frame()
    p.respond(structuredClone(recorded.shell!))
    expect(await p.press("r")).toBe(before)
  })
  test("a refresh that re-sorts items keeps the same item selected", async () => {
    const files = (items: { id: string; label: string; tokens: number }[]) =>
      usage({ buckets: [{ id: "files", tokens: 900, count: items.length, items }] })
    const two = [{ id: "a", label: "a.txt", tokens: 500 }, { id: "b", label: "b.txt", tokens: 100 }]
    const p = await mount({ data: files(two) })
    await p.frame()
    await p.press("return")
    expect(await p.press("down")).toContain("▸ b.txt")
    p.respond(files([...two, { id: "c", label: "c.txt", tokens: 300 }]))
    const text = await p.press("r")
    expect(text).toContain("c.txt")
    expect(text).toContain("▸ b.txt")
  })
  test("server without the endpoint", async () => {
    const p = await mount({ fail: { name: "ClientError", reason: "UnsupportedContentType" } })
    expect((await p.frame()).replace(/\s+/g, " ")).toContain("This OpenCode server has no context usage API. Version 2.5.1 or later is needed.")
  })
  test("other errors keep the old data, marked stale", async () => {
    const p = await mount()
    await p.frame()
    p.respond({ nope: true })
    const text = await p.press("r")
    expect(text).toContain("Stale · Unexpected response")
    expect(text).toContain("press r to retry")
    expect(text).toContain("Setup & rules")
  })
  test("compacted session with nothing measured shows estimates", async () => {
    const p = await mount({ data: recorded.compacted })
    const text = await p.frame()
    expect(text).toContain("~")
    expect(text).toContain("Checkpoint")
  })
  test("key hint depends on focus", async () => {
    const p = await mount({ focused: false })
    expect(await p.frame()).toContain("click to use keys")
  })
})
