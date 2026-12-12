import type { SessionStatus } from '../../shared/types'

/** The subset of a Claude Code hook payload we use. Other fields are passed through untouched. */
export interface HookEvent {
  hook_event_name: string
  session_id?: string
  notification_type?: string
  [key: string]: unknown
}

/**
 * Status state machine: given the previous status and a hook event, return the new status.
 * Unknown events leave the status unchanged, so new Claude Code events can't break it.
 */
export function nextStatus(prev: SessionStatus, event: HookEvent): SessionStatus {
  switch (event.hook_event_name) {
    case 'SessionEnd':
      return 'idle'
    case 'PermissionRequest': // a permission dialog just opened
      return 'waiting'
    case 'UserPromptSubmit':
    case 'PostToolUse': // a tool ran, so any permission prompt was answered
    case 'PermissionDenied': // denied, and Claude carries on
      return 'working'
    case 'Stop':
      return 'done'
    case 'Notification':
      switch (event.notification_type) {
        case 'permission_prompt':
        case 'elicitation_dialog':
          return 'waiting'
        case 'idle_prompt':
          return 'done'
        default:
          return prev
      }
    default:
      return prev
  }
}
