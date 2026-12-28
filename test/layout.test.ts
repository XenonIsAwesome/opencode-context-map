import { describe, expect, test } from "bun:test"
import { mapRows } from "../src/layout/sizing"
import { barGlyph, barUnits, columnUnits, stripColumns, stripScale, stripWindow } from "../src/layout/strip"
import { proportions, textWidth, truncate, truncateLabel } from "../src/layout/text"
import { type Block, type Tile, squarify, treemap } from "../src/layout/treemap"
import { blockLines } from "../src/ui/map"
import { stripCaption } from "../src/ui/strip"

/** Every cell covered exactly once. */
function expectExactFill(blocks: Block<unknown>[], width: number, height: number) {
  const seen = new Set<string>()
  for (const b of blocks) {
    expect(b.width).toBeGreaterThan(0)
    expect(b.height).toBeGreaterThan(0)
    for (let x = b.x; x < b.x + b.width; x++)
      for (let y = b.y; y < b.y + b.height; y++) {
        expect(x < width && y < height && !seen.has(`${x},${y}`)).toBe(true)
        seen.add(`${x},${y}`)
      }
  }
  expect(seen.size).toBe(width * height)
}
const tiles = (values: number[], width: number, height: number) => treemap(values, (v) => v, width, height)

describe("treemap", () => {
  test("fills exactly, without overlap, for many shapes", () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let run = 0; run < 300; run++) {
      const values = Array.from({ length: 1 + random(16) }, () => 1 + random(random(2) ? 20000 : 50))
      const width = 30 + random(130)
      const height = 8 + random(10)
      const blocks = tiles(values, width, height)
      expectExactFill(blocks, width, height)
      const count = blocks.reduce((n, b) => n + (b.item.kind === "other" ? b.item.items.length : 1), 0)
      expect(count).toBe(values.length)
    }
  })
  test("area is proportional to the value, largest first", () => {
    const values = [500, 250, 150, 100]
    const blocks = tiles(values, 80, 16)
    for (const block of blocks) {
      const value = (block.item as Extract<Tile<number>, { kind: "item" }>).item
      expect(Math.abs((block.width * block.height) / (80 * 16) - value / 1000)).toBeLessThan(0.04)
    }
    expect(blocks[0]).toMatchObject({ x: 0, y: 0, item: { item: 500 } })
  })
  test("one category takes the whole map", () => {
    expect(tiles([42], 40, 10)).toMatchObject([{ x: 0, y: 0, width: 40, height: 10 }])
  })
  test("categories too small for a cell are grouped into Other", () => {
    const blocks = tiles([100000, ...Array(10).fill(1)], 40, 8)
    const other = blocks.find((b) => b.item.kind === "other")!
    expect((other.item as Extract<Tile<number>, { kind: "other" }>).items).toHaveLength(10)
    expectExactFill(blocks, 40, 8)
  })
  test("many equal tiny ones never vanish", () => {
    const blocks = tiles(Array(400).fill(1), 36, 8)
    const count = blocks.reduce((n, b) => n + (b.item.kind === "other" ? b.item.items.length : 1), 0)
    expect(count).toBe(400)
    expectExactFill(blocks, 36, 8)
  })
  test("nothing to show", () => {
    expect(tiles([], 40, 10)).toEqual([])
    expect(squarify([1], (v) => v, 0, 10)).toEqual([])
  })
})

test("list fallback thresholds", () => {
  expect(mapRows(35, 50)).toBe(0)
  expect(mapRows(36, 50)).toBe(16)
  expect(mapRows(80, 23)).toBe(0)
  expect(mapRows(80, 24)).toBe(8)
})

describe("strip", () => {
  const steps = [
    { index: 1, prompt: 6000, delta: 6000, cacheRead: 0, primary: "chat", label: "" },
    { index: 2, prompt: 7400, delta: 1400, cacheRead: 4440, primary: "files", label: "" },
    { index: 3, prompt: 7000, delta: -400, cacheRead: 700, primary: "shell", label: "" },
  ]
  test("values and colours per mode", () => {
    expect(stripColumns(steps, "added").map((c) => [c.value, c.category])).toEqual([[6000, "baseline"], [1400, "files"], [0, "shell"]])
    expect(stripColumns(steps, "total").map((c) => c.value)).toEqual([6000, 7400, 7000])
    expect(stripColumns(steps, "cache").map((c) => [c.value, c.miss])).toEqual([[0, false], [0.6, false], [0.1, true]])
    // A 0% step still shows as a stub in Cache mode; a step that added nothing stays blank in Added mode.
    expect(columnUnits(stripColumns(steps, "cache")[0]!, 1, 3)).toBe(1)
    expect(columnUnits(stripColumns(steps, "added")[2]!, 6000, 3)).toBe(0)
    // Added mode scales to the largest later step and clips the baseline to the full height.
    const added = stripColumns(steps, "added")
    expect(stripScale(added, "added")).toBe(1400)
    expect(added.map((c) => columnUnits(c, stripScale(added, "added"), 3))).toEqual([24, 24, 0])
    expect(stripScale(added.slice(0, 1), "added")).toBe(6000)
    expect(stripScale(stripColumns(steps, "total"), "total")).toBe(7400)
  })
  test("captions match the desktop's", () => {
    expect(stripCaption(stripColumns(steps, "added"), "added")).toEqual(["#1 · 6.0k", "peak +1.4k", "#3 · 7.0k"])
    expect(stripCaption(stripColumns(steps, "total"), "total")).toEqual(["#1 · 6.0k", "peak 7.4k", "#3 · 7.0k"])
    expect(stripCaption(stripColumns(steps, "cache"), "cache")).toEqual(["#1 · 0%", "peak 60%", "#3 · 10%"])
  })
  test("heights scale to the largest, small values stay visible", () => {
    expect(barUnits(100, 100, 3)).toBe(24)
    expect(barUnits(1, 100000, 3)).toBe(1)
    expect(barUnits(0, 100, 3)).toBe(0)
    expect([0, 1, 2].map((row) => barGlyph(12, row, 3)).join("|")).toBe(" |▄|█")
  })
  test("shows the most recent steps and scrolls back", () => {
    expect(stripWindow(100, 40, 0)).toEqual({ start: 60, end: 100, offset: 0 })
    expect(stripWindow(100, 40, 500)).toEqual({ start: 0, end: 40, offset: 60 })
    expect(stripWindow(5, 40, 3)).toEqual({ start: 0, end: 5, offset: 0 })
  })
})

describe("text", () => {
  test("truncation counts columns", () => {
    expect(truncate("Messages", 5)).toBe("Mess…")
    expect(truncate("日本語テキスト", 5)).toBe("日本…")
    expect(textWidth(truncateLabel("/very/long/path/to/AGENTS.md", 12))).toBe(12)
    expect(truncateLabel("/very/long/path/to/AGENTS.md", 12)).toEndWith("AGENTS.md")
  })
  test("map block text", () => {
    expect(blockLines("Messages", "12%", "4.1k", 20, 3)).toEqual(["Messages", "12% · 4.1k"])
    expect(blockLines("Messages", "12%", "4.1k", 6, 3)).toEqual(["Messa…", "12%", "4.1k"])
    expect(blockLines("Messages", "12%", "4.1k", 20, 1)).toEqual(["Messages 12% 4.1k"])
    expect(blockLines("Messages", "12%", "4.1k", 2, 3)).toEqual([])
  })
  test("proportional cells never exceed the width", () => {
    expect(proportions([1, 1, 1], 3, 10)).toEqual([3, 4, 3])
    expect(proportions([50, 80], 100, 10)).toEqual([5, 5])
  })
})
