/** @jsxImportSource @opentui/solid */
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, Show, createMemo } from "solid-js"
import { type Step, fmtPct, fmtTok } from "../data/analyze"
import { type Column, MODES, type Mode, barGlyph, barUnits, stripColumns, stripWindow } from "../layout/strip"
import { textWidth } from "../layout/text"
import { categoryColor } from "./colors"
import { BOLD, UNDERLINE, leftClick } from "./parts"

const ROWS = 3
const TITLES: Record<Mode, string> = { added: "Added over time", total: "Cumulative growth", cache: "Cache hit rate" }
const NAMES: Record<Mode, string> = { added: "Added", total: "Total", cache: "Cache" }

/** First step, peak and last step, with the same figures as the desktop's chart. */
export function stripCaption(columns: readonly Column[], mode: Mode) {
  const first = columns[0]
  const last = columns.at(-1)
  if (!first || !last) return []
  const value = (column: Column) => (mode === "cache" ? fmtPct(column.value) : fmtTok(column.step.prompt))
  // The first step's baseline would always win in Added mode; the peak is of what came after it.
  const rest = mode === "added" && columns.length > 1 ? columns.slice(1) : columns
  const top = Math.max(...rest.map((column) => column.value))
  const peak = mode === "cache" ? fmtPct(top) : mode === "added" ? `+${fmtTok(top || first.value)}` : fmtTok(top)
  const left = `#${first.step.index} · ${value(first)}`
  if (columns.length === 1) return [left]
  return [left, `peak ${peak}`, `#${last.step.index} · ${value(last)}`]
}

export function Strip(props: {
  theme: ResolvedTheme
  themeMode: "dark" | "light"
  steps: Step[]
  mode: Mode
  width: number
  offset: number
  selected: boolean
  onMode: (mode: Mode) => void
  onSelect: () => void
}) {
  const columns = createMemo(() => stripColumns(props.steps, props.mode))
  const visible = createMemo(() => {
    const { start, end } = stripWindow(columns().length, props.width, props.offset)
    return { columns: columns().slice(start, end), older: start, newer: columns().length - end }
  })
  const max = createMemo(() => (props.mode === "cache" ? 1 : Math.max(1, ...columns().map((c) => c.value))))
  const color = (column: Column) => {
    if (column.miss) return props.theme.text.feedback.warning.base
    if (column.category) return categoryColor(props.theme, props.themeMode, column.category)
    return props.theme.text.muted
  }
  const caption = () => {
    const parts = stripCaption(columns(), props.mode)
    const free = props.width - parts.reduce((sum, part) => sum + textWidth(part), 0)
    if (parts.length < 2 || free < parts.length - 1) return parts.join(" ")
    const gap = Math.floor(free / (parts.length - 1))
    return parts.join(" ".repeat(gap))
  }
  return (
    <box id="ocm-strip" flexShrink={0} marginTop={1}>
      <box flexDirection="row" flexWrap="wrap" justifyContent="space-between">
        <box onMouseUp={leftClick(props.onSelect)}>
          <text
            fg={props.selected ? props.theme.text.base : props.theme.text.muted}
            attributes={props.selected ? BOLD : 0}
            selectable={false}
          >
            {props.selected ? "▸ " : ""}
            {TITLES[props.mode]}
          </text>
        </box>
        <box flexDirection="row" gap={1}>
          <For each={MODES}>
            {(mode) => (
              <box onMouseUp={leftClick(() => props.onMode(mode))}>
                <text
                  fg={props.mode === mode ? props.theme.text.base : props.theme.text.faint}
                  attributes={props.mode === mode ? BOLD | UNDERLINE : 0}
                  selectable={false}
                >
                  {NAMES[mode]}
                </text>
              </box>
            )}
          </For>
        </box>
      </box>
      <Show when={columns().length > 0} fallback={<text fg={props.theme.text.faint}>No requests yet</text>}>
        <box onMouseUp={leftClick(props.onSelect)}>
          <For each={Array.from({ length: ROWS }, (_, row) => row)}>
            {(row) => (
              <text wrapMode="none" selectable={false}>
                <For each={visible().columns}>
                  {(column) => (
                    <span style={{ fg: color(column) }}>
                      {barGlyph(barUnits(column.value, max(), ROWS), row, ROWS)}
                    </span>
                  )}
                </For>
              </text>
            )}
          </For>
        </box>
        <text fg={props.theme.text.faint} wrapMode="word">
          {caption()}
        </text>
        <Show when={visible().older > 0 || visible().newer > 0}>
          <text fg={props.theme.text.faint} wrapMode="word">
            {`← ${visible().older} older · ${visible().newer} newer →`}
          </text>
        </Show>
      </Show>
    </box>
  )
}
