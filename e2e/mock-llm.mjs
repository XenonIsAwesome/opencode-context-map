// Minimal OpenAI-compatible model server for tests. No keys, no network.
// Prompt keywords: "tool:read", "tool:shell" make it call that tool once; "slow" streams slowly.
import { createServer } from "node:http"
import { appendFileSync } from "node:fs"

const port = Number(process.env.MOCK_PORT ?? 4999)
const text = (m) => (typeof m?.content === "string" ? m.content : (m?.content ?? []).map((p) => p.text ?? "").join(" "))
const size = (v) => Math.ceil(JSON.stringify(v ?? "").length / 3.5)

createServer(async (req, res) => {
  let body = ""
  for await (const chunk of req) body += chunk
  if (process.env.MOCK_LOG) appendFileSync(process.env.MOCK_LOG, `${req.method} ${req.url} ${body}\n`)
  if (req.url.endsWith("/models")) {
    res.setHeader("content-type", "application/json")
    return res.end(JSON.stringify({ object: "list", data: [{ id: "mock-model", object: "model" }] }))
  }
  const input = JSON.parse(body || "{}")
  const messages = input.messages ?? []
  const lastUser = messages.findLastIndex((m) => m.role === "user")
  const prompt = text(messages[lastUser])
  const answered = messages.slice(lastUser + 1).some((m) => m.role === "tool")
  const names = (input.tools ?? []).map((t) => t.function?.name)
  const wanted = /tool:(\w+)/.exec(prompt)?.[1]
  const call = wanted && !answered && names.includes(wanted) ? wanted : undefined
  const args = { read: { path: "big.txt" }, shell: { command: "seq 1 400", description: "count" } }
  const prompt_tokens = size(messages) + size(input.tools)
  // Compaction only accepts a summary that follows its template.
  const summary = [
    "## Objective",
    "- try the plugin",
    "## Work State",
    "### Completed",
    ...Array.from({ length: 12 }, (_, i) => `- mock step ${i + 1} done`),
    "## Next Move",
    "1. (none)",
  ].join("\n")
  const reply = text(messages.at(-1)).includes("<template>")
    ? summary
    : `Mock reply. ${"lorem ipsum dolor sit amet ".repeat(30)}`
  const completion_tokens = call ? 30 : size(reply)
  const usage = {
    prompt_tokens,
    completion_tokens,
    total_tokens: prompt_tokens + completion_tokens,
    prompt_tokens_details: { cached_tokens: messages.length > 2 ? Math.floor(prompt_tokens * 0.6) : 0 },
  }
  const delta = call
    ? { tool_calls: [{ index: 0, id: `call_${messages.length}`, type: "function", function: { name: call, arguments: JSON.stringify(args[call] ?? {}) } }] }
    : { content: reply }
  const chunk = (choices, extra = {}) =>
    `data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 0, model: "mock-model", choices, ...extra })}\n\n`
  res.writeHead(200, { "content-type": "text/event-stream" })
  res.write(chunk([{ index: 0, delta: { role: "assistant" }, finish_reason: null }]))
  if (/slow/.test(prompt)) await new Promise((r) => setTimeout(r, 3000))
  res.write(chunk([{ index: 0, delta, finish_reason: null }]))
  res.write(chunk([{ index: 0, delta: {}, finish_reason: call ? "tool_calls" : "stop" }]))
  res.write(chunk([], { usage }))
  res.end("data: [DONE]\n\n")
}).listen(port, "127.0.0.1", () => console.log(`mock llm on ${port}`))
