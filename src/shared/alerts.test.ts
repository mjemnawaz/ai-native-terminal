import { describe, expect, it } from 'vitest'
import {
  alertColor,
  pendingAlerts,
  alertText,
  applyPrefs,
  DEFAULT_PREFS,
  decideAlert,
  isDuplicate,
  parsePrefs
} from './alerts'

describe('decideAlert', () => {
  it('alerts softly with an emote when you are looking at the session', () => {
    expect(decideAlert('working', 'waiting', { focused: true })).toEqual({
      kind: 'waiting',
      volume: 'soft',
      emote: true,
      notification: false,
      badge: false
    })
  })

  it('alerts loudly with notification, emote and badge when you are elsewhere (any workspace)', () => {
    expect(decideAlert('working', 'done', { focused: false })).toEqual({
      kind: 'done',
      volume: 'normal',
      emote: true,
      notification: true,
      badge: true
    })
  })

  it('alerts when waiting begins from any state', () => {
    for (const prev of ['idle', 'working', 'done'] as const) {
      expect(decideAlert(prev, 'waiting', { focused: true })?.kind).toBe('waiting')
    }
  })

  it('alerts on done only after work or a prompt', () => {
    expect(decideAlert('working', 'done', { focused: true })?.kind).toBe('done')
    expect(decideAlert('waiting', 'done', { focused: true })?.kind).toBe('done')
    expect(decideAlert('idle', 'done', { focused: true })).toBeNull()
  })

  it('never alerts for working or idle', () => {
    expect(decideAlert('done', 'working', { focused: false })).toBeNull()
    expect(decideAlert('working', 'idle', { focused: false })).toBeNull()
  })

  it('does not alert when nothing changed', () => {
    expect(decideAlert('waiting', 'waiting', { focused: false })).toBeNull()
  })
})

describe('applyPrefs', () => {
  const bg = decideAlert('working', 'waiting', { focused: false })
  const fg = decideAlert('working', 'waiting', { focused: true })

  it('passes everything through with default prefs', () => {
    expect(applyPrefs(bg, DEFAULT_PREFS)).toMatchObject({ sound: true, notification: true })
    expect(applyPrefs(fg, DEFAULT_PREFS)).toMatchObject({ sound: true, emote: true })
  })

  it('removes each disabled channel independently', () => {
    expect(applyPrefs(bg, { ...DEFAULT_PREFS, notifications: false })?.notification).toBe(false)
    expect(applyPrefs(fg, { ...DEFAULT_PREFS, emotes: false })?.emote).toBe(false)
    expect(applyPrefs(fg, { ...DEFAULT_PREFS, sound: false })?.sound).toBe(false)
  })

  it('keeps the silent tab badge even when everything is muted', () => {
    const muted = { sound: false, notifications: false, emotes: false }
    expect(applyPrefs(bg, muted)).toMatchObject({
      sound: false,
      notification: false,
      emote: false,
      badge: true
    })
  })

  it('returns null for no decision', () => expect(applyPrefs(null, DEFAULT_PREFS)).toBeNull())
})

describe('isDuplicate', () => {
  it('is false the first time', () => expect(isDuplicate(undefined, 1000)).toBe(false))
  it('is true inside the window', () => expect(isDuplicate(1000, 2000)).toBe(true))
  it('is false once the window has passed', () => expect(isDuplicate(1000, 2600)).toBe(false))
  it('honours a custom window', () => expect(isDuplicate(1000, 1400, 300)).toBe(false))
})

describe('alertText', () => {
  it('names the terminal', () => {
    expect(alertText('waiting', 'API work').title).toBe('API work needs your input')
    expect(alertText('done', 'API work').title).toBe('API work finished')
  })
  it('names the source workspace with its emoji', () => {
    const ws = { name: 'Backend', emoji: '🚀' }
    expect(alertText('waiting', 'Claude 1', ws).title).toBe(
      '🚀 Backend · Claude 1 needs your input'
    )
    expect(alertText('done', 'Claude 1', ws).title).toBe('🚀 Backend · Claude 1 finished')
  })
  it('falls back to Claude for blank names', () =>
    expect(alertText('done', '  ').title).toBe('Claude finished'))
})

describe('parsePrefs', () => {
  it('returns defaults for null, junk, and non-objects', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('{ nope')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('42')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS)
  })
  it('reads valid values and defaults the rest', () => {
    expect(parsePrefs('{"sound":false}')).toEqual({ ...DEFAULT_PREFS, sound: false })
    expect(parsePrefs('{"emotes":"yes","notifications":false}')).toEqual({
      ...DEFAULT_PREFS,
      notifications: false
    })
  })
  it('returns a fresh object each time', () => {
    expect(parsePrefs(null)).not.toBe(DEFAULT_PREFS)
  })
})

describe('alertColor', () => {
  it('prefers the terminal colour, then the workspace colour', () => {
    expect(alertColor('#111111', '#222222')).toBe('#111111')
    expect(alertColor(undefined, '#222222')).toBe('#222222')
  })
  it('is undefined when neither is set', () => expect(alertColor()).toBeUndefined())
})

describe('pendingAlerts', () => {
  const sess = (id: string, color?: string) => ({
    id,
    name: id.toUpperCase(),
    kind: 'claude' as const,
    cwd: '~',
    ...(color ? { color } : {})
  })
  const state = {
    activeWorkspaceId: 'w1',
    workspaces: [
      {
        id: 'w1',
        name: 'One',
        emoji: '🚀',
        activeSessionId: 'a',
        sessions: [sess('a'), sess('b')]
      },
      {
        id: 'w2',
        name: 'Two',
        emoji: '🌊',
        color: '#4d8fe6',
        activeSessionId: 'c',
        sessions: [sess('c'), sess('d', '#e5534b')]
      }
    ]
  }

  it('lists other terminals oldest first and skips the open one', () => {
    const list = pendingAlerts(state, { c: 'done', a: 'waiting', b: 'waiting' })
    expect(list.map((p) => p.sessionId)).toEqual(['c', 'b'])
  })

  it('includes another terminal of the open workspace', () => {
    expect(pendingAlerts(state, { b: 'done' })[0].workspaceId).toBe('w1')
  })

  it('carries workspace details and the terminal colour, else the workspace colour', () => {
    const [c, d] = pendingAlerts(state, { c: 'done', d: 'waiting' })
    expect(c).toMatchObject({ workspaceEmoji: '🌊', workspaceName: 'Two', color: '#4d8fe6' })
    expect(d.color).toBe('#e5534b')
  })

  it('ignores alerts for terminals that no longer exist', () => {
    expect(pendingAlerts(state, { gone: 'done' })).toEqual([])
  })
})
