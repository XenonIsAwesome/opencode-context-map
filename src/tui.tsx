/** @jsxImportSource @opentui/solid */
import { Plugin, usePlugin } from "@opencode/plugin/tui"
import type { Context, PanelInput } from "@opencode/plugin/tui/context"
import { Show, createEffect } from "solid-js"
import { createFeed } from "./data/feed"
import { createFollower } from "./data/follow"
import type { Mode } from "./layout/strip"
import { ContextPanel } from "./ui/panel"
import { createViewState, type ViewState } from "./ui/view-state"

export const ID = "opencode-context-map"
export const PANEL = `${ID}.panel`
export const COMMAND = "context-map.open"
export const NO_SESSION = "Open a session to see its context."

export function setup(context: Context) {
  const feed = createFeed({
    fetch: (sessionID) => context.client.experimental.session.contextUsage({ sessionID, topItems: 50 }),
    listen: (handler) => context.data.listen(({ details }) => handler(details)),
  })
  const views = new Map<string, ViewState>()
  const viewOf = (sessionID: string) => {
    let view = views.get(sessionID)
    if (!view) views.set(sessionID, (view = createViewState()))
    return view
  }
  const [prefs, updatePrefs] = context.storage.store<{ mode: Mode }>("prefs", { initial: { mode: "added" } })

  // What we know of the panel on screen, to focus it and to carry it to another session.
  const live: { focus?: () => void; focused: boolean; fullscreen: boolean } = { focused: false, fullscreen: false }

  const openPanel = () => {
    const route = context.ui.router.current()
    context.ui.dialog.clear()
    const open = context.ui.panel.current()
    if (open?.name === PANEL && route.type === "session" && open.sessionID === route.sessionID) {
      // After the dialog that ran the command has given focus back.
      setTimeout(() => live.focus?.(), 0)
      return
    }
    if (!context.ui.panel.open(PANEL)) {
      context.ui.toast.show({ message: NO_SESSION, variant: "info" })
      return
    }
    live.fullscreen = false
  }

  // Panels belong to one session, and the host drops them when the user leaves it. So the wish to have the
  // panel open is ours to keep: only closing it while staying on its session ends it.
  const follow = createFollower({
    open: () => {
      const focused = live.focused
      context.ui.panel.open(PANEL, { presentation: live.fullscreen ? "fullscreen" : "panel" })
      // A new panel takes focus; give it back to the prompt if that is where it was.
      if (!focused) setTimeout(() => context.keymap.dispatch("pane.focus.left"), 50)
    },
  })

  function Mounted(props: { panel: PanelInput }) {
    const context = usePlugin()
    createEffect(() => {
      live.focus = props.panel.focus
      live.focused = props.panel.focused
    })
    const route = context.ui.router.current()
    const sessionID = props.panel.sessionID || (route.type === "session" ? route.sessionID : "")
    return (
      <ContextPanel
        context={context}
        panel={props.panel}
        feed={feed}
        view={viewOf(sessionID)}
        mode={() => prefs.mode}
        setMode={(mode) => void updatePrefs((draft) => void (draft.mode = mode))}
        onToggleFullscreen={() => (live.fullscreen = props.panel.presentation === "fullscreen")}
      />
    )
  }

  function App() {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: COMMAND,
          title: "Context breakdown",
          group: "Session",
          slash: { name: "context" },
          palette: true,
          run: openPanel,
        },
      ],
    }))
    createEffect(() => {
      const route = context.ui.router.current()
      const open = context.ui.panel.current()
      follow(route.type === "session" ? route.sessionID : undefined, open?.name === PANEL ? open.sessionID : undefined)
    })
    return null
  }

  context.ui.slot({ append: "app", render: () => <App /> })
  context.ui.slot({
    append: "session.panel",
    render: (panel) => (
      <Show when={panel.name === PANEL}>
        <Mounted panel={panel} />
      </Show>
    ),
  })
}

export default Plugin.define({ id: ID, setup })
