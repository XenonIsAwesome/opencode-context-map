/** Below these the block map is replaced by the lists (see README). */
export const MIN_MAP_WIDTH = 36
export const MIN_MAP_ROWS = 8
const MAX_MAP_ROWS = 16
/** Terminal rows taken by the header, the strip and the key hint. */
const CHROME_ROWS = 16

/** Rows available to the map, or 0 when the list fallback applies. */
export function mapRows(panelWidth: number, terminalHeight: number) {
  const rows = Math.min(MAX_MAP_ROWS, terminalHeight - CHROME_ROWS)
  return panelWidth >= MIN_MAP_WIDTH && rows >= MIN_MAP_ROWS ? rows : 0
}
