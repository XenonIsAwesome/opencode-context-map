/** What the panel shows, derived from a snapshot. No UI imports, so it is unit tested directly. */
import { type Bucket, type Snapshot, fmtBytes, fmtTok } from "../data/analyze"
import { UNATTRIBUTED, categoryLabel, sectionOf, shortLabel } from "../data/categories"

export interface Row {
  id: string
  label: string
  short: string
  tokens: number
  /** Share of the used context; null when the estimates cannot be reconciled. */
  share: number | null
  hint?: string
  bucket?: Bucket
}

export interface Section {
  id: "session" | "setup"
  title: string
  total: number
  rows: Row[]
}

export interface Model {
  /** Nothing measured yet: figures carry a "~". */
  estimated: boolean
  used: number
  sections: Section[]
  /** Measured tokens that no category explains; listed after the sections, outside their totals. */
  unattributed?: Row
  /** Blocks of the map. */
  blocks: Row[]
  /** Segments of the header bar, and what its full width stands for. */
  rail: { id: string; tokens: number }[]
  railTotal: number
  /** `45% · 14k / 32k · Cache hit 12.34%`, unknown parts left out. */
  headline: string
  warning?: string
  empty: boolean
  mediaNote?: string
}

export function deriveModel(snap: Snapshot): Model {
  const used = snap.measured > 0 ? snap.measured : snap.estTotal
  const estimated = !(snap.measured > 0) && snap.estTotal > 0
  const denom = Math.max(1, used)
  const suppressed = snap.reconcile.kind === "mismatch"
  const scaled = snap.measured > 0 && !suppressed

  const rows: Row[] = snap.buckets.map((b) => {
    const codemode = (b.inTok ?? 0) + (b.outTok ?? 0)
    return {
      id: b.id,
      label: categoryLabel(b, snap.media),
      short: shortLabel(b, snap.media),
      tokens: scaled ? b.displayTok : b.estTok,
      share: suppressed ? null : b.shareUsed,
      hint:
        b.id === "codemode" && codemode > 0
          ? `${Math.round(((b.inTok ?? 0) / codemode) * 100)}% in`
          : b.id === "media" && snap.media.count > 0
            ? `${snap.media.count}${snap.media.bytes > 0 ? ` · ${fmtBytes(snap.media.bytes)}` : ""}`
            : undefined,
      bucket: b,
    }
  })

  // One rule for the list row and the map block, so that every block can be reached by keyboard.
  const unattributed: Row | undefined =
    snap.unattributedTok > 0 && snap.unattributedTok / denom >= 0.015
      ? {
          id: UNATTRIBUTED,
          label: "Unattributed",
          short: "Unattributed",
          tokens: snap.unattributedTok,
          share: snap.unattributedTok / denom,
        }
      : undefined

  const sections = (["session", "setup"] as const).flatMap((id): Section[] => {
    const own = rows.filter((row) => sectionOf(row.id) === id)
    if (own.length === 0) return []
    return [
      {
        id,
        title: id === "session" ? "Session" : "Setup & rules",
        total: own.reduce((sum, row) => sum + row.tokens, 0),
        rows: own.sort((a, b) => b.tokens - a.tokens),
      },
    ]
  })

  const blocks = rows.filter((row) => row.tokens > 0)
  if (unattributed) blocks.push(unattributed)

  const railTotal = Math.max(1, snap.limit && snap.limit > 0 ? Math.max(snap.limit, used) : used)
  const rail = snap.buckets
    .map((b) => ({ id: b.id, tokens: b.displayTok }))
    .concat({ id: UNATTRIBUTED, tokens: snap.unattributedTok })
    .filter((segment) => segment.tokens > 0 && segment.tokens / railTotal >= 0.0025)

  const prefix = estimated ? "~" : ""
  const percent = snap.usagePct ?? snap.estPct
  const headline = [
    percent != null ? `${prefix}${percent}%` : undefined,
    used > 0 ? `${prefix}${fmtTok(used)}${snap.limit ? ` / ${fmtTok(snap.limit)}` : ""}` : undefined,
    snap.measured > 0 && (snap.cacheStepCount > 1 || snap.cacheRead > 0)
      ? `Cache hit ${snap.sessCachePctText}`
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ")

  return {
    estimated,
    used,
    sections,
    unattributed,
    blocks,
    rail,
    railTotal,
    headline,
    warning:
      snap.reconcile.kind === "mismatch"
        ? `Estimates exceed model total by ${snap.reconcile.overPct}%. Showing unscaled counts.`
        : snap.reconcile.kind === "drift"
          ? `Breakdown scaled down ${snap.reconcile.overPct}% to match provider prompt total (cross-model tokenizer drift).`
          : undefined,
    empty: snap.reconcile.kind === "no_request" && snap.estTotal <= 0,
    mediaNote:
      snap.media.count > 0 && !snap.buckets.some((b) => b.id === "media")
        ? `${snap.media.count} ${snap.media.count === 1 ? "image" : "images"} · ${fmtBytes(snap.media.bytes)}`
        : undefined,
  }
}
