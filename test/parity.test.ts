import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fmtBytes, fmtPct, fmtTok, resolveLimit, snapshotFromServer } from "../src/data/analyze"
import type { Usage } from "../src/data/types"
import { recorded, usage } from "./helpers"

// The desktop module does not export its mapping functions, so evaluate its source and pick them out.
const source = readFileSync(path.join(import.meta.dir, "desktop/analyze.js"), "utf8")
const desktop = new Function("module", `${source}\nreturn { snapshotFromServer, resolveLimit, fmtTok, fmtPct, fmtBytes }`)({})

const catalog = (providerID: string, modelID: string) => (providerID === "mock" && modelID === "mock-model" ? 32000 : undefined)
const desktopModels = {
  Get: (providerID: string, modelID: string) => (catalog(providerID, modelID) ? { contextLimit: catalog(providerID, modelID) } : null),
}

const variants: Record<string, Usage> = {
  ...recorded,
  under: usage({ estimatedTotal: 900 }),
  tolerance: usage({ window: { measured: 870, limit: 10000 } }),
  drift: usage({ window: { measured: 800, limit: 10000 } }),
  mismatch: usage({ window: { measured: 500, limit: 10000 } }),
  nothingMeasured: usage({ window: { measured: 0, limit: 10000 }, cache: undefined, steps: [] }),
  overflow: usage({ window: { measured: 1000, limit: 800, compactionTrigger: 700 } }),
  noLimit: usage({ window: { measured: 1000, limit: 0, model: { providerID: "none", id: "none" } } }),
  catalogLimit: usage({ window: { measured: 1000, limit: 0, model: { providerID: "mock", id: "mock-model" } } }),
  reserve: usage({ window: { measured: 1000, limit: 200000, reserve: 20000 } }),
  requestPrompt: usage({
    prompt: { system: [{ label: "System", tokens: 40, chars: 120, source: "core/system" }], tools: [{ tokens: 60, chars: 180 }, { tokens: 15, chars: 40 }] },
    buckets: [{ id: "chat", tokens: 300, count: 1, items: [] }],
  }),
  noCache: usage({ cache: undefined, window: { measured: 0, limit: 10000 } }),
}

describe("the same response gives the desktop's figures", () => {
  for (const [name, response] of Object.entries(variants)) {
    test(name, () => {
      const limit = resolveLimit(response.window, undefined, catalog)
      expect(limit).toBe(desktop.resolveLimit(response.window, null, desktopModels))
      const ours = snapshotFromServer(response, limit)
      const theirs = desktop.snapshotFromServer("ses", response, limit)
      for (const field of ["measured", "estTotal", "limit", "compactionTrigger", "usagePct", "estPct", "overflow", "compacted", "unattributedTok", "cachePct", "sessCachePct", "sessCachePctText", "cacheRead", "cacheMissCount", "cacheStepCount"] as const)
        expect([field, ours[field]]).toEqual([field, theirs[field]])
      expect(ours.reconcile).toEqual(theirs.reconcile)
      const pick = (b: any) => [b.id, b.estTok, b.displayTok, b.shareUsed, b.count, b.inTok ?? null, b.outTok ?? null]
      expect(ours.buckets.map(pick)).toEqual(theirs.buckets.map(pick))
      const item = (i: any) => [i.label, i.tokens, i.chars]
      expect(ours.buckets.map((b) => b.items.map(item))).toEqual(theirs.buckets.map((b: any) => b.items.map(item)))
      expect(ours.steps.map((s) => [s.index, s.prompt, s.delta, s.cacheRead, s.primary])).toEqual(
        theirs.steps.map((s: any) => [s.index, s.prompt, s.delta, s.cacheRead, s.primaryCat]),
      )
    })
  }

  test("number formatting", () => {
    const tokens = [0, 1, 999, 1000, 1049, 9999, 10000, 15500, 999999, 1000000, 1050000, 1234567, 2500000, 12000000, -1500]
    expect(tokens.map(fmtTok)).toEqual(tokens.map(desktop.fmtTok))
    const ratios = [0, 0.0001, 0.001, 0.005, 0.01, 0.456, 1, 1.5]
    expect(ratios.map(fmtPct)).toEqual(ratios.map(desktop.fmtPct))
    const bytes = [0, 900, 2048, 5 * 1024 * 1024]
    expect(bytes.map(fmtBytes)).toEqual(bytes.map(desktop.fmtBytes))
  })
})
