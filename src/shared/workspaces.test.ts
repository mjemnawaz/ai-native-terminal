import { describe, expect, it } from 'vitest'
import type { SavedSession, Workspace, WorkspaceState } from './types'
import {
  EMOJI_PALETTE,
  activeWorkspace,
  addSession,
  addWorkspace,
  aggregateStatus,
  createShell,
  createWorkspace,
  findSession,
  firstGrapheme,
  initialState,
  migrateLegacy,
  parseState,
  pickEmoji,
  removeSession,
  removeWorkspace,
  renameSession,
  setActiveSession,
  setActiveWorkspace,
  updateWorkspace
} from './workspaces'

const sh = (id: string, name = id): SavedSession => ({ id, name, kind: 'shell', cwd: '~' })
const ws = (id: string, ids: string[], active = ids[0]): Workspace => ({
  id,
  name: id.toUpperCase(),
  emoji: '🚀',
  sessions: ids.map((i) => sh(i)),
  activeSessionId: active
})
const two = (): WorkspaceState => ({
  workspaces: [ws('w1', ['a', 'b', 'c'], 'b'), ws('w2', ['d'])],
  activeWorkspaceId: 'w1'
})

describe('emoji', () => {
  it('picks the first unused palette emoji', () => {
    expect(pickEmoji([])).toBe(EMOJI_PALETTE[0])
    expect(pickEmoji([EMOJI_PALETTE[0]])).toBe(EMOJI_PALETTE[1])
    expect(pickEmoji([EMOJI_PALETTE[1]])).toBe(EMOJI_PALETTE[0])
  })
  it('cycles when the palette is exhausted', () => {
    const all = [...EMOJI_PALETTE]
    expect(EMOJI_PALETTE).toContain(pickEmoji(all))
  })
  it('keeps only the first emoji, including multi-codepoint ones', () => {
    expect(firstGrapheme('🚀🔥')).toBe('🚀')
    expect(firstGrapheme('  🧑‍💻 dev')).toBe('🧑‍💻')
    expect(firstGrapheme('🛠️x')).toBe('🛠️')
    expect(firstGrapheme('   ')).toBe('')
  })
})

describe('creation', () => {
  it('names shells uniquely within their workspace', () => {
    expect(createShell('z', [sh('a', 'Shell 1')]).name).toBe('Shell 2')
  })
  it('names workspaces and gives each a distinct emoji', () => {
    const first = createWorkspace([], { workspaceId: 'w1', sessionId: 's1' })
    const second = createWorkspace([first], { workspaceId: 'w2', sessionId: 's2' })
    expect([first.name, second.name]).toEqual(['Workspace 1', 'Workspace 2'])
    expect(second.emoji).not.toBe(first.emoji)
    expect(second.sessions).toHaveLength(1)
    expect(second.activeSessionId).toBe('s2')
  })
  it('initialState has one workspace, active', () => {
    const s = initialState({ workspaceId: 'w', sessionId: 's' })
    expect(s.activeWorkspaceId).toBe('w')
    expect(s.workspaces[0].sessions[0].id).toBe('s')
  })
})

