import type { RGBA } from "@opentui/core"
import type { ResolvedTheme } from "@opencode/theme/tui"
import { UNATTRIBUTED } from "../data/categories"

/** A category's colour depends only on its position here, so it never changes between refreshes or sessions. */
const ORDER = [
  "chat", "files", "shell", "baseline", "cm_catalog", "skills", "reasoning", "agents",
  "codemode", "mcp", "agents_local", "agents_global", "media", "compaction", "notices",
]
// On a hue scale 900 blends into the background in either mode, so only the low and middle steps are used.
const SHADES = { dark: [500, 400, 300], light: [400, 300, 200] } as const

/** Theme colour of a category: its categorical hue, then another shade once the hues run out. */
export function categoryColor(theme: ResolvedTheme, mode: "dark" | "light", id: string): RGBA {
  if (id === UNATTRIBUTED) return theme.text.faint
  const index = ORDER.indexOf(id)
  const hues = theme.categorical
  if (index < 0 || hues.length === 0) return theme.text.muted
  return hues[index % hues.length]![SHADES[mode][Math.floor(index / hues.length) % 3]!]
}

const luminance = (c: RGBA) => {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b)
}
const contrast = (a: RGBA, b: RGBA) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

/** The theme colour that reads best on a filled block. */
export function textOn(theme: ResolvedTheme, fill: RGBA) {
  return contrast(theme.text.base, fill) >= contrast(theme.background.base, fill) ? theme.text.base : theme.background.base
}
