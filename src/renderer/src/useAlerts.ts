import { useCallback, useEffect, useRef, useState } from 'react'
import {
  alertColor,
  alertText,
  applyPrefs,
  decideAlert,
  isDuplicate,
  parsePrefs,
  type AlertKind,
  type AlertPrefs
} from '@shared/alerts'
import type { SessionStatus, WorkspaceState } from '@shared/types'
import { activeWorkspace, findSession } from '@shared/workspaces'
import { makeEmotes, type Emote } from './EmoteLayer'
import { playChime } from './sound'

const PREFS_KEY = 'ant.alertPrefs'

/**
 * Tracks each Claude terminal's status and turns changes into sound, emotes, OS notifications and
 * badges, for every workspace, according to whether that exact terminal is on screen.
 */
export function useAlerts(state: WorkspaceState | null, activate: (sessionId: string) => void) {
  const [statuses, setStatuses] = useState<Record<string, SessionStatus>>({})
  const [emotes, setEmotes] = useState<Emote[]>([])
  /** Terminals with an unseen alert, and what it was (drives the bubble on squares and tabs). */
  const [attention, setAttention] = useState<Record<string, AlertKind>>({})
  const [prefs, setPrefsState] = useState<AlertPrefs>(() =>
    parsePrefs(localStorage.getItem(PREFS_KEY))
  )

  // Latest values for use inside long-lived listeners.
  const live = useRef({ state, prefs, activate })
  live.current = { state, prefs, activate }
  const statusRef = useRef<Record<string, SessionStatus>>({})
  const lastFired = useRef<Record<string, number>>({})

  const fire = useCallback((id: string, prev: SessionStatus, next: SessionStatus) => {
    const { state, prefs } = live.current
    const found = state ? findSession(state, id) : null
    const onScreen =
      !!state &&
      !!found &&
      state.activeWorkspaceId === found.workspace.id &&
      found.workspace.activeSessionId === id &&
      document.hasFocus()
    const docked =
      !!state &&
      !!found &&
      !(state.activeWorkspaceId === found.workspace.id && found.workspace.activeSessionId === id)
    const decision = applyPrefs(decideAlert(prev, next, { focused: onScreen }), prefs)
    if (!decision) return

    const key = `${id}:${decision.kind}`
    const now = Date.now()
    if (isDuplicate(lastFired.current[key], now)) return
    lastFired.current[key] = now

    if (decision.sound) playChime(decision.kind, decision.volume)
    if (decision.emote) {
      setEmotes((list) => [
        ...list,
        ...makeEmotes(
          decision.kind,
          found?.workspace.emoji ?? '✦',
          alertColor(found?.session.color, found?.workspace.color),
          // Terminals that are not open get a dock icon; the first emote flies into it.
          docked && !prefersReducedMotion() ? id : undefined
        )
      ])
    }
    if (decision.notification) {
      const { title, body } = alertText(
        decision.kind,
        found?.session.name ?? 'Claude',
        found?.workspace
      )
      window.api.notify(id, title, body, decision.kind === 'waiting')
    }
    // Re-adding moves a repeat alert to the end, so key order is arrival order (oldest first).
    if (decision.badge) setAttention((a) => ({ ...omit(a, id), [id]: decision.kind }))
  }, [])

  useEffect(
    () =>
      window.api.onStatus((id, next) => {
        const prev = statusRef.current[id] ?? 'idle'
        statusRef.current = { ...statusRef.current, [id]: next }
        setStatuses(statusRef.current)
        fire(id, prev, next)
      }),
    [fire]
  )

  // Clicking an OS notification brings the app forward and shows that terminal, in any workspace.
  useEffect(() => window.api.onActivateTab((id) => live.current.activate(id)), [])

  // Looking at a terminal (or returning to the window while on it) clears its bubble.
  const activeSessionId = state ? activeWorkspace(state).activeSessionId : ''
  useEffect(() => {
    const clear = () => setAttention((a) => (a[activeSessionId] ? omit(a, activeSessionId) : a))
    clear()
    window.addEventListener('focus', clear)
    return () => window.removeEventListener('focus', clear)
  }, [activeSessionId])

  const setPrefs = (next: AlertPrefs) => {
    setPrefsState(next)
    localStorage.setItem(PREFS_KEY, JSON.stringify(next))
  }

  /** Fire a fake "needs input" alert for the visible terminal after a delay, using real focus state. */
  const testAlert = (delayMs: number) =>
    window.setTimeout(() => {
      const s = live.current.state
      if (s) fire(activeWorkspace(s).activeSessionId, 'working', 'waiting')
    }, delayMs)

  const removeEmote = (id: string) => setEmotes((list) => list.filter((e) => e.id !== id))

  return { statuses, emotes, removeEmote, attention, prefs, setPrefs, testAlert }
}

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function omit<T>(obj: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = obj
  void _removed
  return rest
}
