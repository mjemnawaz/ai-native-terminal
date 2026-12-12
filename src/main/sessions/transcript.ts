import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isUuid } from './command'

/**
 * True if Claude Code has a saved transcript for this session, i.e. it can be resumed.
 * Transcripts live at <claudeDir>/projects/<encoded-cwd>/<sessionId>.jsonl.
 */
export function hasTranscript(claudeDir: string, sessionId: string): boolean {
  if (!isUuid(sessionId)) return false
  const projects = join(claudeDir, 'projects')
  if (!existsSync(projects)) return false
  try {
    return readdirSync(projects).some((dir) =>
      existsSync(join(projects, dir, `${sessionId}.jsonl`))
    )
  } catch {
    return false
  }
}
