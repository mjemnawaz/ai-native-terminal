import { describe, expect, it } from 'vitest'
import { shouldCloseOnExit } from './exit'

describe('shouldCloseOnExit', () => {
  it('closes on a clean exit', () => expect(shouldCloseOnExit(0)).toBe(true))
  it('keeps the tab on a non-zero exit', () => {
    expect(shouldCloseOnExit(1)).toBe(false)
    expect(shouldCloseOnExit(127)).toBe(false)
  })
})
