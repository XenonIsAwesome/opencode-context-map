import type { Step } from "../data/analyze"

export const MODES = ["added", "total", "cache"] as const
export type Mode = (typeof MODES)[number]

const EIGHTHS = [" ", "▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"]

export interface Column {
  step: Step
  value: number
  /** Category that colours the column (Added mode only). */
  category?: string
  /** A cache miss (Cache mode only). */
  miss?: boolean
  /** Drawn at least one eighth high even when the value is zero, so the step stays visible. */
  stub?: boolean
}

export function stripColumns(steps: readonly Step[], mode: Mode): Column[] {
  return steps.map((step, i) => {
    // The first step carries the whole baseline prompt, as on the desktop.
    const first = i === 0
    if (mode === "added")
      return { step, value: Math.max(0, first ? step.prompt : step.delta), category: first ? "baseline" : step.primary }
    if (mode === "total") return { step, value: step.prompt }
    const ratio = step.prompt > 0 ? Math.max(0, Math.min(1, step.cacheRead / step.prompt)) : 0
    return { step, value: ratio, miss: !first && ratio < 0.5, stub: true }
  })
}

/**
 * The value that fills the strip's full height. In Added mode that is the largest addition after the first
 * step, as on the desktop: the baseline prompt would flatten everything else, so its column is clipped.
 */
export function stripScale(columns: readonly Column[], mode: Mode) {
  if (mode === "cache") return 1
  const rest = mode === "added" ? Math.max(0, ...columns.slice(1).map((c) => c.value)) : 0
  return rest || Math.max(1, ...columns.map((c) => c.value))
}

/** Height of a column in eighths of a row. Anything above zero stays visible. */
export function barUnits(value: number, max: number, rows: number) {
  if (value <= 0 || max <= 0) return 0
  return Math.max(1, Math.min(rows * 8, Math.round((value / max) * rows * 8)))
}

export function columnUnits(column: Column, max: number, rows: number) {
  return Math.max(column.stub ? 1 : 0, barUnits(column.value, max, rows))
}

/** Glyph of one column in one row, counting rows from the top. */
export function barGlyph(units: number, row: number, rows: number) {
  return EIGHTHS[Math.max(0, Math.min(8, units - (rows - 1 - row) * 8))]!
}

/** The most recent steps that fit, `offset` columns back from the newest. */
export function stripWindow(count: number, width: number, offset: number) {
  const max = Math.max(0, count - width)
  const back = Math.max(0, Math.min(max, offset))
  return { start: max - back, end: count - back, offset: back }
}
