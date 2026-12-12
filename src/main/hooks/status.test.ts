import { describe, expect, it } from 'vitest'
import type { SessionStatus } from '../../shared/types'
import { nextStatus, type HookEvent } from './status'

const ev = (hook_event_name: string, extra: Record<string, unknown> = {}): HookEvent => ({
  hook_event_name,
  ...extra
})

describe('nextStatus', () => {
  it.each<[SessionStatus, HookEvent, SessionStatus]>([
    ['done', ev('UserPromptSubmit'), 'working'],
    ['idle', ev('UserPromptSubmit'), 'working'],
    ['working', ev('Stop'), 'done'],
    ['working', ev('Notification', { notification_type: 'permission_prompt' }), 'waiting'],
    ['working', ev('Notification', { notification_type: 'elicitation_dialog' }), 'waiting'],
    ['waiting', ev('PostToolUse'), 'working'],
    ['waiting', ev('PermissionDenied'), 'working'],
    ['working', ev('Notification', { notification_type: 'idle_prompt' }), 'done'],
    ['working', ev('PermissionRequest'), 'waiting'],
    ['waiting', ev('Notification', { notification_type: 'permission_prompt' }), 'waiting'],
    ['working', ev('SessionEnd'), 'idle']
  ])('%s + %j -> %s', (prev, event, expected) => {
    expect(nextStatus(prev, event)).toBe(expected)
  })

  it('ignores notification types that need no attention (e.g. auth_success)', () => {
    expect(nextStatus('working', ev('Notification', { notification_type: 'auth_success' }))).toBe(
      'working'
    )
    expect(nextStatus('waiting', ev('Notification'))).toBe('waiting')
  })

  it('leaves status unchanged for unknown events', () => {
    expect(nextStatus('waiting', ev('SomeFutureEvent'))).toBe('waiting')
  })

  it('walks through a realistic permission flow', () => {
    const flow = [
      ev('UserPromptSubmit'),
      ev('PermissionRequest'),
      ev('Notification', { notification_type: 'permission_prompt' }),
      ev('PostToolUse'),
      ev('Stop'),
      ev('SessionEnd')
    ]
    const seen: SessionStatus[] = []
    let s: SessionStatus = 'idle'
    for (const e of flow) seen.push((s = nextStatus(s, e)))
    expect(seen).toEqual(['working', 'waiting', 'waiting', 'working', 'done', 'idle'])
  })
})
