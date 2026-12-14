import { useCallback, useEffect, useRef, useState } from 'react'
import {
  alertText,
  applyPrefs,
  decideAlert,
  isDuplicate,
  parsePrefs,
  type AlertPrefs
} from '@shared/alerts'
import type { SavedSession, SessionStatus } from '@shared/types'
import { makeEmotes, type Emote } from './EmoteLayer'
import { playChime } from './sound'

const PREFS_KEY = 'ant.alertPrefs'

/**
 * Tracks each Claude tab's status and turns changes into sound, emotes, OS notifications and
 * tab badges, according to whether you're looking at that tab and your preferences.
 */
export function useAlerts(
  activeId: string,
  tabs: SavedSession[] | null,
  activate: (id: string) => void
) {
  const [statuses, setStatuses] = useState<Record<string, SessionStatus>>({})
  const [emotes, setEmotes] = useState<Emote[]>([])
  const [attention, setAttention] = useState<Record<string, boolean>>({})
  const [prefs, setPrefsState] = useState<AlertPrefs>(() =>
    parsePrefs(localStorage.getItem(PREFS_KEY))
  )

  // Latest values for use inside long-lived listeners.
  const live = useRef({ activeId, tabs, prefs, activate })
  live.current = { activeId, tabs, prefs, activate }
  const statusRef = useRef<Record<string, SessionStatus>>({})
  const lastFired = useRef<Record<string, number>>({})

  const fire = useCallback((id: string, prev: SessionStatus, next: SessionStatus) => {
    const { activeId, tabs, prefs } = live.current
    const focused = activeId === id && document.hasFocus()
    const decision = applyPrefs(decideAlert(prev, next, { focused }), prefs)
    if (!decision) return

    const key = `${id}:${decision.kind}`
    const now = Date.now()
    if (isDuplicate(lastFired.current[key], now)) return
    lastFired.current[key] = now

    if (decision.sound) playChime(decision.kind, decision.volume)
    if (decision.emote) setEmotes((list) => [...list, ...makeEmotes(decision.kind, id)])
    if (decision.notification) {
      const name = tabs?.find((t) => t.id === id)?.name ?? 'Claude'
      const { title, body } = alertText(decision.kind, name)
      window.api.notify(id, title, body, decision.kind === 'waiting')
    }
    if (decision.badge) setAttention((a) => ({ ...a, [id]: true }))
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

  // Clicking an OS notification brings the app forward and switches to that tab.
  useEffect(() => window.api.onActivateTab((id) => live.current.activate(id)), [])

  // Visiting a tab (or returning to the window while on it) clears its badge.
  useEffect(() => {
    const clear = () => setAttention((a) => (a[activeId] ? { ...a, [activeId]: false } : a))
    clear()
    window.addEventListener('focus', clear)
    return () => window.removeEventListener('focus', clear)
  }, [activeId])

  const setPrefs = (next: AlertPrefs) => {
    setPrefsState(next)
    localStorage.setItem(PREFS_KEY, JSON.stringify(next))
  }

  /** Fire a fake "needs input" alert for the active tab after a delay, using real focus state. */
  const testAlert = (delayMs: number) =>
    window.setTimeout(() => fire(live.current.activeId, 'working', 'waiting'), delayMs)

  const removeEmote = (id: string) => setEmotes((list) => list.filter((e) => e.id !== id))

  return { statuses, emotes, removeEmote, attention, prefs, setPrefs, testAlert }
}
