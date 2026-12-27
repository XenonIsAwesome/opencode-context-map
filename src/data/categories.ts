import { type Bucket, type Snapshot, hasNonImageMedia } from "./analyze"

export const SESSION_IDS = ["compaction", "shell", "agents", "codemode", "files", "media", "chat", "reasoning", "notices"]
export const SETUP_IDS = ["skills", "cm_catalog", "mcp", "agents_local", "agents_global", "baseline"]
export const UNATTRIBUTED = "unattributed"

const LABELS: Record<string, [label: string, short?: string]> = {
  compaction: ["Checkpoint"],
  shell: ["Shell"],
  agents: ["Subagents"],
  codemode: ["Code Mode"],
  files: ["Files"],
  media: ["Images"],
  chat: ["Messages"],
  reasoning: ["Thinking"],
  notices: ["Notices"],
  skills: ["Skills"],
  cm_catalog: ["Tool catalog", "Catalog"],
  mcp: ["MCP instructions", "MCP"],
  agents_local: ["AGENTS.md (project)", "Project AGENTS"],
  agents_global: ["AGENTS.md (global)", "Global AGENTS"],
  baseline: ["System"],
  [UNATTRIBUTED]: ["Unattributed"],
}

export const sectionOf = (id: string): "session" | "setup" => (SETUP_IDS.includes(id) ? "setup" : "session")

export function categoryLabel(bucket: Bucket, media: Snapshot["media"]) {
  if (bucket.id === "agents_global" && bucket.count > 1) return `AGENTS.md (${bucket.count} global)`
  if (bucket.id === "agents_local" && bucket.count > 1) return `AGENTS.md (${bucket.count} dirs)`
  if (bucket.id === "media" && hasNonImageMedia(bucket, media)) return "Media"
  return LABELS[bucket.id]?.[0] ?? bucket.id
}

/** Label for tight spaces (map blocks). */
export function shortLabel(bucket: Bucket, media: Snapshot["media"]) {
  return LABELS[bucket.id]?.[1] ?? categoryLabel(bucket, media)
}
