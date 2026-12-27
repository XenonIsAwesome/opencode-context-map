// Fixture MCP server (stdio) with instructions, so the "MCP instructions" category shows up.
import { createInterface } from "node:readline"

const reply = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`)
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === "initialize")
    reply(id, {
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: "fixture", version: "1.0.0" },
      instructions: "Use the fixture tools to look up release notes. ".repeat(12),
    })
  else if (method === "tools/list")
    reply(id, { tools: [{ name: "notes", description: "Release notes", inputSchema: { type: "object", properties: {} } }] })
  else if (id !== undefined) reply(id, {})
})
