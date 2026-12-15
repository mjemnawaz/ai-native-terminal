import { describe, expect, it } from 'vitest'
import {
  CHIP_SIZE,
  EDGE_MARGIN,
  abbreviate,
  chipTop,
  clamp01,
  columnMaxHeight,
  dragRange,
  dragToFraction,
  finalIndexToGap,
  insertionIndex,
  panelHeight,
  previewOrder,
  shouldAnchorUp,
  tabDropZone
} from './layout'

describe('clamp01', () => {
  it('clamps and handles NaN', () => {
    expect(clamp01(-1)).toBe(0)
    expect(clamp01(2)).toBe(1)
    expect(clamp01(0.4)).toBe(0.4)
    expect(clamp01(NaN)).toBe(0)
  })
})

describe('chip position', () => {
  it('stays inside the margins at both ends', () => {
    expect(chipTop(0, 600)).toBe(EDGE_MARGIN)
    expect(chipTop(1, 600)).toBe(600 - CHIP_SIZE - EDGE_MARGIN)
  })
  it('clamps bad fractions', () => {
    expect(chipTop(-5, 600)).toBe(EDGE_MARGIN)
    expect(chipTop(9, 600)).toBe(600 - CHIP_SIZE - EDGE_MARGIN)
  })
  it('handles a window smaller than the chip', () => {
    expect(dragRange(10)).toBe(0)
    expect(chipTop(0.5, 10)).toBe(EDGE_MARGIN)
  })
})

describe('dragToFraction', () => {
  it('moves proportionally and clamps', () => {
    const range = dragRange(600)
    expect(dragToFraction(0.5, range / 4, 600)).toBeCloseTo(0.75)
    expect(dragToFraction(0.9, 9999, 600)).toBe(1)
    expect(dragToFraction(0.1, -9999, 600)).toBe(0)
  })
  it('does not divide by zero in a tiny window', () => {
    expect(dragToFraction(0.5, 50, 10)).toBe(0)
  })
})

describe('column direction', () => {
  it('opens downward when there is room', () => {
    expect(shouldAnchorUp(50, 4, 700)).toBe(false)
  })
  it('opens upward near the bottom when there is more room above', () => {
    expect(shouldAnchorUp(600, 6, 700)).toBe(true)
  })
  it('stays downward if neither side fits but below is bigger', () => {
    expect(shouldAnchorUp(40, 30, 300)).toBe(false)
  })
  it('panelHeight grows with rows', () => {
    expect(panelHeight(0)).toBe(0)
    expect(panelHeight(3)).toBeGreaterThan(panelHeight(2))
  })
})

describe('abbreviate', () => {
  it.each([
    ['API refactor', 'AR'],
    ['Shell 1', 'S1'],
    ['docs', 'DO'],
    ['x', 'X'],
    ['  ', '?'],
    ['my-cool_app', 'MC'],
    ['🚀 launch', '🚀L']
  ])('%s -> %s', (input, expected) => expect(abbreviate(input)).toBe(expected))
})

describe('insertionIndex', () => {
  const mids = [20, 50, 80]
  it('finds the gap by comparing with row midpoints', () => {
    expect(insertionIndex(mids, 5)).toBe(0)
    expect(insertionIndex(mids, 20)).toBe(1) // on a midpoint -> after that row
    expect(insertionIndex(mids, 35)).toBe(1)
    expect(insertionIndex(mids, 79)).toBe(2)
    expect(insertionIndex(mids, 500)).toBe(3)
  })
  it('handles an empty list', () => expect(insertionIndex([], 10)).toBe(0))
})

describe('columnMaxHeight', () => {
  it('never lets the column leave the window, opening down', () => {
    const top = 200,
      h = 700
    const max = columnMaxHeight(top, h, false)
    expect(top + CHIP_SIZE + max).toBeLessThanOrEqual(h - EDGE_MARGIN)
  })
  it('never lets the column leave the window, opening up', () => {
    const top = 500
    const max = columnMaxHeight(top, 700, true)
    expect(top - max).toBeGreaterThanOrEqual(EDGE_MARGIN)
  })
  it('keeps a usable minimum in a tiny window', () => {
    expect(columnMaxHeight(50, 120, false)).toBeGreaterThanOrEqual(2 * 28)
  })
  it('gives more room when there is more space', () => {
    expect(columnMaxHeight(20, 900, false)).toBeGreaterThan(columnMaxHeight(600, 900, false))
  })
})

