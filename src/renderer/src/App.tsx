import { useEffect, useRef, useState } from 'react'
import type { AlertPrefs } from '@shared/alerts'
import type { SavedSession, WorkspaceState } from '@shared/types'
import {
  activeWorkspace,
  addSession,
  addWorkspace,
  createShell,
  createWorkspace,
  findSession,
  moveSessionToWorkspace,
  removeSession,
  removeWorkspace,
  mergeWorkspaces,
  renameSession,
  reorderWorkspace,
  setSessionColor,
  reorderSession,
  setActiveSession,
  setActiveWorkspace,
  updateWorkspace
} from '@shared/workspaces'
import EmoteLayer from './EmoteLayer'
import NewSessionDialog from './NewSessionDialog'
import SessionSwitcher from './SessionSwitcher'
import Terminal from './Terminal'
import { pendingAlerts } from '@shared/alerts'
import { useAlerts } from './useAlerts'
import WorkspaceTabs from './WorkspaceTabs'

const HOME = '~'

export default function App() {
  const [ws, setWs] = useState<WorkspaceState | null>(null) // null until loaded
  const [dialog, setDialog] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [focusSignal, setFocusSignal] = useState(0)
  const refocus = () => setFocusSignal((n) => n + 1)
  const update = (fn: (s: WorkspaceState) => WorkspaceState) => setWs((s) => (s ? fn(s) : s))

  const activateSession = (id: string) => {
    update((s) => setActiveSession(s, id))
    refocus()
  }
  const { statuses, emotes, removeEmote, attention, prefs, setPrefs, testAlert } = useAlerts(
    ws,
    activateSession
  )

  // Dock icons wait (hidden) for their emote to fly in and land.
  const arriving = new Set(emotes.flatMap((e) => (e.flyTo ? [e.flyTo] : [])))

  // Load the saved workspaces once. The ref stops React StrictMode's dev-only double effect.
  const loadStarted = useRef(false)
  useEffect(() => {
    if (loadStarted.current) return
    loadStarted.current = true
    window.api.loadWorkspaces().then(setWs)
  }, [])

  // Persist every change (the main process validates before writing).
  useEffect(() => {
    if (ws) window.api.saveWorkspaces(ws)
  }, [ws])

  // Render terminals in a stable order, whatever their workspace or position. Moving a terminal's
  // DOM node would reset its scrollback, so reordering/moving must never reorder these elements.
  const renderOrder = useRef<string[]>([])
  const allIds = ws ? ws.workspaces.flatMap((w) => w.sessions.map((s) => s.id)) : []
  const present = new Set(allIds)
  renderOrder.current = [
    ...renderOrder.current.filter((id) => present.has(id)),
    ...allIds.filter((id) => !renderOrder.current.includes(id))
  ]

  if (!ws) return <div className="app" />
  const current = activeWorkspace(ws)

  const addToCurrent = (session: SavedSession) => {
    update((s) => addSession(s, activeWorkspace(s).id, session))
    refocus()
  }
  const addShell = () => addToCurrent(createShell(crypto.randomUUID(), current.sessions))
  const createClaude = (name: string, cwd: string) => {
    setDialog(false)
    addToCurrent({
      id: crypto.randomUUID(),
      name,
      kind: 'claude',
      cwd,
      claudeSessionId: crypto.randomUUID()
    })
  }

  const newWorkspace = () => {
    update((s) =>
      addWorkspace(
        s,
        createWorkspace(s.workspaces, {
          workspaceId: crypto.randomUUID(),
          sessionId: crypto.randomUUID()
        })
      )
    )
    refocus()
  }

  const closeWorkspace = (id: string) => {
    const target = ws.workspaces.find((w) => w.id === id)
    if (!target) return
    const claude = target.sessions.filter((s) => s.kind === 'claude').length
    if (
      claude > 0 &&
      !window.confirm(
        `Close "${target.name}" and end its ${claude} Claude session(s)? Their transcripts stay on disk.`
      )
    ) {
      return
    }
    update((s) =>
      removeWorkspace(
        s,
        id,
        createWorkspace([], { workspaceId: crypto.randomUUID(), sessionId: crypto.randomUUID() })
      )
    )
    refocus()
  }

  const closeSession = (workspaceId: string, sessionId: string) => {
    update((s) => removeSession(s, workspaceId, sessionId, createShell(crypto.randomUUID(), [])))
    refocus()
  }

  return (
    <div className="app">
      <div className="tabbar">
        <WorkspaceTabs
          workspaces={ws.workspaces}
          activeId={ws.activeWorkspaceId}
          statuses={statuses}
          attention={attention}
          dropTargetId={dropTargetId}
          onSelect={(id) => {
            update((s) => setActiveWorkspace(s, id))
            refocus()
          }}
          onRename={(id, name) => {
            update((s) => updateWorkspace(s, id, { name }))
            refocus()
          }}
          onEmoji={(id, emoji) => {
            update((s) => updateWorkspace(s, id, { emoji }))
            refocus()
          }}
          onColor={(id, color) => {
            update((s) => updateWorkspace(s, id, { color }))
            refocus()
          }}
          onMinimize={(id, minimized) => {
            update((s) => updateWorkspace(s, id, { minimized }))
            refocus()
          }}
          onClose={closeWorkspace}
          onReorder={(id, gap) => update((s) => reorderWorkspace(s, id, gap))}
          onMerge={(sourceId, targetId) => {
            update((s) => mergeWorkspaces(s, sourceId, targetId))
            refocus()
          }}
        />
        <button
          className="add"
          onClick={newWorkspace}
          title="New workspace"
          aria-label="New workspace"
        >
          +
        </button>
        <button
          className="add bell"
          onClick={() => setMenuOpen((o) => !o)}
          title="Alert settings"
          aria-label="Alert settings"
          aria-expanded={menuOpen}
        >
          {prefs.sound || prefs.notifications || prefs.emotes ? '🔔' : '🔕'}
        </button>
      </div>

      {menuOpen && (
        <AlertMenu
          prefs={prefs}
          onChange={setPrefs}
          onTest={(delay) => {
            setMenuOpen(false)
            refocus()
            testAlert(delay)
          }}
          onClose={() => {
            setMenuOpen(false)
            refocus()
          }}
        />
      )}

      <div className="panes">
        {/* Every terminal stays mounted so its shell keeps running; only one is visible. */}
        {renderOrder.current.map((id) => {
          const found = findSession(ws, id)
          if (!found) return null
          const { workspace: w, session: s } = found
          return (
            <Terminal
              key={id}
              session={s}
              active={w.id === ws.activeWorkspaceId && id === w.activeSessionId}
              focusSignal={focusSignal}
              tint={s.color ?? w.color}
              onExit={() => closeSession(w.id, id)}
            />
          )
        })}
        <SessionSwitcher
          workspace={current}
          onReorder={(id, gap) => update((s) => reorderSession(s, current.id, id, gap))}
          onMoveToWorkspace={(id, workspaceId) => {
            update((s) =>
              moveSessionToWorkspace(s, id, workspaceId, createShell(crypto.randomUUID(), []))
            )
            refocus()
          }}
          onDropTargetChange={setDropTargetId}
          statuses={statuses}
          attention={attention}
          pending={pendingAlerts(ws, attention)}
          arriving={arriving}
          onOpenAlert={activateSession}
          onSelect={activateSession}
          onRename={(id, name) => {
            update((s) => renameSession(s, id, name))
            refocus()
          }}
          onColor={(id, color) => {
            update((s) => setSessionColor(s, id, color))
            refocus()
          }}
          onClose={(id) => closeSession(current.id, id)}
          onAddShell={addShell}
          onAddClaude={() => setDialog(true)}
        />
        <EmoteLayer emotes={emotes} onDone={removeEmote} />
      </div>

      {dialog && (
        <NewSessionDialog
          defaultCwd={HOME}
          onCreate={createClaude}
          onCancel={() => {
            setDialog(false)
            refocus()
          }}
        />
      )}
    </div>
  )
}

function AlertMenu({
  prefs,
  onChange,
  onTest,
  onClose
}: {
  prefs: AlertPrefs
  onChange: (p: AlertPrefs) => void
  onTest: (delayMs: number) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const row = (key: keyof AlertPrefs, label: string) => (
    <label className="menu-row">
      <input
        type="checkbox"
        checked={prefs[key]}
        onChange={(e) => onChange({ ...prefs, [key]: e.target.checked })}
      />
      {label}
    </label>
  )
  return (
    <div className="menu-backdrop" onMouseDown={onClose}>
      <div
        className="menu"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Alert settings"
      >
        <div className="menu-title">Alerts</div>
        {row('sound', 'Sound')}
        {row('notifications', 'Notifications (when not watching that terminal)')}
        {row('emotes', 'Floating emotes')}
        <div className="menu-actions">
          <button onClick={() => onTest(0)}>Test now</button>
          <button onClick={() => onTest(4000)} title="Switch workspaces or apps within 4 seconds">
            Test in 4s
          </button>
        </div>
      </div>
    </div>
  )
}
