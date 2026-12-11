/** Status of a Claude session, driven by hook events (see docs/architecture). */
export type SessionStatus = 'working' | 'waiting' | 'idle' | 'done'

export type SessionKind = 'shell' | 'claude'

/** A tab the user has open; persisted so the workspace can be restored. */
export interface SavedSession {
  id: string
  name: string
  kind: SessionKind
  cwd: string
  /** UUID passed to `claude --session-id` / `--resume`. Present when kind is 'claude'. */
  claudeSessionId?: string
}

export interface TerminalSpawnOptions {
  id: string
  cwd?: string
  cols: number
  rows: number
  /** When set, launch (or resume) this Claude session inside the shell. */
  claude?: { sessionId: string; name: string }
}
