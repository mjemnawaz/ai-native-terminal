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
  TAB_COLORS,
  setSessionColor,
  parseState,
  validColor,
  pickEmoji,
  removeSession,
  moveSessionToWorkspace,
  removeWorkspace,
  renameSession,
  mergeWorkspaces,
  reorderSession,
  reorderWorkspace,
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

describe('reorderSession', () => {
  const ids = (s: WorkspaceState, w = 0) => s.workspaces[w].sessions.map((x) => x.id)
  const abcd = (): WorkspaceState => ({
    workspaces: [ws('w1', ['a', 'b', 'c', 'd'], 'c')],
    activeWorkspaceId: 'w1'
  })

  it('moves a terminal later (gap index counts the original list)', () => {
    expect(ids(reorderSession(abcd(), 'w1', 'a', 3))).toEqual(['b', 'c', 'a', 'd'])
    expect(ids(reorderSession(abcd(), 'w1', 'a', 4))).toEqual(['b', 'c', 'd', 'a'])
  })
  it('moves a terminal earlier', () => {
    expect(ids(reorderSession(abcd(), 'w1', 'd', 0))).toEqual(['d', 'a', 'b', 'c'])
    expect(ids(reorderSession(abcd(), 'w1', 'd', 2))).toEqual(['a', 'b', 'd', 'c'])
  })
  it('is a no-op when dropped where it already is', () => {
    expect(reorderSession(abcd(), 'w1', 'b', 1)).toEqual(abcd())
    expect(reorderSession(abcd(), 'w1', 'b', 2)).toEqual(abcd())
  })
  it('clamps out-of-range gaps and ignores NaN', () => {
    expect(ids(reorderSession(abcd(), 'w1', 'a', 99))).toEqual(['b', 'c', 'd', 'a'])
    expect(ids(reorderSession(abcd(), 'w1', 'd', -5))).toEqual(['d', 'a', 'b', 'c'])
    expect(reorderSession(abcd(), 'w1', 'a', NaN)).toEqual(abcd())
  })
  it('keeps the active terminal and never changes membership', () => {
    const s = reorderSession(abcd(), 'w1', 'c', 0)
    expect(s.workspaces[0].activeSessionId).toBe('c')
    expect([...ids(s)].sort()).toEqual(['a', 'b', 'c', 'd'])
  })
  it('ignores unknown terminals and workspaces', () => {
    expect(reorderSession(abcd(), 'w1', 'zzz', 0)).toEqual(abcd())
    expect(reorderSession(abcd(), 'nope', 'a', 2)).toEqual(abcd())
  })
  it('does not mutate its input', () => {
    const input = abcd()
    const before = JSON.stringify(input)
    reorderSession(input, 'w1', 'a', 4)
    expect(JSON.stringify(input)).toBe(before)
  })
})

