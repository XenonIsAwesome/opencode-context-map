/**
 * Number handling ported from OpenCode's desktop Context panel
 * (`packages/desktop/plugins/context/analyze.js`, anomalyco/opencode, MIT License,
 * Copyright (c) opencode), so the TUI shows the same figures as the desktop for the same response.
 * Difference: bucket ids the desktop does not know are kept instead of dropped.
 */
import type { Usage } from "./types"

export interface Item {
  id: string
  label: string
  tokens: number
  chars: number
  inTok?: number
  outTok?: number
}

export interface Bucket {
  id: string
  estTok: number
  /** Estimate scaled to the measured prompt size; 0 when the estimates cannot be reconciled. */
  displayTok: number
  shareUsed: number
  count: number
  inTok?: number
  outTok?: number
  items: Item[]
}

export interface Step {
  index: number
  prompt: number
  delta: number
  cacheRead: number
  primary: string
  label: string
}

export type Reconcile =
  | { kind: "no_request" }
  | { kind: "under"; residualTok: number; residualPct: number }
  | { kind: "tolerance" | "drift"; overPct: number; scale: number }
  | { kind: "mismatch"; overPct: number }

export interface Snapshot {
  measured: number
  estTotal: number
  limit: number | null
  compactionTrigger: number | null
  usagePct: number | null
  estPct: number | null
  overflow: boolean
  compacted: boolean
  reconcile: Reconcile
  unattributedTok: number
  buckets: Bucket[]
  steps: Step[]
  media: { count: number; bytes: number; mimes: string[] }
  cachePct: number
  sessCachePct: number
  sessCachePctText: string
  cacheMissCount: number
  cacheStepCount: number
  cacheRead: number
}

export interface ModelRef {
  providerID?: string
  id?: string
}

/** Context window of a model in the client's catalog, if it knows one. */
export type Catalog = (providerID: string, modelID: string) => number | undefined

const REF_PREFIX_RE = /^ref:\s*/i
const IMG_PREFIX_RE = /^image\//
const NON_IMG_MIME_RE = /^(application\/pdf|pdf|audio|video)/i
const NON_IMG_EXT_RE = /\.(pdf|mp3|wav|m4a|ogg|flac|mp4|webm|mov)$/i

const num = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback

export function fmtTok(n: number) {
  const abs = Math.abs(n || 0)
  const sign = n < 0 ? "-" : ""
  if (abs >= 1000000) {
    const v = abs / 1000000
    if (v >= 10 || Math.abs(v - Math.round(v)) < 0.004) return `${sign}${Math.round(v)}M`
    if (v < 2 && Math.abs(v * 10 - Math.round(v * 10)) >= 0.08) return `${sign}${v.toFixed(2)}M`
    return `${sign}${v.toFixed(1)}M`
  }
  if (abs >= 10000) return `${sign}${Math.round(abs / 1000)}k`
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}k`
  return `${sign}${Math.round(abs)}`
}

export function fmtPct(ratio: number) {
  const p = (ratio || 0) * 100
  if (p <= 0) return "0%"
  if (p < 0.1) return "<0.1%"
  return p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`
}