describe('previewOrder', () => {
  const ids = ['a', 'b', 'c', 'd']
  it('places the dragged id at the target slot and shifts the others', () => {
    expect(previewOrder(ids, 'a', 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(previewOrder(ids, 'd', 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(previewOrder(ids, 'b', 3)).toEqual(['a', 'c', 'd', 'b'])
  })
  it('keeps the original order when dropped in place', () => {
    expect(previewOrder(ids, 'b', 1)).toEqual(ids)
  })
  it('clamps out-of-range slots and tolerates NaN', () => {
    expect(previewOrder(ids, 'a', 99)).toEqual(['b', 'c', 'd', 'a'])
    expect(previewOrder(ids, 'd', -3)).toEqual(['d', 'a', 'b', 'c'])
    expect(previewOrder(ids, 'c', NaN)).toEqual(ids)
  })
  it('ignores unknown ids and never mutates its input', () => {
    expect(previewOrder(ids, 'zzz', 1)).toEqual(ids)
    previewOrder(ids, 'a', 3)
    expect(ids).toEqual(['a', 'b', 'c', 'd'])
  })
  it('always contains each id exactly once', () => {
    for (let k = 0; k < 6; k++) expect([...previewOrder(ids, 'b', k)].sort()).toEqual(ids)
  })
})

describe('finalIndexToGap', () => {
  it('maps an end position to the gap reorderSession expects', () => {
    expect(finalIndexToGap(0, 2)).toBe(3) // a at 0 -> ends at 2 => gap after c
    expect(finalIndexToGap(3, 0)).toBe(0)
    expect(finalIndexToGap(2, 2)).toBe(2) // unchanged position
  })
})

describe('tabDropZone', () => {
  // three other tabs, 100px wide with 4px gaps: [0,100] [104,204] [208,308]
  const tabs = [
    { id: 'a', left: 0, right: 100 },
    { id: 'b', left: 104, right: 204 },
    { id: 'c', left: 208, right: 308 }
  ]
  it('the middle of a tab means merge into it', () => {
    expect(tabDropZone(tabs, 50)).toEqual({ kind: 'merge', id: 'a' })
    expect(tabDropZone(tabs, 154)).toEqual({ kind: 'merge', id: 'b' })
    expect(tabDropZone(tabs, 258)).toEqual({ kind: 'merge', id: 'c' })
  })
  it('the outer parts of a tab mean reorder before or after it', () => {
    expect(tabDropZone(tabs, 10)).toEqual({ kind: 'gap', finalIndex: 0 })
    expect(tabDropZone(tabs, 95)).toEqual({ kind: 'gap', finalIndex: 1 })
    expect(tabDropZone(tabs, 110)).toEqual({ kind: 'gap', finalIndex: 1 })
    expect(tabDropZone(tabs, 300)).toEqual({ kind: 'gap', finalIndex: 3 })
  })
  it('the gaps between tabs and the ends resolve to the nearest slot', () => {
    expect(tabDropZone(tabs, 102)).toEqual({ kind: 'gap', finalIndex: 1 })
    expect(tabDropZone(tabs, -40)).toEqual({ kind: 'gap', finalIndex: 0 })
    expect(tabDropZone(tabs, 999)).toEqual({ kind: 'gap', finalIndex: 3 })
  })
  it('with no other tabs the only slot is 0', () => {
    expect(tabDropZone([], 50)).toEqual({ kind: 'gap', finalIndex: 0 })
  })
  it('a wider merge band widens the middle zone', () => {
    expect(tabDropZone(tabs, 20, 0.8)).toEqual({ kind: 'merge', id: 'a' })
    expect(tabDropZone(tabs, 20, 0.4)).toEqual({ kind: 'gap', finalIndex: 0 })
  })
})
