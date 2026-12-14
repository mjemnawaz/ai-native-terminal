import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { WorkspaceState } from '../../shared/types'
import { initialState, migrateLegacy, parseState } from '../../shared/workspaces'

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * Persists workspaces as JSON. Tolerates a missing or corrupt file, and on first run adopts the
 * flat tab list written by earlier versions (`legacyFile`), leaving that file untouched.
 */
export class WorkspaceStore {
  constructor(
    private readonly file: string,
    private readonly legacyFile: string | null,
    private readonly makeId: () => string
  ) {}

  load(): WorkspaceState {
    const current = parseState(readJson(this.file))
    if (current) return current
    if (this.legacyFile) {
      const migrated = migrateLegacy(readJson(this.legacyFile), this.makeId())
      if (migrated) return migrated
    }
    return initialState({ workspaceId: this.makeId(), sessionId: this.makeId() })
  }

  /** Validates before writing, so a buggy caller can't persist garbage. Returns what was stored. */
  save(state: unknown): WorkspaceState | null {
    const valid = parseState(state)
    if (!valid) return null
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(valid, null, 2))
    renameSync(tmp, this.file) // atomic: a crash never leaves a half-written file
    return valid
  }
}
