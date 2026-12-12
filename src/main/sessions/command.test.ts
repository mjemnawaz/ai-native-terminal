import { describe, expect, it } from 'vitest'
import { buildClaudeCommand, isUuid, shellQuote } from './command'

const ID = '123e4567-e89b-42d3-a456-426614174000'

describe('isUuid', () => {
  it('accepts a valid UUID', () => expect(isUuid(ID)).toBe(true))
  it('rejects junk and injection attempts', () => {
    expect(isUuid('')).toBe(false)
    expect(isUuid('not-a-uuid')).toBe(false)
    expect(isUuid(`${ID}; rm -rf ~`)).toBe(false)
  })
})

describe('shellQuote', () => {
  it('wraps in single quotes', () => expect(shellQuote('hello world')).toBe(`'hello world'`))
  it('escapes embedded single quotes', () => expect(shellQuote(`it's`)).toBe(`'it'\\''s'`))
  it('neutralizes shell metacharacters', () =>
    expect(shellQuote('$(whoami) `id` ; &&')).toBe(`'$(whoami) \`id\` ; &&'`))
})

describe('buildClaudeCommand', () => {
  it('starts a new named session', () => {
    expect(buildClaudeCommand({ sessionId: ID, name: 'API work', resume: false })).toBe(
      `claude --session-id ${ID} --name 'API work'`
    )
  })

  it('resumes by session id', () => {
    expect(buildClaudeCommand({ sessionId: ID, name: 'API work', resume: true })).toBe(
      `claude --resume ${ID}`
    )
  })

  it('omits --name when the name is blank', () => {
    expect(buildClaudeCommand({ sessionId: ID, name: '   ', resume: false })).toBe(
      `claude --session-id ${ID}`
    )
  })

  it('collapses newlines so a name cannot submit extra commands', () => {
    const cmd = buildClaudeCommand({ sessionId: ID, name: 'a\nrm -rf ~', resume: false })
    expect(cmd).not.toMatch(/[\r\n]/)
    expect(cmd).toContain(`'a rm -rf ~'`)
  })

  it('quotes names containing quotes and shell syntax', () => {
    const cmd = buildClaudeCommand({ sessionId: ID, name: `x'; touch /tmp/pwn; '`, resume: false })
    expect(cmd).toBe(`claude --session-id ${ID} --name 'x'\\''; touch /tmp/pwn; '\\'''`)
  })

  it('adds a quoted --settings path to new and resumed sessions', () => {
    const settingsPath = '/Users/me/Library/Application Support/app/hooks/t.json'
    expect(buildClaudeCommand({ sessionId: ID, name: 'x', resume: false, settingsPath })).toBe(
      `claude --session-id ${ID} --name 'x' --settings '${settingsPath}'`
    )
    expect(buildClaudeCommand({ sessionId: ID, name: 'x', resume: true, settingsPath })).toBe(
      `claude --resume ${ID} --settings '${settingsPath}'`
    )
  })

  it('throws on an invalid session id', () => {
    expect(() => buildClaudeCommand({ sessionId: 'oops', name: 'x', resume: true })).toThrow(
      /Invalid Claude session id/
    )
  })
})
