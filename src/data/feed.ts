import { parseUsage, type Usage } from "./types"

export const UNSUPPORTED_MESSAGE =
  "This OpenCode server has no context usage API. Version 2.5.1 or later is needed."

export interface FeedState {
  readonly data?: Usage
  /** True until the first response or failure for the session. */
  readonly loading: boolean
  readonly error?: { readonly unsupported: boolean; readonly message: string }
}

export interface ServerEvent {
  readonly type: string
  readonly data?: unknown
}

export interface FeedOptions {
  readonly fetch: (sessionID: string) => Promise<unknown>
  readonly listen: (handler: (event: ServerEvent) => void) => () => void
  readonly throttleMs?: number
}

/** Events after which a session's context may differ. Streaming deltas are left out on purpose. */
const REFRESH_EVENTS = new Set([
  "session.agent.selected",
  "session.compaction.ended",
  "session.compaction.failed",
  "session.execution.failed",
  "session.execution.interrupted",
  "session.execution.started",
  "session.execution.succeeded",
  "session.idle",
  "session.inbox.delivered",
  "session.instructions.updated",
  "session.message.content.updated",
  "session.model.selected",
  "session.moved",
  "session.revert.cleared",
  "session.revert.committed",
  "session.revert.staged",
  "session.shell.ended",
  "session.shell.started",
  "session.skill.activated",
  "session.status",
  "session.step.ended",
  "session.step.failed",
  "session.step.started",
  "session.synthetic",
  "session.tool.failed",
  "session.tool.success",
  "session.usage.updated",
])

/** Not a session id, so a server that has the route refuses it with a JSON error without looking anything up. */
export const PROBE_SESSION = "context-map-probe"

const isNonJson = (error: unknown) => {
  const e = error as { name?: string; reason?: string } | undefined
  return e?.name === "ClientError" && e.reason === "UnsupportedContentType"
}

/**
 * A missing route answers without a JSON body (404) or with 501, which the client reports as below. A
 * non-JSON reply alone does not prove that, so the feed confirms it with a probe.
 */
export function classifyError(error: unknown, hadData: boolean): NonNullable<FeedState["error"]> {
  const e = error as { name?: string; reason?: string; message?: string; cause?: { status?: number } } | undefined
  const status = e?.cause?.status
  const unsupported =
    !hadData &&
    ((e?.name === "ClientError" &&
      (e.reason === "UnsupportedContentType" || status === 404 || status === 501)) ||
      (error instanceof TypeError && /contextUsage|experimental/.test(error.message)))
  return { unsupported, message: unsupported ? UNSUPPORTED_MESSAGE : (e?.message ?? String(error)) }
}

interface Entry {
  state: FeedState
  watchers: Set<(state: FeedState) => void>
  inFlight: boolean
  pending: boolean
  lastStart: number
  timer?: ReturnType<typeof setTimeout>
}

/**
 * Fetches usage for the sessions someone is looking at: at most one request per session at a time, bursts
 * coalesced to one per `throttleMs`, nothing at all (no requests, no listeners) while nobody watches.
 */
export function createFeed(options: FeedOptions) {
  const throttle = options.throttleMs ?? 500
  const entries = new Map<string, Entry>()
  let unlisten: (() => void) | undefined

  const publish = (entry: Entry, state: FeedState) => {
    entry.state = state
    for (const watcher of entry.watchers) watcher(state)
  }

  /** The client hides the status of a non-JSON reply, so ask the route something it answers in JSON. */
  async function routeAnswers() {
    try {
      await options.fetch(PROBE_SESSION)
      return true
    } catch (error) {
      return !classifyError(error, false).unsupported
    }
  }

  async function run(sessionID: string, entry: Entry) {
    entry.inFlight = true
    entry.pending = false
    entry.lastStart = Date.now()
    try {
      const data = parseUsage(await options.fetch(sessionID))
      // Nobody is showing this session any more: the response is discarded.
      if (entry.watchers.size > 0) publish(entry, { data, loading: false })
    } catch (error) {
      let failure = classifyError(error, !!entry.state.data)
      if (failure.unsupported && isNonJson(error) && (await routeAnswers()))
        failure = { unsupported: false, message: (error as Error).message ?? String(error) }
      if (entry.watchers.size > 0) publish(entry, { data: entry.state.data, loading: false, error: failure })
    } finally {
      entry.inFlight = false
      if (entry.pending && entry.watchers.size > 0) request(sessionID, entry)
    }
  }

  function request(sessionID: string, entry: Entry, immediately = false) {
    if (entry.inFlight) {
      entry.pending = true
      return
    }
    const wait = immediately ? 0 : entry.lastStart + throttle - Date.now()
    if (wait <= 0) {
      clearTimeout(entry.timer)
      entry.timer = undefined
      void run(sessionID, entry)
      return
    }
    entry.timer ??= setTimeout(() => {
      entry.timer = undefined
      request(sessionID, entry)
    }, wait)
  }

  function onEvent(event: ServerEvent) {
    const reconnected = event.type === "server.connected"
    if (!reconnected && !REFRESH_EVENTS.has(event.type)) return
    const sessionID = (event.data as { sessionID?: string } | undefined)?.sessionID
    for (const [id, entry] of entries)
      if (entry.watchers.size > 0 && (reconnected || id === sessionID)) request(id, entry)
  }

  return {
    watch(sessionID: string, watcher: (state: FeedState) => void) {
      let entry = entries.get(sessionID)
      if (!entry) {
        entry = { state: { loading: true }, watchers: new Set(), inFlight: false, pending: false, lastStart: 0 }
        entries.set(sessionID, entry)
      }
      const current = entry
      current.watchers.add(watcher)
      unlisten ??= options.listen(onEvent)
      watcher(current.state)
      request(sessionID, current)
      return {
        refresh: () => {
          if (current.watchers.has(watcher)) request(sessionID, current, true)
        },
        close: () => {
          current.watchers.delete(watcher)
          if (current.watchers.size === 0) {
            clearTimeout(current.timer)
            current.timer = undefined
            current.pending = false
          }
          if ([...entries.values()].every((e) => e.watchers.size === 0)) {
            unlisten?.()
            unlisten = undefined
          }
        },
      }
    },
  }
}

export type Feed = ReturnType<typeof createFeed>
