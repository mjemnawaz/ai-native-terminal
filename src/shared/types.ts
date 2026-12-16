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
  /** Optional square colour, one of `TAB_COLORS` (hex). */
  color?: string
}

export interface TerminalSpawnOptions {
  id: string
  cwd?: string
  cols: number
  rows: number
  /** When set, launch (or resume) this Claude session inside the shell. */
  claude?: { sessionId: string; name: string }
}

/** A named group of terminals, shown as one tab in the top bar. */
export interface Workspace {
  id: string
  name: string
  /** Identifies the workspace in alerts and tabs. */
  emoji: string
  /** Optional tab background colour, one of `TAB_COLORS` (hex). Absent means the default. */
  color?: string
  /** Collapsed to just its coloured emoji tab (with a + to expand). */
  minimized?: boolean
  sessions: SavedSession[]
  /** The terminal currently shown when this workspace is active. */
  activeSessionId: string
}

export interface WorkspaceState {
  workspaces: Workspace[]
  activeWorkspaceId: string
}
