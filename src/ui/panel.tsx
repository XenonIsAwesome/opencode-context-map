/** @jsxImportSource @opentui/solid */
import type { ScrollBoxRenderable } from "@opentui/core"
import type { Context, PanelInput } from "@opencode/plugin/tui/context"
import { useTerminalDimensions } from "@opentui/solid"
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js"
import { fmtPct, fmtTok, resolveLimit, snapshotFromServer } from "../data/analyze"
import { UNATTRIBUTED } from "../data/categories"
import type { Feed, FeedState } from "../data/feed"
import { mapRows } from "../layout/sizing"
import { type Mode, MODES, stripWindow } from "../layout/strip"
import { truncate } from "../layout/text"
import { Header } from "./header"
import { CategoryRow, ItemLine, SectionHeader, unattributedNote } from "./lists"
import { ContextMap, OTHER, layoutMap } from "./map"
import { type Model, type Row, deriveModel } from "./model"
import { BOLD, leftClick } from "./parts"
import { Strip } from "./strip"
import { ROOT, STRIP, type ViewState } from "./view-state"

export interface PanelProps {
  context: Context
  panel: PanelInput
  feed: Feed
  view: ViewState
  /** The strip mode, persisted by the caller. */
  mode: () => Mode
  setMode: (mode: Mode) => void
  onToggleFullscreen?: () => void
}

export function sessionIDOf(context: Context, panel: PanelInput) {
  if (panel.sessionID) return panel.sessionID
  // Some OpenCode versions pass no session to the slot.
  const route = context.ui.router.current()
  return route.type === "session" ? route.sessionID : ""
}

