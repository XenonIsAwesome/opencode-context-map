/** Where the user is in one session's panel. Lives outside the component so refreshes and remounts keep it. */
import { createStore } from "solid-js/store"

export const ROOT = "@root"
export const STRIP = "@strip"

export interface Frame {
  /** `ROOT`, the "other" group, or a category id. */
  id: string
  selected?: string
  scroll: number
}

export function createViewState() {
  const [state, set] = createStore({ stack: [{ id: ROOT, scroll: 0 }] as Frame[], stripOffset: 0 })
  return {
    state,
    frame: () => state.stack[state.stack.length - 1]!,
    select: (selected: string) => set("stack", state.stack.length - 1, "selected", selected),
    saveScroll: (scroll: number) => set("stack", state.stack.length - 1, "scroll", scroll),
    push: (id: string) => set("stack", (stack) => [...stack, { id, scroll: 0 }]),
    pop: () => set("stack", (stack) => stack.slice(0, -1)),
    scrollStrip: (offset: number) => set("stripOffset", offset),
  }
}

export type ViewState = ReturnType<typeof createViewState>
