import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import type { Usage } from "../src/data/types"

const dir = path.join(import.meta.dir, "fixtures")

/** Responses recorded from a real OpenCode server. */
export const recorded = Object.fromEntries(
  readdirSync(dir).map((file) => [path.basename(file, ".json"), JSON.parse(readFileSync(path.join(dir, file), "utf8")) as Usage]),
)

export function usage(patch: Partial<Usage> = {}): Usage {
  return {
    window: { measured: 1000, limit: 10000 },
    cache: { last: { input: 500, cacheRead: 500, cacheWrite: 0 }, session: { input: 900, cacheRead: 600, cacheWrite: 0 } },
    buckets: [
      { id: "files", tokens: 500, count: 1, items: [{ id: "a", label: "src/a.ts", tokens: 500 }] },
      { id: "chat", tokens: 300, count: 1, items: [{ id: "b", label: "hello", tokens: 300 }] },
      { id: "baseline", tokens: 100, count: 1, items: [{ id: "c", label: "Base harness prompt", tokens: 100, ref: { kind: "system" } }] },
    ],
    steps: [
      { prompt: 700, delta: 700, cacheRead: 0, primary: "chat" },
      { prompt: 1000, delta: 300, cacheRead: 500, primary: "files" },
    ],
    ...patch,
  }
}
