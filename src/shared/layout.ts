/** Geometry for the floating terminal switcher on the right edge of the window. */
export const CHIP_SIZE = 30
export const ROW_SIZE = 28
export const ROW_GAP = 4
export const EDGE_MARGIN = 8
const PANEL_GAP = 6

export const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)

/** Vertical room the chip can travel within a container of this height. */
export const dragRange = (containerHeight: number): number =>
  Math.max(0, containerHeight - CHIP_SIZE - 2 * EDGE_MARGIN)

/** Chip's top offset (px) for a saved fraction (0 = top, 1 = bottom). */
export const chipTop = (fraction: number, containerHeight: number): number =>
  EDGE_MARGIN + clamp01(fraction) * dragRange(containerHeight)

/** New fraction after dragging by `dy` px from `startFraction`. */
export function dragToFraction(startFraction: number, dy: number, containerHeight: number): number {
  const range = dragRange(containerHeight)
  return range === 0 ? 0 : clamp01(startFraction + dy / range)
}

export const panelHeight = (rows: number): number =>
  rows <= 0 ? 0 : rows * ROW_SIZE + (rows - 1) * ROW_GAP + PANEL_GAP

/** Open the column upward if it would overflow below and there's more room above. */
export function shouldAnchorUp(top: number, rows: number, containerHeight: number): boolean {
  const below = containerHeight - (top + CHIP_SIZE) - EDGE_MARGIN
  if (panelHeight(rows) <= below) return false
  const above = top - EDGE_MARGIN
  return above > below
}

/** Up to two letters for a small square: initials of the first two words, else the first two characters. */
export function abbreviate(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-_/]+/)
    .filter(Boolean)
  if (words.length === 0) return '?'
  // Work on whole characters (code points), not UTF-16 units, so emoji aren't split in half.
  const chars = (w: string): string[] => Array.from(w)
  const letters =
    words.length >= 2
      ? chars(words[0])[0] + chars(words[1])[0]
      : chars(words[0]).slice(0, 2).join('')
  return letters.toUpperCase()
}

/**
 * Which gap a dragged square would drop into, given the vertical midpoints of the rows.
 * 0 = before the first row, rows.length = after the last.
 */
export function insertionIndex(midpoints: readonly number[], y: number): number {
  const i = midpoints.findIndex((mid) => y < mid)
  return i === -1 ? midpoints.length : i
}

/**
 * Tallest the column may be so it never leaves the window: the room on the side it opens toward
 * (minus its margins), never smaller than ~2 rows so it stays usable in tiny windows.
 */
export function columnMaxHeight(top: number, containerHeight: number, up: boolean): number {
  const space = up ? top - EDGE_MARGIN : containerHeight - (top + CHIP_SIZE) - EDGE_MARGIN
  return Math.max(2 * ROW_SIZE + ROW_GAP, space - 2 * PANEL_GAP)
}

/**
 * The terminal order to preview while one is being dragged: the dragged id sits at `finalIndex`
 * (its slot), and everything else keeps its relative order and shifts to make room.
 */
export function previewOrder(
  ids: readonly string[],
  draggedId: string,
  finalIndex: number
): string[] {
  const from = ids.indexOf(draggedId)
  if (from === -1) return [...ids]
  const rest = ids.filter((id) => id !== draggedId)
  const at = Number.isFinite(finalIndex)
    ? Math.min(Math.max(Math.trunc(finalIndex), 0), rest.length)
    : from
  return [...rest.slice(0, at), draggedId, ...rest.slice(at)]
}

/** Convert "ends up at index `finalIndex`" into the gap index `reorderSession` expects. */
export function finalIndexToGap(from: number, finalIndex: number): number {
  return finalIndex > from ? finalIndex + 1 : finalIndex
}

export type TabDrop = { kind: 'merge'; id: string } | { kind: 'gap'; finalIndex: number }

/**
 * What a dragged workspace tab would do at horizontal position `x`, given the OTHER tabs' extents
 * in order. The middle band of a tab means "merge into it"; its outer parts and the gaps between
 * tabs mean "reorder", with `finalIndex` the dragged tab's position among the others.
 */
export function tabDropZone(
  others: readonly { id: string; left: number; right: number }[],
  x: number,
  mergeBand = 0.4
): TabDrop {
  for (let i = 0; i < others.length; i++) {
    const t = others[i]
    if (x < t.left || x > t.right) continue
    const f = (x - t.left) / Math.max(1, t.right - t.left)
    const lo = (1 - mergeBand) / 2
    if (f >= lo && f <= 1 - lo) return { kind: 'merge', id: t.id }
    return { kind: 'gap', finalIndex: f < 0.5 ? i : i + 1 }
  }
  return { kind: 'gap', finalIndex: others.filter((t) => (t.left + t.right) / 2 < x).length }
}