export function fmtBytes(b: number) {
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`
  if (b >= 1024) return `${Math.round(b / 1024)} KB`
  return `${Math.round(b || 0)} B`
}

export function computeReconcile(measured: number, estTotal: number) {
  if (measured <= 0) return { reconcile: { kind: "no_request" } as Reconcile, scale: 1, unattributedTok: 0 }
  if (estTotal <= measured) {
    const residualTok = measured - estTotal
    const residualPct = Math.round((residualTok / measured) * 100)
    return { reconcile: { kind: "under", residualTok, residualPct } as Reconcile, scale: 1, unattributedTok: residualTok }
  }
  const over = (estTotal - measured) / measured
  const overPct = Math.max(1, Math.round(over * 100))
  if (over <= 0.15) {
    const scale = measured / estTotal
    const kind = over <= 0.05 ? "tolerance" : "drift"
    return { reconcile: { kind, overPct, scale } as Reconcile, scale, unattributedTok: 0 }
  }
  return { reconcile: { kind: "mismatch", overPct } as Reconcile, scale: 0, unattributedTok: 0 }
}

export function resolveLimit(
  window: Usage["window"],
  sessionModel: ModelRef | undefined,
  catalog: Catalog,
): number | null {
  const serverLimit = window ? num(window.limit, 0) : 0
  if (serverLimit > 0) return serverLimit
  const providerID = window?.model?.providerID || sessionModel?.providerID
  const modelID = window?.model?.id || sessionModel?.id
  const limit = providerID && modelID ? catalog(providerID, modelID) : undefined
  return limit && limit > 0 ? limit : null
}

interface Raw {
  id: string
  estTok: number
  count: number
  inTok?: number
  outTok?: number
  items: (Item & { refKind?: string; refSource?: string })[]
}

interface Totals {
  measured: number
  estTotal: number
  rawBuckets: Raw[]
  steps: Step[]
  media: Snapshot["media"]
  lastIn: number
  lastRead: number
  lastWrite: number
  sessIn: number
  sessRead: number
  sessWrite: number
  cacheMissCount: number
  compacted: boolean
}

export function finalizeSnapshot(o: Totals, window: Usage["window"], limit: number | null): Snapshot {
  const serverTrigger = window ? num(window.compactionTrigger, 0) : 0
  const reserve = window ? num(window.reserve, 0) : 0
  const compactionTrigger =
    serverTrigger > 0
      ? serverTrigger
      : limit
        ? Math.max(1, limit - (reserve > 0 ? reserve : Math.max(16000, Math.round(limit * 0.15))))
        : null

  const { measured, estTotal } = o
  const { reconcile, scale, unattributedTok } = computeReconcile(measured, estTotal)
  const usedDenom = measured > 0 ? measured : Math.max(1, estTotal)
  const buckets = o.rawBuckets
    .filter((b) => b.estTok > 0)
    .map((b) => {
      const displayTok = reconcile.kind === "mismatch" ? 0 : measured > 0 ? Math.round(b.estTok * scale) : b.estTok
      const shareUsed = (measured > 0 && reconcile.kind !== "mismatch" ? displayTok : b.estTok) / usedDenom
      return { id: b.id, estTok: b.estTok, displayTok, shareUsed, count: b.count, inTok: b.inTok, outTok: b.outTok, items: b.items }
    })
    .sort((a, b) => b.estTok - a.estTok)

  const lastDenom = o.lastIn + o.lastRead + o.lastWrite
  const cachePct =
    lastDenom > 0
      ? Math.round((o.lastRead / lastDenom) * 100)
      : measured > 0
        ? Math.round((o.lastRead / measured) * 100)
        : 0
  const sessDenom = o.sessIn + o.sessRead + o.sessWrite
  const sessRatio = sessDenom > 0 ? (o.sessRead / sessDenom) * 100 : cachePct

  return {
    measured,
    estTotal,
    limit,
    compactionTrigger,
    usagePct: limit && measured > 0 ? Math.round((measured / limit) * 100) : null,
    estPct: limit && limit > 0 && measured <= 0 && estTotal > 0 ? Math.round((estTotal / limit) * 100) : null,
    overflow: limit != null && measured > limit,
    compacted: o.compacted,
    reconcile,
    unattributedTok,
    buckets,
    steps: o.steps,
    media: o.media,
    cachePct,
    sessCachePct: Math.round(sessRatio),
    sessCachePctText: `${sessRatio.toFixed(2)}%`,
    cacheMissCount: o.cacheMissCount,
    cacheStepCount: o.steps.length,
    cacheRead: o.lastRead,
  }
}

export function snapshotFromServer(server: Usage, limit: number | null): Snapshot {
  const byId = new Map<string, Raw>()
  const get = (id: string) => {
    let entry = byId.get(id)
    if (!entry) byId.set(id, (entry = { id, estTok: 0, count: 0, items: [] }))
    return entry
  }

  for (const b of server.buckets) {
    const entry = get(b.id)
    entry.estTok = Math.max(0, num(b.tokens, 0))
    entry.count = Math.max(0, num(b.count, 0))
    if (b.inTok != null || b.outTok != null) {
      entry.inTok = num(b.inTok, 0)
      entry.outTok = num(b.outTok, 0)
    }
    entry.items = (b.items ?? []).map((it) => ({
      id: it.id ?? "",
      label: b.id === "baseline" ? String(it.label || "").replace(REF_PREFIX_RE, "") : String(it.label ?? ""),
      tokens: num(it.tokens, 0),
      chars: num(it.chars, 0),
      inTok: it.inTok != null ? num(it.inTok, 0) : undefined,
      outTok: it.outTok != null ? num(it.outTok, 0) : undefined,
      refKind: it.ref?.kind,
      refSource: it.ref?.source,
    }))
  }

  // Fold request-time `system[0]` / `tools[]` into the buckets when the server did not.
  const system = server.prompt?.system ?? []
  const tools = server.prompt?.tools ?? []
  const first = system[0]
  const hasSystem = byId
    .get("baseline")
    ?.items.some((x) => x.id === "srv-sys-base" || x.refKind === "system" || x.refSource === "core/system")
  if (first && num(first.tokens, 0) > 0 && !hasSystem) {
    const entry = get("baseline")
    entry.estTok += num(first.tokens, 0)
    entry.count += 1
    entry.items.unshift({
      id: "srv-sys-base",
      label: first.label || "Base & model system prompt",
      tokens: num(first.tokens, 0),
      chars: num(first.chars, 0),
    })
  }
  const toolTokens = tools.reduce((sum, t) => sum + num(t.tokens, 0), 0)
  const hasTools = byId.get("cm_catalog")?.items.some((x) => x.id === "srv-tool-schemas" || x.refKind === "tools")
  if (toolTokens > 0 && !hasTools) {
    const entry = get("cm_catalog")
    entry.estTok += toolTokens
    entry.count += 1
    entry.items.push({
      id: "srv-tool-schemas",
      label: `Native tool schemas (${tools.length})`,
      tokens: toolTokens,
      chars: tools.reduce((sum, t) => sum + num(t.chars, 0), 0),
    })
  }

  const rawBuckets = [...byId.values()]
  const estTotal = Math.max(
    rawBuckets.reduce((sum, b) => sum + b.estTok, 0),
    num(server.estimatedTotal, 0),
  )

  const steps = (server.steps ?? []).map((s, i): Step => {
    const cacheRead = num(s.cacheRead, 0)
    const prompt = num(s.prompt, num(s.input, 0) + cacheRead + num(s.cacheWrite, 0))
    return { index: i + 1, prompt, delta: num(s.delta, 0), cacheRead, primary: s.primary || "codemode", label: s.label || "" }
  })

  const window = server.window ?? {}
  const last = server.cache?.last ?? {}
  const session = server.cache?.session ?? {}
  const lastStep = steps[steps.length - 1]
  const lastRead = num(last.cacheRead, lastStep ? lastStep.cacheRead : 0)
  const lastWrite = num(last.cacheWrite, 0)
  const rawMeasured = num(window.measured, 0)
  const lastIn = num(last.input, rawMeasured > 0 ? Math.max(0, rawMeasured - lastRead - lastWrite) : 0)
  const measured = rawMeasured > 0 ? rawMeasured : lastIn + lastRead + lastWrite || (lastStep ? lastStep.prompt : 0)

  const mimes: string[] = []
  for (const dim of server.media?.dims ?? []) {
    const mime = String(dim.mime || "").replace(IMG_PREFIX_RE, "")
    if (mimes.length < 4 && mime && !mimes.includes(mime)) mimes.push(mime)
  }

  return finalizeSnapshot(
    {
      measured,
      estTotal,
      rawBuckets,
      steps,
      media: { count: num(server.media?.count, 0), bytes: num(server.media?.bytes, 0), mimes },
      lastIn,
      lastRead,
      lastWrite,
      sessIn: num(session.input, lastIn),
      sessRead: num(session.cacheRead, lastRead),
      sessWrite: num(session.cacheWrite, lastWrite),
      cacheMissCount: num(server.cache?.misses, 0),
      compacted: !!server.compacted,
    },
    window,
    limit,
  )
}

/** Whether the media bucket holds anything that is not an image (decides its label). */
export function hasNonImageMedia(bucket: Bucket, media: Snapshot["media"]) {
  return (
    media.mimes.some((mime) => NON_IMG_MIME_RE.test(mime)) ||
    bucket.items.some((item) => NON_IMG_EXT_RE.test(item.label))
  )
}
