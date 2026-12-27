/** The subset of `GET /api/experimental/session/:id/context/usage` this plugin reads. Every field is optional except `buckets`. */
export interface UsageItem {
  id?: string
  label?: string
  tokens?: number
  chars?: number
  inTok?: number
  outTok?: number
  ref?: { kind?: string; source?: string; name?: string }
}

export interface UsageBucket {
  id: string
  tokens?: number
  count?: number
  inTok?: number
  outTok?: number
  items?: UsageItem[]
}

export interface UsagePart {
  label?: string
  source?: string
  chars?: number
  tokens?: number
}

export interface UsageStep {
  prompt?: number
  input?: number
  delta?: number
  cacheRead?: number
  cacheWrite?: number
  primary?: string
  label?: string
}

export interface CacheTokens {
  input?: number
  cacheRead?: number
  cacheWrite?: number
}

export interface UsageWindow {
  measured?: number
  limit?: number
  compactionTrigger?: number
  reserve?: number
  model?: { providerID?: string; id?: string }
}

export interface Usage {
  compacted?: boolean
  estimatedTotal?: number
  window?: UsageWindow
  cache?: { last?: CacheTokens; session?: CacheTokens; misses?: number }
  media?: { count?: number; bytes?: number; dims?: { width?: number; height?: number; mime?: string }[] }
  prompt?: { system?: UsagePart[]; tools?: UsagePart[] }
  buckets: UsageBucket[]
  steps?: UsageStep[]
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * The one place the response shape is checked: the endpoint is experimental. Throws on a shape we cannot read,
 * drops unusable entries, and tolerates extra or missing optional fields.
 */
export function parseUsage(value: unknown): Usage {
  if (!isObject(value) || !Array.isArray(value.buckets))
    throw new Error("Unexpected response from the context usage API (incompatible OpenCode version?).")
  const objects = (list: unknown) => (Array.isArray(list) ? list.filter(isObject) : [])
  const object = (entry: unknown) => (isObject(entry) ? entry : undefined)
  const prompt = object(value.prompt)
  const media = object(value.media)
  return {
    ...value,
    window: object(value.window),
    cache: object(value.cache),
    media: media && { ...media, dims: objects(media.dims) },
    prompt: prompt && { system: objects(prompt.system), tools: objects(prompt.tools) },
    buckets: objects(value.buckets)
      .filter((bucket) => typeof bucket.id === "string")
      .map((bucket) => ({ ...bucket, items: objects(bucket.items) })),
    steps: objects(value.steps),
  } as unknown as Usage
}
