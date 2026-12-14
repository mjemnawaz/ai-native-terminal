import type { SessionStatus } from '@shared/types'

export const STATUS_LABEL: Record<SessionStatus, string> = {
  idle: 'Idle',
  working: 'Working…',
  waiting: 'Needs your input',
  done: 'Done: your turn'
}

export default function StatusDot({ status }: { status: SessionStatus }) {
  return (
    <span
      className={`dot ${status}`}
      role="img"
      aria-label={STATUS_LABEL[status]}
      title={STATUS_LABEL[status]}
    />
  )
}
