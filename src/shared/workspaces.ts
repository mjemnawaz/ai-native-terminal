import { nextName } from './names'
import type { SavedSession, SessionStatus, Workspace, WorkspaceState } from './types'

/** Selectable tab background colours (name for accessibility, hex stored in the file). */
export const TAB_COLORS = [
  { name: 'Red', hex: '#e5534b' },
  { name: 'Orange', hex: '#e08a3c' },
  { name: 'Yellow', hex: '#d4b13a' },
  { name: 'Green', hex: '#4fae5d' },
  { name: 'Teal', hex: '#2fa99a' },
  { name: 'Blue', hex: '#4d8fe6' },
  { name: 'Purple', hex: '#9a6be0' },
  { name: 'Pink', hex: '#d9669f' }
] as const

/** The input if it is a known tab colour, otherwise undefined. */
export function validColor(value: unknown): string | undefined {
  return typeof value === 'string'
    ? TAB_COLORS.find((c) => c.hex === value.toLowerCase())?.hex
    : undefined
}

export const EMOJI_PALETTE = [
  '🚀',
  '🌿',
  '🔥',
  '🌊',
  '⭐',
  '🧪',
  '🎯',
  '🍋',
  '🦊',
  '🌸',
  '🛠️',
  '🧠'
] as const

const MAX_NAME = 80

/** First palette emoji not already used; once exhausted, cycle through the palette. */
export function pickEmoji(used: readonly string[]): string {
  return (
    EMOJI_PALETTE.find((e) => !used.includes(e)) ??
    EMOJI_PALETTE[used.length % EMOJI_PALETTE.length]
  )
}

/** The first emoji/character cluster of the input, or '' if blank. */
export function firstGrapheme(input: string): string {
  const text = input.trim()
  if (!text) return ''
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (Seg)
    return (
      new Seg(undefined, { granularity: 'grapheme' }).segment(text)[Symbol.iterator]().next().value
        ?.segment ?? ''
    )
  return Array.from(text)[0]
}

// ---------- construction ----------

export function createShell(id: string, existing: readonly SavedSession[]): SavedSession {
  return { id, name: nextName(existing.map((s) => s.name)), kind: 'shell', cwd: '~' }
}

export function createWorkspace(
  existing: readonly Workspace[],
  ids: { workspaceId: string; sessionId: string }
): Workspace {
  const shell = createShell(ids.sessionId, [])
  return {
    id: ids.workspaceId,
    name: nextName(
      existing.map((w) => w.name),
      'Workspace'
    ),
    emoji: pickEmoji(existing.map((w) => w.emoji)),
    sessions: [shell],
    activeSessionId: shell.id
  }
}

export function initialState(ids: { workspaceId: string; sessionId: string }): WorkspaceState {
  const ws = createWorkspace([], ids)
  return { workspaces: [ws], activeWorkspaceId: ws.id }
}

// ---------- validation / migration ----------

export function isSavedSession(value: unknown): value is SavedSession {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    typeof v.name === 'string' &&
    typeof v.cwd === 'string' &&
    (v.kind === 'shell' || v.kind === 'claude') &&
    (v.claudeSessionId === undefined || typeof v.claudeSessionId === 'string')
  )
}

const clean = (s: SavedSession): SavedSession => {
  const { color, ...rest } = s
  const valid = validColor(color)
  return { ...rest, name: s.name.slice(0, MAX_NAME), ...(valid ? { color: valid } : {}) }
}

/**
 * Validate stored state, dropping anything malformed or duplicated (a duplicate terminal id would
 * make two terminals fight over one shell). Returns null if nothing usable remains.
 */
