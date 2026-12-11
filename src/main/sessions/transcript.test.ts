import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasTranscript } from './transcript'

const ID = '123e4567-e89b-42d3-a456-426614174000'
let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ant-claude-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('hasTranscript', () => {
  it('is false when the projects directory does not exist', () => {
    expect(hasTranscript(dir, ID)).toBe(false)
  })

  it('finds a transcript under any project directory', () => {
    mkdirSync(join(dir, 'projects', '-Users-me-app'), { recursive: true })
    mkdirSync(join(dir, 'projects', '-Users-me-other'), { recursive: true })
    writeFileSync(join(dir, 'projects', '-Users-me-other', `${ID}.jsonl`), '{}')
    expect(hasTranscript(dir, ID)).toBe(true)
  })

  it('is false when only a different session exists', () => {
    mkdirSync(join(dir, 'projects', 'p'), { recursive: true })
    writeFileSync(join(dir, 'projects', 'p', '00000000-0000-4000-8000-000000000000.jsonl'), '{}')
    expect(hasTranscript(dir, ID)).toBe(false)
  })

  it('rejects ids that are not UUIDs (no path traversal)', () => {
    expect(hasTranscript(dir, '../../etc/passwd')).toBe(false)
  })
})
