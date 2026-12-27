import { describe, expect, test } from "bun:test"
import { resolveLimit, snapshotFromServer } from "../src/data/analyze"
import { parseUsage } from "../src/data/types"
import { deriveModel } from "../src/ui/model"
import { usage } from "./helpers"

const model = (...args: Parameters<typeof usage>) => {
  const data = usage(...args)
  return deriveModel(snapshotFromServer(data, resolveLimit(data.window, undefined, () => undefined)))
}
const rows = (value: ReturnType<typeof model>) => value.sections.map((s) => [s.title, ...s.rows.map((r) => r.id)])

describe("number handling", () => {
  test("headline omits what is unknown", () => {
    expect(model().headline).toBe("10% · 1.0k / 10k · Cache hit 40.00%")
    expect(model({ window: { measured: 1000, limit: 0 } }).headline).toBe("1.0k · Cache hit 40.00%")
    expect(model({ window: { measured: 0, limit: 10000 }, cache: undefined, steps: [] }).headline).toBe("~9% · ~900 / 10k")
  })

  test("reconcile cases", () => {
    expect(model({ window: { measured: 500, limit: 10000 } }).warning).toContain("Showing unscaled counts")
    expect(model({ window: { measured: 500, limit: 10000 } }).sections[0]!.rows[0]!.share).toBeNull()
    expect(model({ window: { measured: 800, limit: 10000 } }).warning).toContain("scaled down")
    const under = model({ window: { measured: 2000, limit: 10000 } })
    expect(under.unattributed?.id).toBe("unattributed")
    expect(under.sections.flatMap((s) => s.rows.map((r) => r.id))).not.toContain("unattributed")
    expect(under.blocks.map((b) => b.id)).toContain("unattributed")
  })

  test("unknown bucket ids are kept under Session with their raw id", () => {
    const value = model({ buckets: [...usage().buckets, { id: "brand_new", tokens: 50, count: 1, items: [] }] })
    expect(rows(value)[0]).toEqual(["Session", "files", "chat", "brand_new"])
    expect(value.sections[0]!.rows[2]!.label).toBe("brand_new")
  })

  test("labels", () => {
    const value = model({
      buckets: [
        { id: "agents_local", tokens: 10, count: 2, items: [] },
        { id: "agents_global", tokens: 9, count: 1, items: [] },
        { id: "media", tokens: 8, count: 1, items: [{ label: "spec.pdf", tokens: 8 }] },
      ],
    })
    expect(value.sections.flatMap((s) => s.rows.map((r) => r.label))).toEqual(expect.arrayContaining(["Media", "AGENTS.md (2 dirs)", "AGENTS.md (global)"]))
  })

  test("limit falls back to the catalog for the window's or the session's model", () => {
    const catalog = (p: string, m: string) => (p === "a" && m === "b" ? 5 : undefined)
    expect(resolveLimit({ limit: 0, model: { providerID: "a", id: "b" } }, undefined, catalog)).toBe(5)
    expect(resolveLimit({ limit: 0 }, { providerID: "a", id: "b" }, catalog)).toBe(5)
    expect(resolveLimit({ limit: 0 }, undefined, catalog)).toBeNull()
  })

  test("a new session with nothing in it is empty", () => {
    expect(model({ window: { measured: 0, limit: 10000 }, cache: undefined, buckets: [], steps: [] }).empty).toBe(true)
  })
})

describe("response validation", () => {
  test("tolerates missing and extra fields", () => {
    const parsed = parseUsage({ buckets: [{ id: "chat", tokens: 1, extra: true }, null, {}], future: 1 })
    expect(parsed.buckets).toHaveLength(1)
    expect(() => snapshotFromServer(parsed, null)).not.toThrow()
  })
  test("rejects an incompatible shape", () => {
    for (const bad of [null, "x", {}, { buckets: {} }]) expect(() => parseUsage(bad)).toThrow("Unexpected response")
  })
})
