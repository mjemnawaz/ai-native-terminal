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
}

/** Build the command line typed into the shell to start or resume a Claude session. */
export function buildClaudeCommand({ sessionId, name, resume }: ClaudeLaunch): string {
  if (!isUuid(sessionId)) throw new Error(`Invalid Claude session id: ${sessionId}`)
  if (resume) return `claude --resume ${sessionId}`
  const cleanName = name.replace(/[\r\n]+/g, ' ').trim()
  const nameArg = cleanName ? ` --name ${shellQuote(cleanName)}` : ''
  return `claude --session-id ${sessionId}${nameArg}`
}
