import { describe, expect, it } from 'vitest'
import {
  CHIP_SIZE,
  EDGE_MARGIN,
  abbreviate,
  chipTop,
  clamp01,
  dragRange,
  dragToFraction,
  panelHeight,
  shouldAnchorUp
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
