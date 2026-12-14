import { useEffect, useRef, useState } from 'react'
import type { AlertKind } from '@shared/alerts'
import {
  CHIP_SIZE,
  abbreviate,
  chipTop,
  clamp01,
  dragToFraction,
  shouldAnchorUp
} from '@shared/layout'
import type { SessionStatus, Workspace } from '@shared/types'
import RenameInput from './RenameInput'
import StatusDot from './StatusDot'

const POSITION_KEY = 'ant.switcherY'
const DRAG_THRESHOLD_PX = 4

interface Props {
  workspace: Workspace
  statuses: Record<string, SessionStatus>
  attention: Record<string, AlertKind>
  onSelect: (sessionId: string) => void
  onRename: (sessionId: string, name: string) => void
  onClose: (sessionId: string) => void
  onAddShell: () => void
  onAddClaude: () => void
}

/**
 * A draggable chip on the right edge. Hover (or click to pin) to expand a column of small squares,
 * one per terminal in the workspace. Hover a square to read its title; double-click to rename.
 */
export default function SessionSwitcher(p: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [fraction, setFraction] = useState(() => {
    const saved = localStorage.getItem(POSITION_KEY)
    return saved === null ? 0.35 : clamp01(Number(saved))
  })
  const [height, setHeight] = useState(600)
  const [pinned, setPinned] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const drag = useRef<{ startY: number; startFraction: number; moved: boolean } | null>(null)

  // Track the pane height so the chip stays inside it as the window resizes.
  useEffect(() => {
    const parent = root.current?.parentElement
    if (!parent) return
    const update = () => setHeight(parent.clientHeight)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])

  // A pinned column closes on an outside click or Escape.
  useEffect(() => {
    if (!pinned) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setPinned(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPinned(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [pinned])

  const rows = p.workspace.sessions.length + 1 // +1 for the add row
  const top = chipTop(fraction, height)
  const up = shouldAnchorUp(top, rows, height)

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startY: e.clientY, startFraction: fraction, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.startY
    if (!d.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return
    d.moved = true
    setDragging(true)
    setFraction(dragToFraction(d.startFraction, dy, height))
  }
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
    setDragging(false)
    if (!d) return
    if (d.moved) localStorage.setItem(POSITION_KEY, String(fraction))
    else setPinned((v) => !v) // a plain click pins/unpins the column
  }

  const chipAttention =
    p.workspace.sessions.map((s) => p.attention[s.id]).find((k) => k === 'waiting') ??
    p.workspace.sessions.map((s) => p.attention[s.id]).find(Boolean)

  return (
    <div
      ref={root}
      className={`switcher ${up ? 'up' : ''} ${pinned ? 'open' : ''} ${dragging ? 'dragging' : ''}`}
      style={{ top: up ? top + CHIP_SIZE : top }}
    >
      <button
        className="chip"
        aria-label={`Terminals in ${p.workspace.name}`}
        aria-expanded={pinned}
        title="Drag to move · click to pin open"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {p.workspace.emoji}
        {chipAttention && (
          <span className="bubble">{chipAttention === 'waiting' ? '❓' : '✅'}</span>
        )}
      </button>

      <div className="column" role="list">
        {p.workspace.sessions.map((s) => {
          const active = s.id === p.workspace.activeSessionId
          const attn = p.attention[s.id]
          const editing = editingId === s.id
          return (
            <div key={s.id} className={`sq-row ${editing ? 'editing' : ''}`} role="listitem">
              <div className="sq-label">
                {editing ? (
                  <RenameInput
                    className="rename sq-input"
                    initial={s.name}
                    onDone={(v) => {
                      setEditingId(null)
                      p.onRename(s.id, v)
                    }}
                  />
                ) : (
                  <span className="sq-name" onDoubleClick={() => setEditingId(s.id)}>
                    {s.name}
                  </span>
                )}
                <button
                  className="sq-close"
                  aria-label={`Close ${s.name}`}
                  onClick={() => p.onClose(s.id)}
                >
                  ×
                </button>
              </div>
              <button
                className={`sq ${active ? 'active' : ''} ${attn ? 'attn' : ''}`}
                aria-label={`${s.name}${attn ? (attn === 'waiting' ? ' (needs your input)' : ' (finished)') : ''}`}
                aria-current={active}
                title="Double-click to rename"
                onClick={() => p.onSelect(s.id)}
                onDoubleClick={() => setEditingId(s.id)}
              >
                <span className="sq-text">{abbreviate(s.name)}</span>
                {s.kind === 'claude' && <StatusDot status={p.statuses[s.id] ?? 'idle'} />}
                {attn && <span className="bubble">{attn === 'waiting' ? '❓' : '✅'}</span>}
              </button>
            </div>
          )
        })}
        <div className="sq-row add-row">
          <button
            className="sq add-sq"
            onClick={p.onAddShell}
            title="New shell here"
            aria-label="New shell"
          >
            $
          </button>
          <button
            className="sq add-sq"
            onClick={p.onAddClaude}
            title="New Claude session here"
            aria-label="New Claude session"
          >
            ✦
          </button>
        </div>
      </div>
    </div>
  )
}