export function parseState(raw: unknown): WorkspaceState | null {
  if (
    typeof raw !== 'object' ||
    raw === null ||
    !Array.isArray((raw as { workspaces?: unknown }).workspaces)
  ) {
    return null
  }
  const input = raw as { workspaces: unknown[]; activeWorkspaceId?: unknown }
  const seenSessions = new Set<string>()
  const seenWorkspaces = new Set<string>()
  const workspaces: Workspace[] = []

  for (const item of input.workspaces) {
    if (typeof item !== 'object' || item === null) continue
    const w = item as Record<string, unknown>
    if (typeof w.id !== 'string' || !w.id || seenWorkspaces.has(w.id) || !Array.isArray(w.sessions))
      continue
    const sessions = w.sessions.filter(isSavedSession).filter((s) => {
      if (seenSessions.has(s.id)) return false
      seenSessions.add(s.id)
      return true
    })
    if (sessions.length === 0) continue
    seenWorkspaces.add(w.id)
    const emoji = typeof w.emoji === 'string' ? firstGrapheme(w.emoji) : ''
    workspaces.push({
      id: w.id,
      name: (typeof w.name === 'string' && w.name.trim()
        ? w.name.trim()
        : `Workspace ${workspaces.length + 1}`
      ).slice(0, MAX_NAME),
      emoji: emoji || pickEmoji(workspaces.map((x) => x.emoji)),
      ...(validColor(w.color) ? { color: validColor(w.color) } : {}),
      ...(w.minimized === true ? { minimized: true } : {}),
      sessions: sessions.map(clean),
      activeSessionId: sessions.some((s) => s.id === w.activeSessionId)
        ? (w.activeSessionId as string)
        : sessions[0].id
    })
  }
  if (workspaces.length === 0) return null
  const active = workspaces.some((w) => w.id === input.activeWorkspaceId)
    ? (input.activeWorkspaceId as string)
    : workspaces[0].id
  return { workspaces, activeWorkspaceId: active }
}

/** Wrap the old flat list of tabs (pre-workspaces) into a single workspace. */
export function migrateLegacy(raw: unknown, workspaceId: string): WorkspaceState | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<string>()
  const sessions = raw.filter(isSavedSession).filter((s) => !seen.has(s.id) && !!seen.add(s.id))
  if (sessions.length === 0) return null
  const ws: Workspace = {
    id: workspaceId,
    name: 'Workspace 1',
    emoji: EMOJI_PALETTE[0],
    sessions: sessions.map(clean),
    activeSessionId: sessions[0].id
  }
  return { workspaces: [ws], activeWorkspaceId: ws.id }
}

// ---------- queries ----------

export function activeWorkspace(state: WorkspaceState): Workspace {
  return state.workspaces.find((w) => w.id === state.activeWorkspaceId) ?? state.workspaces[0]
}

export function findSession(
  state: WorkspaceState,
  sessionId: string
): { workspace: Workspace; session: SavedSession } | null {
  for (const workspace of state.workspaces) {
    const session = workspace.sessions.find((s) => s.id === sessionId)
    if (session) return { workspace, session }
  }
  return null
}

/** Busiest status wins: needs-you beats working beats done beats idle. */
export function aggregateStatus(statuses: readonly SessionStatus[]): SessionStatus {
  for (const s of ['waiting', 'working', 'done'] as const) if (statuses.includes(s)) return s
  return 'idle'
}

// ---------- updates (all pure) ----------

const mapWorkspace = (
  state: WorkspaceState,
  id: string,
  fn: (w: Workspace) => Workspace
): WorkspaceState => ({
  ...state,
  workspaces: state.workspaces.map((w) => (w.id === id ? fn(w) : w))
})

export function addWorkspace(state: WorkspaceState, workspace: Workspace): WorkspaceState {
  return { workspaces: [...state.workspaces, workspace], activeWorkspaceId: workspace.id }
}

/** Remove a workspace. If it was the last one, `replacement` takes its place so the app is never empty. */
export function removeWorkspace(
  state: WorkspaceState,
  id: string,
  replacement: Workspace
): WorkspaceState {
  const i = state.workspaces.findIndex((w) => w.id === id)
  if (i === -1) return state
  if (state.workspaces.length === 1)
    return { workspaces: [replacement], activeWorkspaceId: replacement.id }
  const workspaces = state.workspaces.filter((w) => w.id !== id)
  const active =
    state.activeWorkspaceId === id ? workspaces[Math.max(0, i - 1)].id : state.activeWorkspaceId
  return { workspaces, activeWorkspaceId: active }
}

