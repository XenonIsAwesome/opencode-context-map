/** @jsxImportSource @opentui/solid */
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, Show } from "solid-js"
import type { Snapshot } from "../data/analyze"
import { proportions } from "../layout/text"
import { categoryColor } from "./colors"
import type { Model } from "./model"

/** One row covering the whole window: a segment per category, the free rest, the compaction trigger. */
export function barCells(model: Model, trigger: number | null, width: number) {
  const cells: { char: string; id?: string }[] = []
  const widths = proportions(
    model.rail.map((segment) => segment.tokens),
    model.railTotal,
    width,
  )
  model.rail.forEach((segment, i) => {
    for (let n = 0; n < widths[i]!; n++) cells.push({ char: "█", id: segment.id })
  })
  while (cells.length < width) cells.push({ char: "─" })
  if (trigger && trigger > 0 && trigger < model.railTotal && width > 0)
    cells[Math.min(width - 1, Math.round((trigger / model.railTotal) * width))] = { char: "┃", id: "@trigger" }
  return cells
}

export function Header(props: {
  theme: ResolvedTheme
  mode: "dark" | "light"
  model: Model
  snapshot: Snapshot
  width: number
}) {
  const color = (id?: string) =>
    !id
      ? props.theme.text.faint
      : id === "@trigger"
        ? props.theme.text.base
        : categoryColor(props.theme, props.mode, id)
  return (
    <box flexShrink={0}>
      <text
        fg={props.snapshot.overflow ? props.theme.text.feedback.error.base : props.theme.text.base}
        wrapMode="word"
      >
        {props.model.headline}
        {props.snapshot.overflow ? " · Over limit" : ""}
      </text>
      <text wrapMode="none" selectable={false}>
        <For each={barCells(props.model, props.snapshot.compactionTrigger, props.width)}>
          {(cell) => <span style={{ fg: color(cell.id) }}>{cell.char}</span>}
        </For>
      </text>
      <Show when={props.model.warning}>
        <text fg={props.theme.text.feedback.warning.base} wrapMode="word">
          {props.model.warning}
        </text>
      </Show>
    </box>
  )
}
