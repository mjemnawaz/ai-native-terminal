import type { SessionStatus, WorkspaceState } from './types'

export type AlertKind = 'waiting' | 'done'

export interface AlertDecision {
  kind: AlertKind
  /** 'soft' when you're already looking at the session, 'normal' when you're elsewhere. */
  volume: 'soft' | 'normal'
  /** Floating emote burst, tagged with the source workspace's emoji. Shown wherever you are. */
  emote: boolean
  /** OS notification bubble (only when you're not looking at that exact terminal). */
  notification: boolean
  /** Bubble on the terminal's square and workspace tab until you visit it. */
  badge: boolean
}

export interface AlertPrefs {
  sound: boolean
  notifications: boolean
  emotes: boolean
}

export const DEFAULT_PREFS: AlertPrefs = { sound: true, notifications: true, emotes: true }

/**
 * Decide whether a status change deserves the user's attention, and how to deliver it.
 * `focused` means that exact terminal is on screen (its workspace and square are active) AND the
 * app window has focus. Alerts fire for every workspace; only their loudness and channels differ.
 */
export function decideAlert(
  prev: SessionStatus,
  next: SessionStatus,
  ctx: { focused: boolean }
): AlertDecision | null {
  if (prev === next) return null
  let kind: AlertKind
  if (next === 'waiting') kind = 'waiting'
  else if (next === 'done' && (prev === 'working' || prev === 'waiting')) kind = 'done'
  else return null // idle/working never alert; a bare "done" with no work before it is noise

  return ctx.focused
    ? { kind, volume: 'soft', emote: true, notification: false, badge: false }
    : { kind, volume: 'normal', emote: true, notification: true, badge: true }
}

/** Turn off the parts of a decision the user has disabled. Returns null if nothing is left. */
export function applyPrefs(
  decision: AlertDecision | null,
  prefs: AlertPrefs
): (AlertDecision & { sound: boolean }) | null {
  if (!decision) return null
  const result = {
    ...decision,
    sound: prefs.sound,
    emote: decision.emote && prefs.emotes,
    notification: decision.notification && prefs.notifications
  }
  // The badge is free and silent, so it stays even if everything else is muted.
  return result
}

/** True if the same alert for the same tab fired too recently (bursts of hook events). */
export function isDuplicate(
  lastFiredAt: number | undefined,
  now: number,
  windowMs = 1500
): boolean {
  return lastFiredAt !== undefined && now - lastFiredAt < windowMs
}

/** The colour an alert should carry: the terminal's own if set, otherwise its workspace tab's. */
export function alertColor(sessionColor?: string, workspaceColor?: string): string | undefined {
  return sessionColor ?? workspaceColor
}

export function alertText(
  kind: AlertKind,
  terminalName: string,
  workspace?: { name: string; emoji: string }
): { title: string; body: string } {
  const name = terminalName.trim() || 'Claude'
  const where = workspace ? `${workspace.emoji} ${workspace.name} · ${name}` : name
  return kind === 'waiting'
    ? { title: `${where} needs your input`, body: 'Claude is waiting for you.' }
    : { title: `${where} finished`, body: 'Your turn.' }
}

/** Parse stored preferences, falling back to defaults for anything missing or malformed. */
export function parsePrefs(raw: string | null): AlertPrefs {
  if (!raw) return { ...DEFAULT_PREFS }
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null) return { ...DEFAULT_PREFS }
    const o = v as Record<string, unknown>
    const pick = (key: keyof AlertPrefs): boolean =>
      typeof o[key] === 'boolean' ? (o[key] as boolean) : DEFAULT_PREFS[key]
    return { sound: pick('sound'), notifications: pick('notifications'), emotes: pick('emotes') }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export interface PendingAlert {
  sessionId: string
  kind: AlertKind
  sessionName: string
  workspaceId: string
  workspaceName: string
  workspaceEmoji: string
  /** Terminal colour, else its workspace's. */
  color?: string
}

/**
 * Unseen alerts for terminals the user is NOT looking at, oldest first. `attention` must be kept
 * in the order alerts arrived (a re-alert is removed and re-added, so it moves to the end).
 * The open terminal is excluded, but a different terminal in the open workspace is included.
 */
export function pendingAlerts(
  state: WorkspaceState,
  attention: Record<string, AlertKind>
): PendingAlert[] {
  const open = state.workspaces.find((w) => w.id === state.activeWorkspaceId)?.activeSessionId
  const out: PendingAlert[] = []
  for (const [sessionId, kind] of Object.entries(attention)) {
    if (sessionId === open) continue
    for (const w of state.workspaces) {
      const s = w.sessions.find((x) => x.id === sessionId)
      if (!s) continue
      out.push({
        sessionId,
        kind,
        sessionName: s.name,
        workspaceId: w.id,
        workspaceName: w.name,
        workspaceEmoji: w.emoji,
        color: alertColor(s.color, w.color)
      })
    }
  }
  return out
}