describe('parseState', () => {
  it('accepts valid state unchanged', () => expect(parseState(two())).toEqual(two()))
  it('returns null for junk', () => {
    for (const bad of [
      null,
      5,
      'x',
      [],
      {},
      { workspaces: 'no' },
      { workspaces: [] },
      { workspaces: [null, 3] }
    ])
      expect(parseState(bad)).toBeNull()
  })
  it('drops workspaces with no valid terminals', () => {
    const raw = {
      workspaces: [
        { id: 'w1', name: 'x', emoji: '🚀', sessions: [{ id: 1 }], activeSessionId: 'a' },
        two().workspaces[1]
      ],
      activeWorkspaceId: 'w2'
    }
    expect(parseState(raw)?.workspaces.map((w) => w.id)).toEqual(['w2'])
  })
  it('drops duplicate terminal ids across workspaces', () => {
    const raw = {
      workspaces: [ws('w1', ['a', 'b']), ws('w2', ['b', 'c'])],
      activeWorkspaceId: 'w1'
    }
    const parsed = parseState(raw)!
    expect(parsed.workspaces[1].sessions.map((s) => s.id)).toEqual(['c'])
  })
  it('drops duplicate workspace ids', () => {
    const raw = { workspaces: [ws('w1', ['a']), ws('w1', ['b'])], activeWorkspaceId: 'w1' }
    expect(parseState(raw)?.workspaces).toHaveLength(1)
  })
  it('repairs a bad active terminal, active workspace, name and emoji', () => {
    const raw = {
      workspaces: [{ ...ws('w1', ['a', 'b']), activeSessionId: 'gone', name: '  ', emoji: 5 }],
      activeWorkspaceId: 'gone'
    }
    const w = parseState(raw)!.workspaces[0]
    expect(w.activeSessionId).toBe('a')
    expect(w.name).toBe('Workspace 1')
    expect(EMOJI_PALETTE).toContain(w.emoji)
    expect(parseState(raw)!.activeWorkspaceId).toBe('w1')
  })
  it('truncates absurdly long names', () => {
    const raw = {
      workspaces: [{ ...ws('w1', ['a']), name: 'x'.repeat(500) }],
      activeWorkspaceId: 'w1'
    }
    expect(parseState(raw)!.workspaces[0].name).toHaveLength(80)
  })
  it('keeps only the first emoji of a pasted string', () => {
    const raw = { workspaces: [{ ...ws('w1', ['a']), emoji: '🔥🔥🔥' }], activeWorkspaceId: 'w1' }
    expect(parseState(raw)!.workspaces[0].emoji).toBe('🔥')
  })
})

describe('migrateLegacy', () => {
  it('wraps old tabs into one workspace', () => {
    const s = migrateLegacy([sh('a'), sh('b')], 'w')!
    expect(s.workspaces).toHaveLength(1)
    expect(s.workspaces[0].sessions.map((x) => x.id)).toEqual(['a', 'b'])
    expect(s.workspaces[0].activeSessionId).toBe('a')
  })
  it('skips invalid and duplicate entries', () => {
    expect(migrateLegacy([sh('a'), { id: 2 }, sh('a')], 'w')!.workspaces[0].sessions).toHaveLength(
      1
    )
  })
  it('returns null for non-arrays and empty lists', () => {
    expect(migrateLegacy({}, 'w')).toBeNull()
    expect(migrateLegacy([], 'w')).toBeNull()
    expect(migrateLegacy([{ id: 1 }], 'w')).toBeNull()
  })
})

describe('queries', () => {
  it('finds a terminal and its workspace', () => {
    expect(findSession(two(), 'd')?.workspace.id).toBe('w2')
    expect(findSession(two(), 'nope')).toBeNull()
  })
  it('activeWorkspace falls back to the first', () => {
    expect(activeWorkspace({ ...two(), activeWorkspaceId: 'zzz' }).id).toBe('w1')
  })
  it('aggregates status by priority', () => {
    expect(aggregateStatus([])).toBe('idle')
    expect(aggregateStatus(['idle', 'done'])).toBe('done')
    expect(aggregateStatus(['done', 'working'])).toBe('working')
    expect(aggregateStatus(['working', 'waiting', 'done'])).toBe('waiting')
  })
})

