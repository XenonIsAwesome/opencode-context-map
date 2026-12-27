/** @jsxImportSource @opentui/solid */
import type { ResolvedTheme } from "@opencode/theme/tui"
import { Show } from "solid-js"
import { fmtPct, fmtTok } from "../data/analyze"
import { padEnd, padStart, textWidth, truncate, truncateLabel } from "../layout/text"
import { categoryColor } from "./colors"
import type { Row } from "./model"
import { Line } from "./parts"

const BAR = 8
/** The proportion bar is dropped below this width, the hint below the next. */
const BAR_WIDTH = 46
const HINT_WIDTH = 60
export const unattributedNote =
  "Includes tokenizer variance, unpersisted request-time additions (tool schemas or ephemeral plugin context hooks), and any unmeasured media."

export function CategoryRow(props: {
  theme: ResolvedTheme
  mode: "dark" | "light"
  row: Row
  width: number
  used: number
  estimated: boolean
  selected: boolean
  onPress: () => void
}) {
  const tokens = () => padStart(`${props.estimated ? "~" : ""}${fmtTok(props.row.tokens)}`, 6)
  const share = () => padStart(props.row.share == null ? "—" : fmtPct(props.row.share), 6)
  const bar = () => {
    if (props.width < BAR_WIDTH) return { full: "", empty: "" }
    const cells = props.row.share == null ? 0 : Math.round(Math.min(1, props.row.tokens / Math.max(1, props.used)) * BAR)
    return { full: ` ${"━".repeat(cells)}`, empty: "─".repeat(BAR - cells) }
  }
  const hint = () => (props.width >= HINT_WIDTH && props.row.hint ? `  ${props.row.hint}` : "")
  const room = () => props.width - 4 - 12 - textWidth(bar().full + bar().empty) - textWidth(hint())
  const label = () => {
    const full = props.row.label
    return textWidth(full) <= room() ? full : truncate(props.row.short, room())
  }
  return (
    <Line theme={props.theme} id={`ocm-row-${props.row.id}`} selected={props.selected} onPress={props.onPress}>
      <span>{props.selected ? "▸" : " "}</span>
      <span style={{ fg: categoryColor(props.theme, props.mode, props.row.id) }}>■ </span>
      <span>{label()}</span>
      <span style={{ fg: props.theme.text.faint }}>{padEnd(hint(), room() - textWidth(label()) + textWidth(hint()))}</span>
      <span style={{ fg: categoryColor(props.theme, props.mode, props.row.id) }}>{bar().full}</span>
      <span style={{ fg: props.theme.text.faint }}>{bar().empty}</span>
      <span>{tokens()}</span>
      <span style={{ fg: props.theme.text.muted }}>{share()}</span>
    </Line>
  )
}

export interface ItemRow {
  label: string
  tokens: string
  share: string
  detail?: string
}

export function ItemLine(props: { theme: ResolvedTheme; index: number; item: ItemRow; width: number; selected: boolean; onPress: () => void }) {
  const room = () => props.width - 2 - 13
  const label = () => truncateLabel(props.item.label, room())
  return (
    <box flexShrink={0}>
      <Line theme={props.theme} id={`ocm-item-${props.index}`} selected={props.selected} onPress={props.onPress}>
        <span>{props.selected ? "▸ " : "  "}</span>
        <span>{padEnd(label(), room())}</span>
        <span>{padStart(props.item.tokens, 7)}</span>
        <span style={{ fg: props.theme.text.muted }}>{padStart(props.item.share, 6)}</span>
      </Line>
      <Show when={props.item.detail}>
        <text fg={props.theme.text.faint} wrapMode="none">
          {`    ${props.item.detail}`}
        </text>
      </Show>
    </box>
  )
}

export function SectionHeader(props: { theme: ResolvedTheme; title: string; total: string; width: number }) {
  return (
    <box marginTop={1} flexShrink={0}>
      <text fg={props.theme.text.muted} wrapMode="none">
        {padEnd(props.title, props.width - textWidth(props.total))}
        {props.total}
      </text>
    </box>
  )
}
