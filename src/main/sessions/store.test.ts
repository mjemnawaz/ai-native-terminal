import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SavedSession, WorkspaceState } from '../../shared/types'
import { WorkspaceStore } from './store'

const shell = (id: string, name = `Shell ${id}`): SavedSession => ({
  id,
  name,
  kind: 'shell',
  cwd: '~'
})
const state = (): WorkspaceState => ({
  workspaces: [
    {
      id: 'w1',
      name: 'API',
      emoji: '🚀',
      sessions: [shell('a'), shell('b')],
      activeSessionId: 'b'
    },
    { id: 'w2', name: 'Docs', emoji: '🌿', sessions: [shell('c')], activeSessionId: 'c' }
  ],
  activeWorkspaceId: 'w2'
})

let dir: string, file: string, legacy: string
let n: number
const makeId = () => `gen-${++n}`
let store: WorkspaceStore

beforeEach(() => {
  n = 0
  dir = mkdtempSync(join(tmpdir(), 'ant-ws-'))
  file = join(dir, 'nested', 'workspaces.json')
  legacy = join(dir, 'sessions.json')
  store = new WorkspaceStore(file, legacy, makeId)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('WorkspaceStore', () => {
  it('creates a fresh workspace with one shell when nothing is saved', () => {
    const s = store.load()
    expect(s.workspaces).toHaveLength(1)
    expect(s.workspaces[0].sessions).toHaveLength(1)
    expect(s.workspaces[0].sessions[0].kind).toBe('shell')
    expect(s.activeWorkspaceId).toBe(s.workspaces[0].id)
  })

  it('round-trips saved state, creating parent directories', () => {
    store.save(state())
    expect(store.load()).toEqual(state())
  })

  it('writes valid JSON and leaves no temp file behind', () => {
    store.save(state())
    expect(JSON.parse(readFileSync(file, 'utf8')).workspaces).toHaveLength(2)
    expect(() => readFileSync(`${file}.tmp`)).toThrow()
  })

  it('refuses to persist garbage and keeps the previous good file', () => {
    store.save(state())
    expect(store.save({ workspaces: 'nope' })).toBeNull()
    expect(store.save(null)).toBeNull()
    expect(store.load()).toEqual(state())
  })

  it('survives a corrupt file', () => {
    store.save(state())
    writeFileSync(file, '{ not json')
    expect(store.load().workspaces).toHaveLength(1) // fresh default
    expect(store.save(state())).not.toBeNull() // and can recover by writing again
    expect(store.load()).toEqual(state())
  })

  it('migrates the old flat tab list into one workspace, leaving the old file alone', () => {
    const old = [
      shell('x', 'API refactor'),
      { ...shell('y', 'Claude'), kind: 'claude', claudeSessionId: 'u' }
    ]
    writeFileSync(legacy, JSON.stringify(old))
    const s = store.load()
    expect(s.workspaces).toHaveLength(1)
    expect(s.workspaces[0].sessions.map((x) => x.name)).toEqual(['API refactor', 'Claude'])
    expect(JSON.parse(readFileSync(legacy, 'utf8'))).toEqual(old)
  })

  it('prefers the new file over the legacy one', () => {
    writeFileSync(legacy, JSON.stringify([shell('old')]))
    store.save(state())
    expect(store.load().workspaces).toHaveLength(2)
  })

  it('ignores a legacy file with no valid tabs', () => {
    writeFileSync(legacy, JSON.stringify([{ id: 1 }, null]))
    expect(store.load().workspaces[0].sessions[0].id).toMatch(/^gen-/)
  })

  it('works with no legacy file configured', () => {
    expect(new WorkspaceStore(file, null, makeId).load().workspaces).toHaveLength(1)
  })
})
