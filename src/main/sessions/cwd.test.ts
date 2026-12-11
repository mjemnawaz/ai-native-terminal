import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveCwd } from './cwd'

let home: string
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ant-home-'))
  mkdirSync(join(home, 'proj'))
  writeFileSync(join(home, 'file.txt'), '')
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

describe('resolveCwd', () => {
  it('falls back to home for empty or undefined input', () => {
    expect(resolveCwd(undefined, home)).toBe(home)
    expect(resolveCwd('   ', home)).toBe(home)
  })
  it('expands ~ and ~/subdir', () => {
    expect(resolveCwd('~', home)).toBe(home)
    expect(resolveCwd('~/proj', home)).toBe(join(home, 'proj'))
  })
  it('keeps an existing absolute directory', () => {
    expect(resolveCwd(join(home, 'proj'), home)).toBe(join(home, 'proj'))
  })
  it('falls back to home when the directory no longer exists', () => {
    expect(resolveCwd(join(home, 'deleted'), home)).toBe(home)
  })
  it('falls back to home when the path is a file', () => {
    expect(resolveCwd(join(home, 'file.txt'), home)).toBe(home)
  })
})
