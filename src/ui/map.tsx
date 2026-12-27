/** @jsxImportSource @opentui/solid */
import type { ResolvedTheme } from "@opencode/theme/tui"
import { For, Show, createMemo } from "solid-js"
import { fmtPct, fmtTok } from "../data/analyze"
import { padEnd, textWidth, truncate } from "../layout/text"
import { type Block, type Tile, treemap } from "../layout/treemap"
import { categoryColor, textOn } from "./colors"
import type { Model, Row } from "./model"
import { BOLD, UNDERLINE, leftClick, useHover } from "./parts"

export const OTHER = "@other"

export const tileID = (tile: Tile<Row>) => (tile.kind === "other" ? OTHER : tile.item.id)

export const layoutMap = (model: Model, width: number, height: number) =>
  treemap(model.blocks, (row) => row.tokens, width, height)

/** Text lines of a block: name, then share and tokens, as far as they fit. */
export function blockLines(name: string, share: string, tokens: string, width: number, height: number) {
  if (width < 3 || height < 1) return []
  if (height === 1) {
    const full = [name, share, tokens].filter(Boolean).join(" ")
    if (textWidth(full) <= width) return [full]
    const short = [name, share].filter(Boolean).join(" ")
    if (textWidth(short) <= width) return [short]
    return [truncate(name, width)]
  }
  const stats = [share, tokens].filter(Boolean).join(" · ")
  const lines = [truncate(name, width)]
  if (textWidth(stats) <= width) lines.push(stats)
  else for (const part of [share, tokens]) if (part && textWidth(part) <= width) lines.push(part)
  return lines.slice(0, height)
}

function MapBlock(props: {
  theme: ResolvedTheme
  mode: "dark" | "light"
  block: Block<Tile<Row>>
  mapHeight: number
  total: number
  estimated: boolean
  selected: boolean
  onPress: () => void
}) {
  const { hover, onMouseOver, onMouseOut } = useHover()
  const tile = () => props.block.item
  const fill = () =>
    tile().kind === "other" ? props.theme.text.muted : categoryColor(props.theme, props.mode, tileID(tile()))
  const content = createMemo(() => {
    const t = tile()
    const { x, y, width, height } = props.block
    // The first column and last row double as the gap to the neighbouring block.
    const gapLeft = x > 0 ? 1 : 0
    const gapBottom = y + height < props.mapHeight && height > 2 ? 1 : 0
    const inner = width - gapLeft
    const name = (props.selected ? "◆ " : "") + (t.kind === "other" ? "Other" : t.item.short)
    // The layout may inflate "Other" to one cell, so its figures come from the categories in it.
    const value = t.kind === "other" ? t.items.reduce((sum, row) => sum + row.tokens, 0) : t.value
    const tokens = `${props.estimated ? "~" : ""}${fmtTok(value)}`
    const share = t.kind === "item" && t.item.share == null ? "" : fmtPct(value / Math.max(1, props.total))
    const lines = blockLines(name, share, tokens, inner, height - gapBottom)
    if (lines.length === 0 && props.selected) lines.push("◆")
    return Array.from({ length: height }, (_, row) => ({
      gap: gapLeft ? "▏" : "",
      text: gapBottom && row === height - 1 ? "▁".repeat(inner) : padEnd(lines[row] ?? "", inner),
      separator: gapBottom === 1 && row === height - 1,
    }))
  })
  return (
    <box
      position="absolute"
      left={props.block.x}
      top={props.block.y}
      width={props.block.width}
      height={props.block.height}
      backgroundColor={fill()}
      onMouseUp={leftClick(props.onPress)}
      onMouseOver={onMouseOver}
      onMouseOut={onMouseOut}
    >
      <For each={content()}>
        {(line) => (
          <text wrapMode="none" selectable={false}>
            <span style={{ fg: props.theme.background.base }}>{line.gap}</span>
            <span
              style={{
                fg: line.separator ? props.theme.background.base : textOn(props.theme, fill()),
                attributes: (props.selected ? BOLD : 0) | (hover() ? UNDERLINE : 0),
              }}
            >
              {line.text}
            </span>
          </text>
        )}
      </For>
    </box>
  )
}

export function ContextMap(props: {
  theme: ResolvedTheme
  mode: "dark" | "light"
  model: Model
  width: number
  height: number
  selected?: string
  onOpen: (id: string) => void
}) {
  const blocks = createMemo(() => layoutMap(props.model, props.width, props.height))
  return (
    <box flexShrink={0}>
      <text fg={props.theme.text.muted}>Context used</text>
      <Show when={blocks().length > 0}>
        <box id="ocm-map" width={props.width} height={props.height} flexShrink={0}>
          <For each={blocks()}>
            {(block) => (
              <MapBlock
                theme={props.theme}
                mode={props.mode}
                block={block}
                mapHeight={props.height}
                total={props.model.used}
                estimated={props.model.estimated}
                selected={props.selected === tileID(block.item)}
                onPress={() => props.onOpen(tileID(block.item))}
              />
            )}
          </For>
        </box>
      </Show>
    </box>
  )
}
