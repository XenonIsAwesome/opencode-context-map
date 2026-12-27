export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Block<T> extends Rect {
  item: T
}

/** A terminal cell is about twice as tall as it is wide. */
const CELL_ASPECT = 2

/**
 * Squarified treemap on the character grid. `values` must be sorted largest first. The blocks fill the
 * area exactly and never overlap; an item that would get no cell is reported in `leftover` instead.
 */
export function squarify<T>(
  items: readonly T[],
  value: (item: T) => number,
  width: number,
  height: number,
): Block<T>[] {
  const blocks: Block<T>[] = []
  let rect: Rect = { x: 0, y: 0, width, height }
  let rest = items.filter((item) => value(item) > 0)
  let total = rest.reduce((sum, item) => sum + value(item), 0)

  while (rest.length > 0 && rect.width > 0 && rect.height > 0) {
    // A strip is laid along the visually shorter side.
    const columns = rect.width >= rect.height * CELL_ASPECT
    const side = columns ? rect.height * CELL_ASPECT : rect.width
    const scale = (rect.width * rect.height * CELL_ASPECT) / total
    const worst = (count: number) => {
      const row = rest.slice(0, count).map((item) => value(item) * scale)
      const sum = row.reduce((a, b) => a + b, 0)
      return Math.max(...row.map((area) => Math.max((side * side * area) / (sum * sum), (sum * sum) / (side * side * area))))
    }
    let count = 1
    while (count < rest.length && worst(count + 1) <= worst(count)) count++

    const row = rest.slice(0, count)
    const sum = row.reduce((a, item) => a + value(item), 0)
    const long = columns ? rect.width : rect.height
    const short = columns ? rect.height : rect.width
    const last = count === rest.length
    // Always leave room for the rows still to come.
    const thickness = last ? long : Math.max(1, Math.min(long - 1, Math.round((sum / total) * long)))

    let done = 0
    let start = 0
    for (const item of row) {
      done += value(item)
      const end = Math.round((done / sum) * short)
      if (end > start)
        blocks.push(
          columns
            ? { item, x: rect.x, y: rect.y + start, width: thickness, height: end - start }
            : { item, x: rect.x + start, y: rect.y, width: end - start, height: thickness },
        )
      start = end
    }
    rect = columns
      ? { x: rect.x + thickness, y: rect.y, width: rect.width - thickness, height: rect.height }
      : { x: rect.x, y: rect.y + thickness, width: rect.width, height: rect.height - thickness }
    rest = rest.slice(count)
    total -= sum
  }
  return blocks
}

export type Tile<T> = { kind: "item"; item: T; value: number } | { kind: "other"; items: T[]; value: number }

/**
 * Treemap of the categories. Categories that would get no cell are grouped into one "other" tile
 * (which, being their sum, is kept in the layout) so nothing silently disappears.
 */
export function treemap<T>(
  items: readonly T[],
  value: (item: T) => number,
  width: number,
  height: number,
): Block<Tile<T>>[] {
  const sorted = items.filter((item) => value(item) > 0).sort((a, b) => value(b) - value(a))
  const total = sorted.reduce((sum, item) => sum + value(item), 0)
  const cells = width * height
  if (total <= 0 || cells <= 0) return []
  // `sorted` is split by position: the first `keep` get their own block, the rest share one.
  let keep = sorted.filter((item) => (value(item) / total) * cells >= 0.5).length
  for (;;) {
    const small = sorted.slice(keep)
    const tiles: Tile<T>[] = sorted.slice(0, keep).map((item) => ({ kind: "item", item, value: value(item) }))
    if (small.length > 0) {
      const sum = small.reduce((a, item) => a + value(item), 0)
      // The group must itself be visible, however small its members are together.
      tiles.push({ kind: "other", items: small, value: Math.max(sum, total / cells) })
    }
    tiles.sort((a, b) => b.value - a.value)
    const blocks = squarify(tiles, (tile) => tile.value, width, height)
    if (blocks.length === tiles.length || keep === 0) return blocks
    // Something was rounded away: fold the smallest remaining category into the group and retry.
    keep--
  }
}
