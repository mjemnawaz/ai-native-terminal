import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { SavedSession } from '../../shared/types'

function isSavedSession(value: unknown): value is SavedSession {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.cwd === 'string' &&
    (v.kind === 'shell' || v.kind === 'claude') &&
    (v.claudeSessionId === undefined || typeof v.claudeSessionId === 'string')
  )
}

/** Persists open sessions as JSON. Tolerates a missing or corrupt file. */
export class SessionStore {
  constructor(private readonly file: string) {}

  list(): SavedSession[] {
    try {
      const data: unknown = JSON.parse(readFileSync(this.file, 'utf8'))
      return Array.isArray(data) ? data.filter(isSavedSession) : []
    } catch {
      return []
    }
  }

  /** Insert, or replace the session with the same id (keeps its position). */
  save(session: SavedSession): void {
    const all = this.list()
    const i = all.findIndex((s) => s.id === session.id)
    if (i === -1) all.push(session)
    else all[i] = session
    this.write(all)
  }

  remove(id: string): void {
    this.write(this.list().filter((s) => s.id !== id))
  }

  private write(sessions: SavedSession[]): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(sessions, null, 2))
    renameSync(tmp, this.file) // atomic: a crash never leaves a half-written file
  }
}