export function updateWorkspace(
  state: WorkspaceState,
  id: string,
  /** `color: null` clears the colour; an unknown colour is ignored. */
  patch: { name?: string; emoji?: string; color?: string | null; minimized?: boolean }
): WorkspaceState {
  const name = patch.name?.trim().slice(0, MAX_NAME)
  const emoji = patch.emoji === undefined ? '' : firstGrapheme(patch.emoji)
  return mapWorkspace(state, id, (w) => {
    const next = { ...w, name: name || w.name, emoji: emoji || w.emoji }
    if (patch.color === null) delete next.color
    else if (validColor(patch.color)) next.color = validColor(patch.color)
    if (patch.minimized === true) next.minimized = true
    else if (patch.minimized === false) delete next.minimized
    return next
  })
}

export function setActiveWorkspace(state: WorkspaceState, id: string): WorkspaceState {
  return state.workspaces.some((w) => w.id === id) ? { ...state, activeWorkspaceId: id } : state
}

/** Add a terminal to a workspace and switch to it. */
export function addSession(
  state: WorkspaceState,
  workspaceId: string,
  session: SavedSession
): WorkspaceState {
  if (!state.workspaces.some((w) => w.id === workspaceId)) return state
  const next = mapWorkspace(state, workspaceId, (w) => ({
    ...w,
    sessions: [...w.sessions, session],
    activeSessionId: session.id
  }))
  return { ...next, activeWorkspaceId: workspaceId }
}

/** Remove a terminal. A workspace's last terminal is replaced by `freshShell` so it is never empty. */
export function removeSession(
  state: WorkspaceState,
  workspaceId: string,
  sessionId: string,
  freshShell: SavedSession
): WorkspaceState {
  return mapWorkspace(state, workspaceId, (w) => {
    const i = w.sessions.findIndex((s) => s.id === sessionId)
    if (i === -1) return w
    if (w.sessions.length === 1)
      return { ...w, sessions: [freshShell], activeSessionId: freshShell.id }
    const sessions = w.sessions.filter((s) => s.id !== sessionId)
    const activeSessionId =
      w.activeSessionId === sessionId ? sessions[Math.max(0, i - 1)].id : w.activeSessionId
    return { ...w, sessions, activeSessionId }
  })
}

/** Set (or with `null`, clear) a terminal's colour. Unknown colours are ignored. */
export function setSessionColor(
  state: WorkspaceState,
  sessionId: string,
  color: string | null
): WorkspaceState {
  const valid = color === null ? null : (validColor(color) ?? undefined)
  if (valid === undefined) return state
  return {
    ...state,
    workspaces: state.workspaces.map((w) => ({
      ...w,
      sessions: w.sessions.map((s) => {
        if (s.id !== sessionId) return s
        const rest = { ...s }
        delete rest.color
        return valid === null ? rest : { ...rest, color: valid }
      })
    }))
  }
}

export function renameSession(
  state: WorkspaceState,
  sessionId: string,
  name: string
): WorkspaceState {
  const trimmed = name.trim().slice(0, MAX_NAME)
  if (!trimmed) return state
  return {
    ...state,
    workspaces: state.workspaces.map((w) => ({
      ...w,
      sessions: w.sessions.map((s) => (s.id === sessionId ? { ...s, name: trimmed } : s))
    }))
  }
}

/** Show a terminal: makes its workspace active too. */
export function setActiveSession(state: WorkspaceState, sessionId: string): WorkspaceState {
  const found = findSession(state, sessionId)
  if (!found) return state
  const next = mapWorkspace(state, found.workspace.id, (w) => ({
    ...w,
    activeSessionId: sessionId
  }))
  return { ...next, activeWorkspaceId: found.workspace.id }
}

/**
 * Reorder a terminal within its workspace. `insertBefore` is a gap index in the *current* list
 * (0 = before the first, n = after the last). Dropping into its own place is a no-op.
 */
