/**
 * Hook events the app listens to. Kept small: each one is an HTTP call per occurrence.
 * Verified against Claude Code 2.1.346 in an interactive session. Notes:
 * - PermissionRequest fires the moment a permission dialog opens; Notification(permission_prompt)
 *   follows ~6s later, so it is kept only as a backup signal.
 * - SessionStart is not delivered to http hooks in that version, so it is not registered.
 */
export const HOOK_EVENTS = [
  'SessionEnd',
  'UserPromptSubmit',
  'PermissionRequest',
  'Notification',
  'PostToolUse',
  'PermissionDenied',
  'Stop'
] as const

export const TOKEN_HEADER = 'X-Ant-Token'

/** Per-session settings JSON passed to `claude --settings <file>`: POST each event to our server. */
export function buildHookSettings(url: string, token: string): object {
  const handler = { type: 'http', url, headers: { [TOKEN_HEADER]: token }, timeout: 5 }
  return {
    hooks: Object.fromEntries(HOOK_EVENTS.map((event) => [event, [{ hooks: [handler] }]]))
  }
}
