/** @jsxImportSource @opentui/solid */
import { type MouseEvent, TextAttributes } from "@opentui/core"
import type { ResolvedTheme } from "@opencode/theme/tui"
import type { JSX } from "@opentui/solid"
import { createSignal } from "solid-js"

export const BOLD = TextAttributes.BOLD
export const UNDERLINE = TextAttributes.UNDERLINE

export const leftClick = (run: () => void) => (event: MouseEvent) => {
  if (event.button === 0) run()
}

export function useHover() {
  const [hover, setHover] = createSignal(false)
  return { hover, onMouseOver: () => setHover(true), onMouseOut: () => setHover(false) }
}

/** A one-line clickable row with the selection marker the keyboard moves. */
export function Line(props: {
  theme: ResolvedTheme
  id?: string
  selected?: boolean
  onPress?: () => void
  children: JSX.Element
}) {
  const { hover, onMouseOver, onMouseOut } = useHover()
  return (
    <box
      id={props.id}
      height={1}
      flexShrink={0}
      onMouseUp={leftClick(() => props.onPress?.())}
      onMouseOver={onMouseOver}
      onMouseOut={onMouseOut}
      backgroundColor={
        props.selected
          ? props.theme.background.raised.max
          : hover() && props.onPress
            ? props.theme.background.raised.high
            : "transparent"
      }
    >
      <text wrapMode="none" fg={props.theme.text.base} attributes={props.selected ? BOLD : 0} selectable={false}>
        {props.children}
      </text>
    </box>
  )
}