describe('workspace updates', () => {
  it('addWorkspace appends and activates', () => {
    const s = addWorkspace(two(), ws('w3', ['e']))
    expect(s.workspaces.map((w) => w.id)).toEqual(['w1', 'w2', 'w3'])
    expect(s.activeWorkspaceId).toBe('w3')
  })
  it('removeWorkspace activates the previous neighbour when removing the active one', () => {
    const s = removeWorkspace({ ...two(), activeWorkspaceId: 'w2' }, 'w2', ws('x', ['x']))
    expect(s.activeWorkspaceId).toBe('w1')
  })
  it('removeWorkspace keeps the active one when removing another', () => {
    expect(removeWorkspace(two(), 'w2', ws('x', ['x'])).activeWorkspaceId).toBe('w1')
  })
  it('removing the first workspace activates the next', () => {
    expect(removeWorkspace(two(), 'w1', ws('x', ['x'])).activeWorkspaceId).toBe('w2')
  })
  it('removing the last workspace installs the replacement', () => {
    const only = initialState({ workspaceId: 'w', sessionId: 's' })
    const s = removeWorkspace(only, 'w', ws('new', ['n']))
    expect(s.workspaces.map((w) => w.id)).toEqual(['new'])
    expect(s.activeWorkspaceId).toBe('new')
  })
  it('removing an unknown workspace is a no-op', () => {
    expect(removeWorkspace(two(), 'nope', ws('x', ['x']))).toEqual(two())
  })
  it('updateWorkspace renames and changes emoji, ignoring blanks', () => {
    const s = updateWorkspace(two(), 'w1', { name: '  Backend  ', emoji: '🔥🔥' })
    expect(s.workspaces[0]).toMatchObject({ name: 'Backend', emoji: '🔥' })
    const t = updateWorkspace(two(), 'w1', { name: '   ', emoji: '  ' })
    expect(t.workspaces[0]).toMatchObject({ name: 'W1', emoji: '🚀' })
  })
  it('setActiveWorkspace ignores unknown ids', () => {
    expect(setActiveWorkspace(two(), 'w2').activeWorkspaceId).toBe('w2')
    expect(setActiveWorkspace(two(), 'nope').activeWorkspaceId).toBe('w1')
  })
})

describe('terminal updates', () => {
  it('addSession appends, activates it and its workspace', () => {
    const s = addSession({ ...two(), activeWorkspaceId: 'w2' }, 'w1', sh('e'))
    expect(s.workspaces[0].sessions.map((x) => x.id)).toEqual(['a', 'b', 'c', 'e'])
    expect(s.workspaces[0].activeSessionId).toBe('e')
    expect(s.activeWorkspaceId).toBe('w1')
  })
  it('addSession to an unknown workspace is a no-op', () => {
    expect(addSession(two(), 'nope', sh('e'))).toEqual(two())
  })
  it('removeSession moves to the previous neighbour when removing the active terminal', () => {
    const s = removeSession(two(), 'w1', 'b', sh('fresh'))
    expect(s.workspaces[0].sessions.map((x) => x.id)).toEqual(['a', 'c'])
    expect(s.workspaces[0].activeSessionId).toBe('a')
  })
  it('removeSession keeps the active terminal when removing another', () => {
    expect(removeSession(two(), 'w1', 'c', sh('fresh')).workspaces[0].activeSessionId).toBe('b')
  })
  it('removing the first active terminal activates the new first', () => {
    const s = removeSession(
      { ...two(), workspaces: [ws('w1', ['a', 'b']), ws('w2', ['d'])] },
      'w1',
      'a',
      sh('f')
    )
    expect(s.workspaces[0].activeSessionId).toBe('b')
  })
  it('removing a last terminal replaces it with a fresh shell (workspace never empty)', () => {
    const s = removeSession(two(), 'w2', 'd', sh('fresh', 'Shell 1'))
    expect(s.workspaces[1].sessions.map((x) => x.id)).toEqual(['fresh'])
    expect(s.workspaces[1].activeSessionId).toBe('fresh')
  })
  it('removing an unknown terminal is a no-op', () => {
    expect(removeSession(two(), 'w1', 'zzz', sh('f'))).toEqual(two())
  })
  it('renameSession trims, rejects blanks, and only touches that terminal', () => {
    const s = renameSession(two(), 'd', '  Docs shell ')
    expect(findSession(s, 'd')?.session.name).toBe('Docs shell')
    expect(findSession(s, 'a')?.session.name).toBe('a')
    expect(renameSession(two(), 'd', '   ')).toEqual(two())
  })
  it('setActiveSession switches workspace and terminal (used by notification clicks)', () => {
    const s = setActiveSession(two(), 'd')
    expect(s.activeWorkspaceId).toBe('w2')
    expect(setActiveSession(two(), 'c').workspaces[0].activeSessionId).toBe('c')
    expect(setActiveSession(two(), 'nope')).toEqual(two())
  })
  it('never mutates its input', () => {
    const before = JSON.stringify(two())
    const input = two()
    addSession(input, 'w1', sh('e'))
    removeSession(input, 'w1', 'a', sh('f'))
    renameSession(input, 'a', 'x')
    setActiveSession(input, 'd')
    expect(JSON.stringify(input)).toBe(before)
  })
})
