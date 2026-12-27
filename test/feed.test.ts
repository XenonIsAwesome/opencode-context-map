import { describe, expect, test } from "bun:test"
import { PROBE_SESSION, UNSUPPORTED_MESSAGE, type FeedState, type ServerEvent, classifyError, createFeed } from "../src/data/feed"
import { createFollower } from "../src/data/follow"

function harness(respond: (n: number) => Promise<unknown> = async () => ({ buckets: [] })) {
  const calls: string[] = []
  const listeners = new Set<(event: ServerEvent) => void>()
  let running = 0
  let peak = 0
  const feed = createFeed({
    throttleMs: 40,
    fetch: async (sessionID) => {
      calls.push(sessionID)
      peak = Math.max(peak, ++running)
      try {
        return await respond(calls.length)
      } finally {
        running--
      }
    },
    listen: (handler) => {
      listeners.add(handler)
      return () => listeners.delete(handler)
    },
  })
  const emit = (type: string, sessionID = "a") => listeners.forEach((l) => l({ type, data: { sessionID } }))
  return { feed, calls, listeners, emit, peak: () => peak }
}
const wait = (ms: number) => Bun.sleep(ms)

describe("feed", () => {
  test("coalesces bursts and ends with one final refresh", async () => {
    const h = harness()
    h.feed.watch("a", () => {})
    await wait(5)
    for (let i = 0; i < 20; i++) h.emit("session.step.ended")
    h.emit("session.execution.succeeded")
    await wait(150)
    expect(h.calls).toHaveLength(2)
  })
  test("never two requests for one session at once, even across reopening", async () => {
    const h = harness(() => wait(100).then(() => ({ buckets: [] })))
    const first = h.feed.watch("a", () => {})
    first.close()
    const second = h.feed.watch("a", () => {})
    second.refresh()
    await wait(300)
    expect(h.peak()).toBe(1)
  })
  test("ignores other sessions and streaming deltas", async () => {
    const h = harness()
    h.feed.watch("a", () => {})
    await wait(5)
    h.emit("session.step.ended", "b")
    h.emit("session.text.delta")
    await wait(80)
    expect(h.calls).toEqual(["a"])
  })
  test("when nobody watches: no requests, no listeners, late responses dropped", async () => {
    const h = harness(() => wait(30).then(() => ({ buckets: [] })))
    const seen: FeedState[] = []
    const handle = h.feed.watch("a", (s) => seen.push(s))
    h.emit("session.step.ended")
    handle.close()
    expect(h.listeners.size).toBe(0)
    await wait(120)
    expect(h.calls).toHaveLength(1)
    expect(seen).toEqual([{ loading: true }])
  })
  test("keeps the last good data and marks the failure", async () => {
    const h = harness(async (n) => {
      if (n > 1) throw new Error("boom")
      return { buckets: [] }
    })
    const seen: FeedState[] = []
    const handle = h.feed.watch("a", (s) => seen.push(s))
    await wait(5)
    handle.refresh()
    await wait(5)
    expect(seen.at(-1)).toMatchObject({ loading: false, data: { buckets: [] }, error: { message: "boom", unsupported: false } })
  })
  test("a server without the endpoint is told apart", () => {
    const clientError = (reason: string, status?: number) => ({ name: "ClientError", reason, cause: status ? { status } : undefined })
    for (const error of [clientError("UnsupportedContentType"), clientError("UnexpectedStatus", 501), clientError("UnexpectedStatus", 404)])
      expect(classifyError(error, false)).toEqual({ unsupported: true, message: UNSUPPORTED_MESSAGE })
    expect(classifyError({ name: "SessionNotFoundError", message: "gone" }, false)).toEqual({ unsupported: false, message: "gone" })
    expect(classifyError(clientError("UnexpectedStatus", 502), false).unsupported).toBe(false)
    expect(classifyError(clientError("UnsupportedContentType"), true).unsupported).toBe(false)
  })
})

describe("non-JSON replies", () => {
  const nonJson = { name: "ClientError", reason: "UnsupportedContentType", message: "UnsupportedContentType" }
  const run = async (probe: () => Promise<unknown>) => {
    const calls: string[] = []
    const feed = createFeed({
      fetch: async (sessionID) => {
        calls.push(sessionID)
        if (sessionID === PROBE_SESSION) return probe()
        throw nonJson
      },
      listen: () => () => {},
    })
    let state: FeedState | undefined
    feed.watch("a", (s) => (state = s))
    await wait(20)
    return { error: state!.error, calls }
  }

  test("mean a missing endpoint when the probe gets no JSON either", async () => {
    const result = await run(async () => {
      throw nonJson
    })
    expect(result.error).toEqual({ unsupported: true, message: UNSUPPORTED_MESSAGE })
    expect(result.calls).toEqual(["a", PROBE_SESSION])
  })
  test("are an ordinary failure when the route answers the probe", async () => {
    const result = await run(async () => {
      throw { name: "InvalidRequestError", message: 'Expected a string starting with "ses"' }
    })
    expect(result.error).toEqual({ unsupported: false, message: "UnsupportedContentType" })
  })
})

describe("follower", () => {
  const follower = () => {
    let opened = 0
    return { step: createFollower({ open: () => opened++ }), opened: () => opened }
  }
  test("reopens in the next session, also by way of the home screen", () => {
    const f = follower()
    f.step("a", "a")
    f.step(undefined, "a")
    f.step(undefined, undefined)
    f.step("b", undefined)
    expect(f.opened()).toBe(1)
  })
  test("reopens on a direct switch and when coming back", () => {
    const f = follower()
    f.step("a", "a")
    f.step("b", "a")
    f.step("b", "b")
    f.step(undefined, undefined)
    f.step("b", undefined)
    expect(f.opened()).toBe(2)
  })
  test("stays closed once the user closed it", () => {
    const f = follower()
    f.step("a", "a")
    f.step("a", undefined)
    f.step("b", undefined)
    f.step("a", undefined)
    expect(f.opened()).toBe(0)
  })
})
