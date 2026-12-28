const segmenter = new Intl.Segmenter()

/** Terminal columns used by a string (wide characters count twice). */
export function textWidth(text: string) {
  if (typeof Bun !== "undefined") return Bun.stringWidth(text)
  return [...text].length
}

/** Cut to `width` columns, marking the cut with an ellipsis. */
export function truncate(text: string, width: number) {
  if (width <= 0) return ""
  if (textWidth(text) <= width) return text
  let out = ""
  for (const { segment } of segmenter.segment(text)) {
    if (textWidth(out + segment) > width - 1) break
    out += segment
  }
  return `${out}…`
}

/** Paths keep their end, which tells them apart. */
export function truncateLabel(text: string, width: number) {
  const clean = text.replace(/\s+/g, " ")
  if (!clean.includes("/") || clean.includes(" ") || textWidth(clean) <= width) return truncate(clean, width)
  if (width <= 1) return truncate(clean, width)
  let tail = clean
  while (textWidth(tail) > width - 1) tail = tail.slice(1)
  return `…${tail}`
}

export const padStart = (text: string, width: number) => " ".repeat(Math.max(0, width - textWidth(text))) + text
export const padEnd = (text: string, width: number) => text + " ".repeat(Math.max(0, width - textWidth(text)))

/**
 * Split `width` cells proportionally between values by cumulative rounding, so the parts never exceed
 * the whole. `total` is what the full width stands for.
 */
export function proportions(values: readonly number[], total: number, width: number) {
  let sum = 0
  let used = 0
  return values.map((value) => {
    sum += Math.max(0, value)
    const end = Math.min(width, total > 0 ? Math.round((sum / total) * width) : 0)
    const cells = end - used
    used = end
    return cells
  })
}