describe('moveSessionToWorkspace', () => {
  const ids = (s: WorkspaceState, w: number) => s.workspaces[w].sessions.map((x) => x.id)

  it("appends to the END of the target and makes it the target's open terminal", () => {
    const base: WorkspaceState = {
      workspaces: [ws('w1', ['a', 'b', 'c'], 'b'), ws('w2', ['x', 'y'], 'x')],
      activeWorkspaceId: 'w1'
    }
    const s = moveSessionToWorkspace(base, 'a', 'w2', sh('fresh'))
    expect(ids(s, 1)).toEqual(['x', 'y', 'a'])
    expect(s.workspaces[1].activeSessionId).toBe('a')
    expect(ids(s, 0)).toEqual(['b', 'c'])
  })
  it('switches the view to the target workspace', () => {
    expect(moveSessionToWorkspace(two(), 'a', 'w2', sh('fresh')).activeWorkspaceId).toBe('w2')
  })
  it('switches even when the source was not the active workspace', () => {
    const s = moveSessionToWorkspace({ ...two(), activeWorkspaceId: 'w2' }, 'a', 'w2', sh('fresh'))
    expect(s.activeWorkspaceId).toBe('w2')
    expect(s.workspaces[1].activeSessionId).toBe('a')
  })
  it('picks a neighbour in the source when the active terminal leaves', () => {
    const s = moveSessionToWorkspace(two(), 'b', 'w2', sh('fresh')) // b is w1\'s active
    expect(ids(s, 0)).toEqual(['a', 'c'])
    expect(s.workspaces[0].activeSessionId).toBe('a')
  })
  it("keeps the source's active terminal when another one leaves", () => {
    expect(
      moveSessionToWorkspace(two(), 'c', 'w2', sh('fresh')).workspaces[0].activeSessionId
    ).toBe('b')
  })
  it("replaces a source's only terminal with a fresh shell (never empty)", () => {
    const s = moveSessionToWorkspace(two(), 'd', 'w1', sh('fresh'))
    expect(ids(s, 1)).toEqual(['fresh'])
    expect(s.workspaces[1].activeSessionId).toBe('fresh')
    expect(ids(s, 0)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('is a no-op for the same workspace, unknown terminal, or unknown target', () => {
    expect(moveSessionToWorkspace(two(), 'a', 'w1', sh('f'))).toEqual(two())
    expect(moveSessionToWorkspace(two(), 'zzz', 'w2', sh('f'))).toEqual(two())
    expect(moveSessionToWorkspace(two(), 'a', 'nope', sh('f'))).toEqual(two())
  })
  it('keeps every terminal id unique across the whole state', () => {
    const s = moveSessionToWorkspace(two(), 'a', 'w2', sh('fresh'))
    const all = s.workspaces.flatMap((w) => w.sessions.map((x) => x.id))
    expect(new Set(all).size).toBe(all.length)
    expect(parseState(s)).toEqual(s) // and the result is valid, persistable state
  })
  it('does not mutate its input', () => {
    const input = two()
    const before = JSON.stringify(input)
    moveSessionToWorkspace(input, 'a', 'w2', sh('f'))
    expect(JSON.stringify(input)).toBe(before)
  })
})

describe('tab colours', () => {
  const BLUE = TAB_COLORS[5].hex
  it('sets, replaces and clears a workspace colour', () => {
    let s = updateWorkspace(two(), 'w1', { color: BLUE })
    expect(s.workspaces[0].color).toBe(BLUE)
    s = updateWorkspace(s, 'w1', { color: TAB_COLORS[0].hex })
    expect(s.workspaces[0].color).toBe(TAB_COLORS[0].hex)
    s = updateWorkspace(s, 'w1', { color: null })
    expect('color' in s.workspaces[0]).toBe(false)
  })
  it('ignores unknown colours and leaves other workspaces alone', () => {
    const s = updateWorkspace(two(), 'w1', { color: 'red; background:url(x)' })
    expect(s.workspaces[0].color).toBeUndefined()
    expect(updateWorkspace(two(), 'w1', { color: BLUE }).workspaces[1].color).toBeUndefined()
  })
  it('a colour change does not touch name or emoji', () => {
    const s = updateWorkspace(two(), 'w1', { color: BLUE })
    expect(s.workspaces[0].name).toBe(two().workspaces[0].name)
    expect(s.workspaces[0].emoji).toBe(two().workspaces[0].emoji)
  })
  it('validColor accepts known hex (any case) and rejects everything else', () => {
    expect(validColor(BLUE.toUpperCase())).toBe(BLUE)
    for (const bad of ['#000000', 'blue', '', 5, null, undefined])
      expect(validColor(bad)).toBeUndefined()
  })
  it('parseState keeps a valid saved colour and drops an invalid one', () => {
    const raw = two()
    raw.workspaces[0] = { ...raw.workspaces[0], color: BLUE }
    raw.workspaces[1] = { ...raw.workspaces[1], color: 'javascript:alert(1)' }
    const parsed = parseState(raw)!
    expect(parsed.workspaces[0].color).toBe(BLUE)
    expect(parsed.workspaces[1].color).toBeUndefined()
  })
})

describe('terminal colours', () => {
  const GREEN = TAB_COLORS[3].hex
  it('sets, replaces and clears one terminal colour', () => {
    let s = setSessionColor(two(), 'a', GREEN)
    expect(s.workspaces[0].sessions.find((x) => x.id === 'a')?.color).toBe(GREEN)
    s = setSessionColor(s, 'a', TAB_COLORS[6].hex)
    expect(s.workspaces[0].sessions.find((x) => x.id === 'a')?.color).toBe(TAB_COLORS[6].hex)
    s = setSessionColor(s, 'a', null)
    expect('color' in s.workspaces[0].sessions.find((x) => x.id === 'a')!).toBe(false)
  })
  it('only touches the named terminal, in any workspace', () => {
    const s = setSessionColor(two(), 'c', GREEN)
    const all = s.workspaces.flatMap((w) => w.sessions)
    expect(all.filter((x) => x.color).map((x) => x.id)).toEqual(['c'])
  })
  it('ignores unknown colours and unknown ids', () => {
    const before = two()
    expect(setSessionColor(before, 'a', 'url(x)')).toBe(before)
    expect(setSessionColor(before, 'zzz', GREEN).workspaces).toEqual(before.workspaces)
  })
  it('the colour follows a terminal moved to another workspace', () => {
    const coloured = setSessionColor(two(), 'a', GREEN)
    const moved = moveSessionToWorkspace(coloured, 'a', 'w2', sh('fresh'))
    expect(moved.workspaces[1].sessions.find((x) => x.id === 'a')?.color).toBe(GREEN)
  })
  it('parseState keeps valid saved colours and drops invalid ones', () => {
    const raw = two()
    raw.workspaces[0].sessions[0] = { ...raw.workspaces[0].sessions[0], color: GREEN }
    raw.workspaces[0].sessions[1] = { ...raw.workspaces[0].sessions[1], color: '<script>' }
    const parsed = parseState(raw)!
    expect(parsed.workspaces[0].sessions[0].color).toBe(GREEN)
    expect(parsed.workspaces[0].sessions[1].color).toBeUndefined()
  })
})

describe('reorderWorkspace', () => {
  const three = (): WorkspaceState => ({
    activeWorkspaceId: 'w2',
    workspaces: [
      { id: 'w1', name: 'One', emoji: '1', sessions: [sh('a')], activeSessionId: 'a' },
      { id: 'w2', name: 'Two', emoji: '2', sessions: [sh('b')], activeSessionId: 'b' },
      { id: 'w3', name: 'Three', emoji: '3', sessions: [sh('c')], activeSessionId: 'c' }
    ]
  })
  const order = (s: WorkspaceState) => s.workspaces.map((w) => w.id)
  it('moves a workspace to the front, middle and end', () => {
    expect(order(reorderWorkspace(three(), 'w3', 0))).toEqual(['w3', 'w1', 'w2'])
    expect(order(reorderWorkspace(three(), 'w1', 2))).toEqual(['w2', 'w1', 'w3'])
    expect(order(reorderWorkspace(three(), 'w1', 3))).toEqual(['w2', 'w3', 'w1'])
  })
  it('is a no-op when dropped in place or given bad input', () => {
    const s = three()
    expect(reorderWorkspace(s, 'w2', 1)).toBe(s)
    expect(reorderWorkspace(s, 'w2', 2)).toBe(s)
    expect(reorderWorkspace(s, 'nope', 0)).toBe(s)
    expect(reorderWorkspace(s, 'w1', NaN)).toBe(s)
  })
  it('clamps out-of-range gaps and keeps the open workspace open', () => {
    const s = reorderWorkspace(three(), 'w1', 99)
    expect(order(s)).toEqual(['w2', 'w3', 'w1'])
    expect(s.activeWorkspaceId).toBe('w2')
  })
  it('does not touch terminals', () => {
    const s = reorderWorkspace(three(), 'w3', 0)
    expect(s.workspaces.flatMap((w) => w.sessions.map((x) => x.id)).sort()).toEqual(['a', 'b', 'c'])
  })
})

describe('mergeWorkspaces', () => {
  const base = (): WorkspaceState => ({
    activeWorkspaceId: 'w1',
    workspaces: [
      {
        id: 'w1',
        name: 'One',
        emoji: '1',
        color: '#4d8fe6',
        sessions: [sh('a'), sh('b')],
        activeSessionId: 'b'
      },
      { id: 'w2', name: 'Two', emoji: '2', sessions: [sh('c'), sh('d')], activeSessionId: 'c' },
      { id: 'w3', name: 'Three', emoji: '3', sessions: [sh('e')], activeSessionId: 'e' }
    ]
  })
  it('appends all terminals in order and removes the source', () => {
    const s = mergeWorkspaces(base(), 'w1', 'w2')
    expect(s.workspaces.map((w) => w.id)).toEqual(['w2', 'w3'])
    expect(s.workspaces[0].sessions.map((x) => x.id)).toEqual(['c', 'd', 'a', 'b'])
  })
  it('keeps the target name, emoji and colour', () => {
    const s = mergeWorkspaces(base(), 'w2', 'w1')
    const t = s.workspaces[0]
    expect([t.name, t.emoji, t.color]).toEqual(['One', '1', '#4d8fe6'])
  })
  it('when the source was open: switch to the target and keep its open terminal', () => {
    const s = mergeWorkspaces(base(), 'w1', 'w2')
    expect(s.activeWorkspaceId).toBe('w2')
    expect(s.workspaces[0].activeSessionId).toBe('b')
  })
  it('when another workspace was open: the view does not change', () => {
    const s = mergeWorkspaces(base(), 'w2', 'w3')
    expect(s.activeWorkspaceId).toBe('w1')
    expect(s.workspaces.find((w) => w.id === 'w3')?.activeSessionId).toBe('e')
  })
  it('merging into the open workspace keeps what you were looking at', () => {
    const s = mergeWorkspaces(base(), 'w3', 'w1')
    expect(s.activeWorkspaceId).toBe('w1')
    expect(s.workspaces[0].activeSessionId).toBe('b')
  })
  it('ignores self-merges and unknown ids', () => {
    const s = base()
    expect(mergeWorkspaces(s, 'w1', 'w1')).toBe(s)
    expect(mergeWorkspaces(s, 'w1', 'zzz')).toBe(s)
    expect(mergeWorkspaces(s, 'zzz', 'w1')).toBe(s)
  })
  it('never loses or duplicates a terminal', () => {
    const s = mergeWorkspaces(base(), 'w2', 'w1')
    expect(s.workspaces.flatMap((w) => w.sessions.map((x) => x.id)).sort()).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e'
    ])
  })
})

describe('minimized workspaces', () => {
  it('minimizes and expands without touching anything else', () => {
    const mini = updateWorkspace(two(), 'w1', { minimized: true })
    expect(mini.workspaces[0].minimized).toBe(true)
    expect(mini.workspaces[0].name).toBe('W1')
    expect(mini.activeWorkspaceId).toBe('w1')
    const back = updateWorkspace(mini, 'w1', { minimized: false })
    expect('minimized' in back.workspaces[0]).toBe(false)
  })

  it('persists across a save and load, and ignores junk values', () => {
    const mini = updateWorkspace(two(), 'w2', { minimized: true })
    const loaded = parseState(JSON.parse(JSON.stringify(mini)))
    expect(loaded?.workspaces[1].minimized).toBe(true)
    expect(loaded?.workspaces[0].minimized).toBeUndefined()
    const junk = JSON.parse(JSON.stringify(two()))
    junk.workspaces[0].minimized = 'yes'
    expect(parseState(junk)?.workspaces[0].minimized).toBeUndefined()
  })
})
