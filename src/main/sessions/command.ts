const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

/** Quote a value for a POSIX shell (zsh/bash). */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export interface ClaudeLaunch {
  sessionId: string
  name: string
  /** Resume an existing conversation instead of starting a new one. */
  resume: boolean
  /** Path to a per-session settings file (hooks) passed via `--settings`. */
  settingsPath?: string
}

/** Build the command line typed into the shell to start or resume a Claude session. */
export function buildClaudeCommand({
  sessionId,
  name,
  resume,
  settingsPath
}: ClaudeLaunch): string {
  if (!isUuid(sessionId)) throw new Error(`Invalid Claude session id: ${sessionId}`)
  const settingsArg = settingsPath ? ` --settings ${shellQuote(settingsPath)}` : ''
  if (resume) return `claude --resume ${sessionId}${settingsArg}`
  const cleanName = name.replace(/[\r\n]+/g, ' ').trim()
  const nameArg = cleanName ? ` --name ${shellQuote(cleanName)}` : ''
  return `claude --session-id ${sessionId}${nameArg}${settingsArg}`
}
