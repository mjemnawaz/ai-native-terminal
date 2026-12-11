import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SavedSession } from '../../shared/types'
import { SessionStore } from './store'

const make = (id: string, extra: Partial<SavedSession> = {}): SavedSession => ({
  id,
  name: `Session ${id}`,
  kind: 'shell',
  cwd: '/tmp',
  ...extra
})

let dir: string
let file: string
let store: SessionStore

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ant-store-'))
  file = join(dir, 'nested', 'sessions.json')
  store = new SessionStore(file)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('SessionStore', () => {
  it('returns an empty list when the file does not exist', () => {
    expect(store.list()).toEqual([])
  })

  it('saves and lists sessions, creating parent directories', () => {
    store.save(make('a'))
    store.save(make('b', { kind: 'claude', claudeSessionId: 'x' }))
    expect(store.list().map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('replaces a session with the same id and keeps its position (rename)', () => {
    store.save(make('a'))
    store.save(make('b'))
    store.save(make('a', { name: 'Renamed' }))
    const list = store.list()
    expect(list.map((s) => s.id)).toEqual(['a', 'b'])
    expect(list[0].name).toBe('Renamed')
  })

  it('removes a session', () => {
    store.save(make('a'))
    store.save(make('b'))
    store.remove('a')
    expect(store.list().map((s) => s.id)).toEqual(['b'])
  })

  it('removing an unknown id is a no-op', () => {
    store.save(make('a'))
    store.remove('nope')
    expect(store.list()).toHaveLength(1)
  })

  it('survives a corrupt file', () => {
    store.save(make('a'))
    writeFileSync(file, '{ not json')
    expect(store.list()).toEqual([])
    store.save(make('b')) // and can recover by writing again
    expect(store.list().map((s) => s.id)).toEqual(['b'])
  })

  it('drops malformed entries but keeps valid ones', () => {
    writeFileSync(
      file.replace('nested/', ''),
      JSON.stringify([make('ok'), { id: 1 }, null, 'str', { ...make('bad'), kind: 'weird' }])
    )
    const s = new SessionStore(file.replace('nested/', ''))
    expect(s.list().map((x) => x.id)).toEqual(['ok'])
  })

  it('writes valid JSON and leaves no temp file behind', () => {
    store.save(make('a'))
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveLength(1)
    expect(() => readFileSync(`${file}.tmp`)).toThrow()
  })
})
