import { useEffect, useRef, useState } from 'react'
import type { SavedSession, SessionStatus } from '@shared/types'
import { nextName } from '@shared/names'
import NewSessionDialog from './NewSessionDialog'
import Terminal from './Terminal'

const HOME = '~'

/** A new shell tab, named after the tabs that already exist (so names survive relaunches). */
const newShell = (existing: SavedSession[]): SavedSession => ({
  id: crypto.randomUUID(),
  name: nextName(existing.map((t) => t.name)),
  kind: 'shell',
  cwd: HOME
})

export default function App() {
  const [tabs, setTabs] = useState<SavedSession[] | null>(null) // null until restored
  const [activeId, setActiveId] = useState('')
  const [dialog, setDialog] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [focusSignal, setFocusSignal] = useState(0)
  const [statuses, setStatuses] = useState<Record<string, SessionStatus>>({})
  const refocus = () => setFocusSignal((n) => n + 1)

  useEffect(
    () => window.api.onStatus((id, status) => setStatuses((prev) => ({ ...prev, [id]: status }))),
    []
  )

  // Restore the saved workspace once on startup. The ref stops React StrictMode's dev-only
  // double effect from creating and saving two initial shells.
  const restoreStarted = useRef(false)
  useEffect(() => {
    if (restoreStarted.current) return
    restoreStarted.current = true
    window.api.listSessions().then((saved) => {
      const initial = saved.length ? saved : [newShell([])]
      if (!saved.length) window.api.saveSession(initial[0])
      setTabs(initial)
      setActiveId(initial[0].id)
    })
  }, [])

  if (!tabs) return <div className="app" />

  const add = (s: SavedSession) => {
    window.api.saveSession(s)
    setTabs((prev) => [...(prev ?? []), s])
    setActiveId(s.id)
    refocus()
  }

  const activate = (id: string) => {
    setActiveId(id)
    refocus()
  }

  const createClaude = (name: string, cwd: string) => {
    setDialog(false)
    add({
      id: crypto.randomUUID(),
      name,
      kind: 'claude',
      cwd,
      claudeSessionId: crypto.randomUUID()
    })
  }

  const rename = (id: string, name: string) => {
    setEditingId(null)
    refocus()
    const trimmed = name.trim()
    const tab = tabs.find((t) => t.id === id)
    if (!tab || !trimmed || trimmed === tab.name) return
    const updated = { ...tab, name: trimmed }
    window.api.saveSession(updated)
    setTabs(tabs.map((t) => (t.id === id ? updated : t)))
  }

  const close = (id: string) => {
    window.api.removeSession(id)
    const next = tabs.filter((t) => t.id !== id)
    if (next.length === 0) {
      const t = newShell([])
      window.api.saveSession(t)
      setTabs([t])
      setActiveId(t.id)
      return
    }
    setTabs(next)
    if (id === activeId) setActiveId(next[next.length - 1].id)
    refocus()
  }

  return (
    <div className="app">
      <div className="tabbar">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`tab ${t.id === activeId ? 'active' : ''}`}
            onClick={() => activate(t.id)}
            onDoubleClick={() => setEditingId(t.id)}
            title="Double-click to rename"
          >
            <span className="kind">{t.kind === 'claude' ? '✦' : '$'}</span>
            {t.kind === 'claude' && <StatusDot status={statuses[t.id] ?? 'idle'} />}
            {editingId === t.id ? (
              <RenameInput initial={t.name} onDone={(v) => rename(t.id, v)} />
            ) : (
              <span>{t.name}</span>
            )}
            <button
              className="close"
              onClick={(e) => {
                e.stopPropagation()
                close(t.id)
              }}
              aria-label={`Close ${t.name}`}
            >
              ×
            </button>
          </div>
        ))}
        <button
          className="add"
          onClick={() => add(newShell(tabs))}
          aria-label="New shell tab"
          title="New shell"
        >
          +
        </button>
        <button className="add claude" onClick={() => setDialog(true)} title="New Claude session">
          ✦ New Claude session
        </button>
      </div>
      <div className="panes">
        {tabs.map((t) => (
          <Terminal
            key={t.id}
            session={t}
            active={t.id === activeId}
            focusSignal={focusSignal}
            onExit={() => close(t.id)}
          />
        ))}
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

function RenameInput({ initial, onDone }: { initial: string; onDone: (value: string) => void }) {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (v: string) => {
    if (done.current) return
    done.current = true
    onDone(v)
  }
  return (
    <input
      className="rename"
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value)
        if (e.key === 'Escape') finish(initial)
      }}
    />
  )
}

const STATUS_LABEL: Record<SessionStatus, string> = {
  idle: 'Idle',
  working: 'Working…',
  waiting: 'Needs your input',
  done: 'Done: your turn'
}

function StatusDot({ status }: { status: SessionStatus }) {
  return (
    <span
      className={`dot ${status}`}
      role="img"
      aria-label={STATUS_LABEL[status]}
      title={STATUS_LABEL[status]}
    />
  )
}