export function reorderSession(
  state: WorkspaceState,
  workspaceId: string,
  sessionId: string,
  insertBefore: number
): WorkspaceState {
  return mapWorkspace(state, workspaceId, (w) => {
    const from = w.sessions.findIndex((s) => s.id === sessionId)
    if (from === -1 || !Number.isFinite(insertBefore)) return w
    const gap = Math.min(Math.max(Math.trunc(insertBefore), 0), w.sessions.length)
    if (gap === from || gap === from + 1) return w
    const sessions = [...w.sessions]
    const [moved] = sessions.splice(from, 1)
    sessions.splice(gap > from ? gap - 1 : gap, 0, moved)
    return { ...w, sessions }
  })
}

/**
 * Reorder a workspace tab. `insertBefore` is a gap index in the current list (0 = before the
 * first, n = after the last). Dropping into its own place is a no-op. The open workspace stays open.
 */
export function reorderWorkspace(
  state: WorkspaceState,
  workspaceId: string,
  insertBefore: number
): WorkspaceState {
  const from = state.workspaces.findIndex((w) => w.id === workspaceId)
  if (from === -1 || !Number.isFinite(insertBefore)) return state
  const gap = Math.min(Math.max(Math.trunc(insertBefore), 0), state.workspaces.length)
  if (gap === from || gap === from + 1) return state
  const workspaces = [...state.workspaces]
  const [moved] = workspaces.splice(from, 1)
  workspaces.splice(gap > from ? gap - 1 : gap, 0, moved)
  return { ...state, workspaces }
}

/**
 * Merge one workspace into another: all of its terminals are appended to the target (order kept),
 * and the source workspace disappears. The target keeps its own name, emoji and colour. If the
 * source was the open workspace, the view moves to the target and the terminal you were looking
 * at stays the open one; otherwise what you are looking at does not change.
 */
export function mergeWorkspaces(
  state: WorkspaceState,
  sourceId: string,
  targetId: string
): WorkspaceState {
  const source = state.workspaces.find((w) => w.id === sourceId)
  const target = state.workspaces.find((w) => w.id === targetId)
  if (!source || !target || sourceId === targetId) return state
  const sourceWasOpen = state.activeWorkspaceId === sourceId
  return {
    ...state,
    activeWorkspaceId: sourceWasOpen ? targetId : state.activeWorkspaceId,
    workspaces: state.workspaces
      .filter((w) => w.id !== sourceId)
      .map((w) =>
        w.id === targetId
          ? {
              ...w,
              sessions: [...w.sessions, ...source.sessions],
              activeSessionId: sourceWasOpen ? source.activeSessionId : w.activeSessionId
            }
          : w
      )
  }
}

/**
 * Move a terminal to another workspace: it is appended to the end of that workspace's list,
 * becomes its open terminal, and the view switches to that workspace. If it was the source's last
 * terminal, the source gets `freshShell` so it is never empty.
 */
export function moveSessionToWorkspace(
  state: WorkspaceState,
  sessionId: string,
  targetWorkspaceId: string,
  freshShell: SavedSession
): WorkspaceState {
  const found = findSession(state, sessionId)
  const target = state.workspaces.find((w) => w.id === targetWorkspaceId)
  if (!found || !target || found.workspace.id === targetWorkspaceId) return state
  const sourceId = found.workspace.id

  return {
    ...state,
    activeWorkspaceId: targetWorkspaceId,
    workspaces: state.workspaces.map((w) => {
      if (w.id === sourceId) {
        if (w.sessions.length === 1) {
          return { ...w, sessions: [freshShell], activeSessionId: freshShell.id }
        }
        const i = w.sessions.findIndex((s) => s.id === sessionId)
        const sessions = w.sessions.filter((s) => s.id !== sessionId)
        const activeSessionId =
          w.activeSessionId === sessionId ? sessions[Math.max(0, i - 1)].id : w.activeSessionId
        return { ...w, sessions, activeSessionId }
      }
      if (w.id === targetWorkspaceId) {
        return { ...w, sessions: [...w.sessions, found.session], activeSessionId: sessionId }
      }
      return w
    })
  }
}
