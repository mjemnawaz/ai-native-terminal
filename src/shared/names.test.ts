import { describe, expect, it } from 'vitest'
import { nextName } from './names'

describe('nextName', () => {
  it('starts at 1 when there are no tabs', () => expect(nextName([])).toBe('Shell 1'))
  it('continues after the existing ones', () =>
    expect(nextName(['Shell 1', 'Shell 2'])).toBe('Shell 3'))
  it('fills the smallest gap', () => expect(nextName(['Shell 1', 'Shell 3'])).toBe('Shell 2'))
  it('ignores other names and prefixes', () =>
    expect(nextName(['API refactor', 'Claude 1', 'Shell 2'])).toBe('Shell 1'))
  it('works after renames and relaunch (no hidden counter)', () =>
    expect(nextName(['Shell 1', 'docs'])).toBe('Shell 2'))
  it('treats padded names as the same name', () => expect(nextName([' Shell 1 '])).toBe('Shell 2'))
  it('supports another prefix', () => expect(nextName(['Claude 1'], 'Claude')).toBe('Claude 2'))
})