export function ContextPanel(props: PanelProps) {
  const { context, view } = props
  const theme = () => context.theme
  const themeMode = () => context.themeMode
  const dimensions = useTerminalDimensions()
  const sessionID = sessionIDOf(context, props.panel)
  let scroll: ScrollBoxRenderable | undefined

  const [feed, setFeed] = createSignal<FeedState>({ loading: true })
  const handle = sessionID ? props.feed.watch(sessionID, setFeed) : undefined
  onCleanup(() => handle?.close())

  const session = () => context.data.session.get(sessionID)
  const location = () => session()?.location ?? context.location ?? context.data.location.default()
  createEffect(() => {
    // The catalog backs up the context limit when the server does not report one.
    void context.data.location.model.sync(location())?.catch?.(() => {})
  })

  const snapshot = createMemo(() => {
    const data = feed().data
    if (!data) return
    const catalog = (providerID: string, modelID: string) =>
      context.data.location.model.list(location())?.find((m) => m.providerID === providerID && m.id === modelID)?.limit
        ?.context
    return snapshotFromServer(data, resolveLimit(data.window, session()?.model, catalog))
  })
  const model = createMemo<Model | undefined>(() => {
    const snap = snapshot()
    return snap && deriveModel(snap)
  })
  const shown = createMemo(() => {
    const value = model()
    return value && !value.empty ? value : undefined
  })

  // Content width: a column of padding on each side and one for the scrollbar.
  const width = () => Math.max(10, props.panel.width - 3)
  const rows = () => mapRows(props.panel.width, dimensions().height)
  const otherRows = createMemo(() => {
    const value = shown()
    if (!value || !rows()) return []
    const other = layoutMap(value, width(), rows()).find((block) => block.item.kind === "other")?.item
    return other?.kind === "other" ? [...other.items].sort((a, b) => b.tokens - a.tokens) : []
  })
  const listRows = () => {
    const value = shown()
    if (!value) return []
    const own = value.sections.flatMap((section) => section.rows)
    return value.unattributed ? [...own, value.unattributed] : own
  }
  const frame = () => view.frame()
  const rowByID = (id: string): Row | undefined =>
    listRows().find((row) => row.id === id) ?? shown()?.blocks.find((row) => row.id === id)
  const current = () => rowByID(frame().id)
  const items = createMemo(() => [...(current()?.bucket?.items ?? [])].sort((a, b) => b.tokens - a.tokens))
  // Items are selected by identity, so the selection stays on one when a refresh re-sorts them.
  const itemKeys = createMemo(() => {
    const seen = new Map<string, number>()
    return items().map((item) => {
      const id = item.id || item.label
      const n = seen.get(id) ?? 0
      seen.set(id, n + 1)
      return n ? `${id}#${n}` : id
    })
  })

  /** What the keyboard can select in the current view, top to bottom. */
  const targets = createMemo(() => {
    if (!shown()) return []
    if (frame().id === OTHER) return otherRows().map((row) => row.id)
    if (frame().id !== ROOT) return itemKeys()
    return [...(otherRows().length ? [OTHER] : []), STRIP, ...listRows().map((row) => row.id)]
  })
  const selected = createMemo(() => {
    const list = targets()
    const wanted = frame().selected
    if (wanted && list.includes(wanted)) return wanted
    return (frame().id === ROOT ? listRows()[0]?.id : undefined) ?? list[0]
  })

  const elementID = (target: string) =>
    target === STRIP ? "ocm-strip" : target === OTHER ? "ocm-map" : frame().id === ROOT || frame().id === OTHER ? `ocm-row-${target}` : `ocm-item-${target}`

  const reveal = (target: string) => {
    if (targets()[0] === target) scroll?.scrollTo(0)
    else scroll?.scrollChildIntoView(elementID(target))
  }
  const move = (step: number) => {
    const list = targets()
    const next = list[Math.max(0, Math.min(list.length - 1, list.indexOf(selected() ?? "") + step))]
    if (next === undefined) return
    view.select(next)
    reveal(next)
  }
  let restore: ReturnType<typeof setTimeout> | undefined
  const restoreScroll = () => {
    clearTimeout(restore)
    // The new view has to be laid out before it can be scrolled.
    restore = setTimeout(() => scroll?.scrollTo(frame().scroll), 30)
  }
  const open = (id: string) => {
    if (id === STRIP) return view.select(STRIP)
    view.select(id)
    view.saveScroll(scroll?.scrollTop ?? 0)
    view.push(id)
    restoreScroll()
  }
  const back = () => {
    if (view.state.stack.length === 1) return props.panel.close()
    view.pop()
    restoreScroll()
  }
  const enter = () => {
    const target = selected()
    if (target === undefined || target === STRIP) return
    if (frame().id === ROOT || frame().id === OTHER) open(target)
  }
  const scrollStrip = (step: number) => {
    const count = shown() ? (snapshot()?.steps.length ?? 0) : 0
    view.scrollStrip(stripWindow(count, width(), view.state.stripOffset + step).offset)
  }
  const horizontal = (direction: -1 | 1) =>
    frame().id === ROOT && selected() === STRIP ? scrollStrip(-direction) : move(direction)
  const nextMode = () => props.setMode(MODES[(MODES.indexOf(props.mode()) + 1) % MODES.length]!)

  context.keymap.layer(() => ({
    enabled: () => props.panel.focused,
    priority: 10,
    commands: [
      { bind: "up,k", title: "Previous", run: () => move(-1) },
      { bind: "down,j", title: "Next", run: () => move(1) },
      { bind: "left", title: "Left", run: () => horizontal(-1) },
      { bind: "right", title: "Right", run: () => horizontal(1) },
      { bind: "return", title: "Open", run: enter },
      { bind: "escape,backspace", title: "Back", run: back },
      { bind: "m", title: "Chart mode", run: nextMode },
      {
        bind: "f",
        title: "Full screen",
        run: () => {
          props.panel.toggleFullscreen()
          props.onToggleFullscreen?.()
        },
      },
      { bind: "r", title: "Refresh", run: () => handle?.refresh() },
    ],
  }))

  onMount(restoreScroll)
  onCleanup(() => {
    clearTimeout(restore)
    if (scroll && !scroll.isDestroyed) view.saveScroll(scroll.scrollTop)
  })
  // A first response arriving late must not lose a remembered position.
  // Memoized: `on` reruns whenever its source is recomputed, and every refresh recomputes the model.
  const ready = createMemo(() => !!model())
  createEffect(on(ready, (value) => value && restoreScroll(), { defer: true }))

  const error = () => feed().error
  const hint = () => {
    if (!props.panel.focused) return "click to use keys"
    const full = frame().id === ROOT ? "↑↓ select · ⏎ open · esc close · m mode · f full · r refresh" : "↑↓ select · ⏎ open · esc back · f full · r refresh"
    return width() >= full.length ? full : "↑↓ ⏎ esc m f r"
  }
  const figure = (value: number) => `${model()?.estimated ? "~" : ""}${fmtTok(value)}`

  const categoryRow = (row: () => Row) => (
    <CategoryRow
      theme={theme()}
      mode={themeMode()}
      row={row()}
      width={width()}
      used={model()?.used ?? 1}
      estimated={!!model()?.estimated}
      selected={selected() === row().id}
      onPress={() => open(row().id)}
    />
  )
  // Rows are keyed by id, so a refresh updates them in place instead of rebuilding the list.
  const rowList = (list: () => Row[]) => (
    <For each={list().map((row) => row.id)}>{(id) => categoryRow(() => list().find((row) => row.id === id)!)}</For>
  )

  const BackLink = (p: { title: string }) => (
    <box flexDirection="row" gap={1} flexShrink={0}>
      <box onMouseUp={leftClick(back)}>
        <text fg={theme().text.muted} selectable={false}>
          ‹ Back
        </text>
      </box>
      <text fg={theme().text.base} attributes={BOLD} wrapMode="none">
        {truncate(p.title, width() - 7)}
      </text>
    </box>
  )

  const Overview = () => (
    <Show when={shown()}>
      {(value) => (
        <box flexShrink={0}>
          <Header theme={theme()} mode={themeMode()} model={value()} snapshot={snapshot()!} width={width()} />
          <Show when={rows() > 0 && value().blocks.length > 0}>
            <box marginTop={1} flexShrink={0}>
              <ContextMap
                theme={theme()}
                mode={themeMode()}
                model={value()}
                width={width()}
                height={rows()}
                selected={selected()}
                onOpen={open}
              />
            </box>
          </Show>
          <Strip
            theme={theme()}
            themeMode={themeMode()}
            steps={snapshot()!.steps}
            mode={props.mode()}
            width={width()}
            offset={view.state.stripOffset}
            selected={selected() === STRIP}
            onMode={props.setMode}
            onSelect={() => view.select(STRIP)}
          />
          <For each={value().sections.map((section) => section.id)}>
            {(id) => {
              const section = () => value().sections.find((s) => s.id === id)!
              return (
                <box flexShrink={0}>
                  <SectionHeader theme={theme()} title={section().title} total={figure(section().total)} width={width()} />
                  {rowList(() => section()?.rows ?? [])}
                </box>
              )
            }}
          </For>
          <Show when={value().unattributed}>
            {(row) => (
              <box flexShrink={0}>
                <text fg={theme().text.faint} wrapMode="none" selectable={false}>
                  {"━".repeat(width())}
                </text>
                {categoryRow(row)}
              </box>
            )}
          </Show>
          <Show when={value().mediaNote}>
            <text fg={theme().text.muted}>{value().mediaNote}</text>
          </Show>
        </box>
      )}
    </Show>
  )

  const Detail = () => (
    <box flexShrink={0}>
      <BackLink title={current()?.label ?? frame().id} />
      <Show when={current()} fallback={<text fg={theme().text.muted}>No longer in the context.</text>}>
        {(row) => (
          <box flexShrink={0}>
            <text fg={theme().text.muted} wrapMode="word">
              {`${figure(row().tokens)} tokens${row().share == null ? "" : ` · ${fmtPct(row().share!)} of used context`}`}
            </text>
            <Show when={row().bucket?.inTok != null || row().bucket?.outTok != null}>
              <text fg={theme().text.muted}>{`${fmtTok(row().bucket?.inTok ?? 0)} in · ${fmtTok(row().bucket?.outTok ?? 0)} out`}</text>
            </Show>
            <Show when={row().id === UNATTRIBUTED}>
              <text fg={theme().text.faint} wrapMode="word">
                {unattributedNote}
              </text>
            </Show>
            <box marginTop={1} flexShrink={0}>
              <For each={itemKeys()}>
                {(key) => (
                  <Show when={items()[itemKeys().indexOf(key)]}>
                    {(item) => (
                      <ItemLine
                        theme={theme()}
                        id={key}
                        width={width()}
                        selected={selected() === key}
                        onPress={() => view.select(key)}
                        item={{
                          label: item().label || item().id,
                          tokens: fmtTok(item().tokens),
                          share: fmtPct(item().tokens / Math.max(1, row().bucket!.estTok)),
                          detail:
                            item().inTok != null || item().outTok != null
                              ? `${fmtTok(item().inTok ?? 0)} in · ${fmtTok(item().outTok ?? 0)} out`
                              : undefined,
                        }}
                      />
                    )}
                  </Show>
                )}
              </For>
            </box>
            <Show when={(row().bucket?.count ?? 0) > items().length}>
              <text fg={theme().text.faint}>{`${row().bucket!.count - items().length} more not shown`}</text>
            </Show>
          </box>
        )}
      </Show>
    </box>
  )

  return (
    <box width="100%" height="100%" paddingLeft={1} paddingRight={1}>
      <scrollbox
        ref={(value: ScrollBoxRenderable) => (scroll = value)}
        flexGrow={1}
        minHeight={0}
        scrollX={false}
        verticalScrollbarOptions={{ trackOptions: { foregroundColor: theme().scrollbar.base, backgroundColor: "transparent" } }}
      >
        <Show when={error()}>
          {(failure) => (
            <box flexShrink={0}>
              <text fg={theme().text.feedback.error.base} wrapMode="word">
                {failure().unsupported ? failure().message : `${feed().data ? "Stale · " : ""}${failure().message}`}
              </text>
              <Show when={!failure().unsupported}>
                <text fg={theme().text.muted}>press r to retry</text>
              </Show>
            </box>
          )}
        </Show>
        <Switch>
          <Match when={!feed().data && feed().loading}>
            <text fg={theme().text.muted}>Loading context…</text>
          </Match>
          <Match when={model()?.empty}>
            <text fg={theme().text.base}>No context yet</text>
            <text fg={theme().text.muted} wrapMode="word">
              Send a message to see what fills the window.
            </text>
          </Match>
          <Match when={frame().id === ROOT}>
            <Overview />
          </Match>
          <Match when={frame().id === OTHER}>
            <BackLink title="Other" />
            {rowList(otherRows)}
          </Match>
          <Match when={true}>
            <Detail />
          </Match>
        </Switch>
      </scrollbox>
      <text fg={theme().text.faint} wrapMode="none" flexShrink={0}>
        {truncate(hint(), width())}
      </text>
    </box>
  )
}
