import { describe, expect, it } from 'vitest'
import { buildHookSettings, HOOK_EVENTS, TOKEN_HEADER } from './settings'

describe('buildHookSettings', () => {
  const settings = buildHookSettings('http://127.0.0.1:1234/hook/abc', 'tok') as {
    hooks: Record<string, { hooks: Record<string, unknown>[] }[]>
  }

  it('registers every event the app listens to', () => {
    expect(Object.keys(settings.hooks).sort()).toEqual([...HOOK_EVENTS].sort())
  })

  it('uses http hooks pointing at the tab url with the token header', () => {
    for (const event of HOOK_EVENTS) {
      expect(settings.hooks[event][0].hooks[0]).toMatchObject({
        type: 'http',
        url: 'http://127.0.0.1:1234/hook/abc',
        headers: { [TOKEN_HEADER]: 'tok' }
      })
    }
  })

  it('includes the events that drive each status', () => {
    expect(HOOK_EVENTS).toEqual(
      expect.arrayContaining([
        'UserPromptSubmit',
        'PermissionRequest',
        'Notification',
        'Stop',
        'PostToolUse'
      ])
    )
  })

  it('serializes to valid JSON', () => {
    expect(() => JSON.parse(JSON.stringify(settings))).not.toThrow()
  })
})
