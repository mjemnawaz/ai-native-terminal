/** Status of a Claude session, driven by hook events (see docs/architecture). */
export type SessionStatus = 'working' | 'waiting' | 'idle' | 'done'

export interface TerminalSpawnOptions {
  id: string
  cwd?: string
  cols: number
  rows: number
}
