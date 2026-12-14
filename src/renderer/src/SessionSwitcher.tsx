import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AlertKind } from '@shared/alerts'
import {
  CHIP_SIZE,
  abbreviate,
  chipTop,
  clamp01,
  columnMaxHeight,
  dragToFraction,
  insertionIndex,
  shouldAnchorUp
} from '@shared/layout'
import type { SessionStatus, Workspace } from '@shared/types'
import RenameInput from './RenameInput'
import StatusDot from './StatusDot'

const POSITION_KEY = 'ant.switcherY'
const DRAG_THRESHOLD_PX = 4 // moving the chip
const SQUARE_DRAG_START_PX = 5 // picking up a square
const SCROLL_ZONE_PX = 36
const SCROLL_MAX_SPEED = 14
/** Labels slide out to the left of the column, so the drop zone extends that far. */
const LABEL_REACH_PX = 260

interface Props {
  workspace: Workspace
  /** The other workspaces, as drop targets for moving a terminal. */
  others: { id: string; name: string; emoji: string }[]
  statuses: Record<string, SessionStatus>
  attention: Record<string, AlertKind>
  onSelect: (sessionId: string) => void
  onRename: (sessionId: string, name: string) => void
  onClose: (sessionId: string) => void
  onAddShell: () => void
  onAddClaude: () => void
  /** Reorder within this workspace; `gap` is an index into the current list (0..n). */
  onReorder: (sessionId: string, gap: number) => void
  onMoveToWorkspace: (sessionId: string, workspaceId: string) => void
  /** Tells the tab bar which workspace tab is currently under a dragged terminal. */
  onDropTargetChange: (workspaceId: string | null) => void
}

interface DragView {
  id: string
  label: string
  initials: string
  x: number
  y: number
  dropIndex: number | null
  overWorkspaceId: string | null
}

/**
 * A draggable chip on the right edge. Hover (or click to pin) to expand a scrollable column of
 * small squares, one per terminal in the workspace. Drag a square to reorder it, or onto another
 * workspace's tab to move it there.
 */
export default function SessionSwitcher(p: Props) {
  const root = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLDivElement>(null)
  const [fraction, setFraction] = useState(() => {
    const saved = localStorage.getItem(POSITION_KEY)
    return saved === null ? 0.35 : clamp01(Number(saved))
  })
  const [height, setHeight] = useState(600)
  const [pinned, setPinned] = useState(false)
  const [movingChip, setMovingChip] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [dragView, setDragView] = useState<DragView | null>(null)
  const chipDrag = useRef<{ startY: number; startFraction: number; moved: boolean } | null>(null)

  // Latest props for use inside window-level drag listeners.
  const latest = useRef(p)
  latest.current = p

  // ---------- keep the chip inside the pane ----------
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
  const maxHeight = columnMaxHeight(top, height, up)

  // Keep the open terminal's square visible inside the scrolling column.
  const scrollActiveIntoView = useCallback(() => {
    const col = columnRef.current
    const el = col?.querySelector<HTMLElement>('.sq.active')
    if (!col || !el) return
    const c = col.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    if (r.top < c.top) col.scrollTop -= c.top - r.top + 8
    else if (r.bottom > c.bottom) col.scrollTop += r.bottom - c.bottom + 8
  }, [])
  useEffect(() => {
    scrollActiveIntoView()
  }, [p.workspace.activeSessionId, p.workspace.sessions.length, pinned, scrollActiveIntoView])

  // ---------- dragging the chip along the edge ----------
  const onChipDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    chipDrag.current = { startY: e.clientY, startFraction: fraction, moved: false }
  }
  const onChipMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = chipDrag.current
    if (!d) return
    const dy = e.clientY - d.startY
    if (!d.moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return
    d.moved = true
    setMovingChip(true)
    setFraction(dragToFraction(d.startFraction, dy, height))
  }
  const onChipUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = chipDrag.current
    chipDrag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
    setMovingChip(false)
    if (!d) return
    if (d.moved) localStorage.setItem(POSITION_KEY, String(fraction))
    else setPinned((v) => !v) // a plain click pins/unpins the column
  }

  // ---------- dragging a square: reorder, or move to another workspace ----------
  const press = useRef<{ id: string; startX: number; startY: number; active: boolean } | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const target = useRef<{ dropIndex: number | null; overWorkspaceId: string | null }>({
    dropIndex: null,
    overWorkspaceId: null
  })
  const raf = useRef(0)
  const suppressClick = useRef(false)
  const listeners = useRef<{
    move: (e: PointerEvent) => void
    up: () => void
    key: (e: KeyboardEvent) => void
  } | null>(null)

  /** Work out what is under the pointer: another workspace's tab, or a gap in the column. */
  const evaluate = useCallback((x: number, y: number) => {
    if (!press.current?.active) return
    let dropIndex: number | null = null
    let overWorkspaceId: string | null = null
    const tab = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-workspace-id]')
    const col = columnRef.current
    if (tab && tab.dataset.workspaceId !== latest.current.workspace.id) {
      overWorkspaceId = tab.dataset.workspaceId ?? null
    } else if (col) {
      const r = col.getBoundingClientRect()
      if (
        x >= r.left - LABEL_REACH_PX &&
        x <= r.right + 24 &&
        y >= r.top - 8 &&
        y <= r.bottom + 8
      ) {
        const rowEls = col.querySelectorAll<HTMLElement>('.sq-row[data-sid]')
        const mids = Array.from(rowEls, (el) => {
          const b = el.getBoundingClientRect()
          return b.top + b.height / 2
        })
        dropIndex = insertionIndex(mids, y)
      }
    }
    target.current = { dropIndex, overWorkspaceId }
    setDragView((v) => (v ? { ...v, x, y, dropIndex, overWorkspaceId } : v))
    latest.current.onDropTargetChange(overWorkspaceId)
  }, [])

  /** While a square is held near the top or bottom of the column, scroll it. */
  const autoScroll = useCallback(() => {
    raf.current = 0
    if (!press.current?.active) return
    const col = columnRef.current
    if (col) {
      const r = col.getBoundingClientRect()
      const { x, y } = pointer.current
      if (x >= r.left - LABEL_REACH_PX && x <= r.right + 24) {
        const intoTop = SCROLL_ZONE_PX - (y - r.top)
        const intoBottom = SCROLL_ZONE_PX - (r.bottom - y)
        let dy = 0
        if (intoTop > 0)
          dy = -Math.min(SCROLL_MAX_SPEED, 2 + (intoTop / SCROLL_ZONE_PX) * SCROLL_MAX_SPEED)
        else if (intoBottom > 0)
          dy = Math.min(SCROLL_MAX_SPEED, 2 + (intoBottom / SCROLL_ZONE_PX) * SCROLL_MAX_SPEED)
        if (dy !== 0) {
          col.scrollTop += dy
          evaluate(x, y)
        }
      }
    }
    raf.current = requestAnimationFrame(autoScroll)
  }, [evaluate])

  const finish = useCallback((apply: boolean) => {
    const pr = press.current
    press.current = null
    const l = listeners.current
    if (l) {
      window.removeEventListener('pointermove', l.move)
      window.removeEventListener('pointerup', l.up)
      window.removeEventListener('pointercancel', l.up)
      window.removeEventListener('keydown', l.key)
    }
    cancelAnimationFrame(raf.current)
    raf.current = 0
    document.body.classList.remove('dnd-active')
    if (!pr?.active) return // it was just a click; let onClick handle it
    suppressClick.current = true // the click that follows a drag must not select
    setTimeout(() => (suppressClick.current = false), 0)
    setDragView(null)
    latest.current.onDropTargetChange(null)
    if (!apply) return
    const { dropIndex, overWorkspaceId } = target.current
    if (overWorkspaceId) latest.current.onMoveToWorkspace(pr.id, overWorkspaceId)
    else if (dropIndex !== null) latest.current.onReorder(pr.id, dropIndex)
  }, [])

  useEffect(() => {
    listeners.current = {
      move: (e) => {
        const pr = press.current
        if (!pr) return
        pointer.current = { x: e.clientX, y: e.clientY }
        if (!pr.active) {
          if (Math.hypot(e.clientX - pr.startX, e.clientY - pr.startY) < SQUARE_DRAG_START_PX)
            return
          pr.active = true
          const s = latest.current.workspace.sessions.find((x) => x.id === pr.id)
          setDragView({
            id: pr.id,
            label: s?.name ?? '',
            initials: abbreviate(s?.name ?? ''),
            x: e.clientX,
            y: e.clientY,
            dropIndex: null,
            overWorkspaceId: null
          })
          document.body.classList.add('dnd-active')
          raf.current = requestAnimationFrame(autoScroll)
        }
        evaluate(e.clientX, e.clientY)
      },
      up: () => finish(true),
      key: (e) => {
        if (e.key === 'Escape') finish(false)
      }
    }
  }, [autoScroll, evaluate, finish])

  // Never leave window listeners behind if the switcher unmounts mid-drag.
  useEffect(() => () => finish(false), [finish])

  const beginPress = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || editingId) return
    press.current = { id, startX: e.clientX, startY: e.clientY, active: false }
    pointer.current = { x: e.clientX, y: e.clientY }
    const l = listeners.current
    if (!l) return
    window.addEventListener('pointermove', l.move)
    window.addEventListener('pointerup', l.up)
    window.addEventListener('pointercancel', l.up)
    window.addEventListener('keydown', l.key)
  }

  const sessions = p.workspace.sessions
  const dragFrom = dragView ? sessions.findIndex((s) => s.id === dragView.id) : -1
  const showDrop =
    !!dragView &&
    dragView.dropIndex !== null &&
    dragView.dropIndex !== dragFrom &&
    dragView.dropIndex !== dragFrom + 1
  const dropTarget = dragView?.overWorkspaceId
    ? p.others.find((o) => o.id === dragView.overWorkspaceId)
    : undefined

  const chipAttention =
    sessions.map((s) => p.attention[s.id]).find((k) => k === 'waiting') ??
    sessions.map((s) => p.attention[s.id]).find(Boolean)

  return (
    <div
      ref={root}
      className={`switcher ${up ? 'up' : ''} ${pinned ? 'open' : ''} ${movingChip ? 'dragging' : ''} ${dragView ? 'sorting' : ''}`}
      style={{ top: up ? top + CHIP_SIZE : top }}
      onMouseEnter={() => requestAnimationFrame(scrollActiveIntoView)}
    >
      <button
        className="chip"
        aria-label={`Terminals in ${p.workspace.name}`}
        aria-expanded={pinned}
        title="Drag to move · click to pin open"
        onPointerDown={onChipDown}
        onPointerMove={onChipMove}
        onPointerUp={onChipUp}
        onPointerCancel={onChipUp}
      >
        {p.workspace.emoji}
        {chipAttention && (
          <span className="bubble">{chipAttention === 'waiting' ? '❓' : '✅'}</span>
        )}
      </button>

      <div ref={columnRef} className="column" role="list" style={{ maxHeight }}>
        {sessions.map((s, i) => {
          const active = s.id === p.workspace.activeSessionId
          const attn = p.attention[s.id]
          const editing = editingId === s.id
          const classes = [
            'sq-row',
            editing ? 'editing' : '',
            dragView?.id === s.id ? 'source' : '',
            showDrop && dragView?.dropIndex === i ? 'drop-before' : '',
            showDrop && dragView?.dropIndex === sessions.length && i === sessions.length - 1
              ? 'drop-after'
              : ''
          ]
          return (
            <div
              key={s.id}
              data-sid={s.id}
              className={classes.filter(Boolean).join(' ')}
              role="listitem"
            >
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
                title="Drag to reorder or onto a workspace · double-click to rename · Alt+↑/↓ to reorder"
                onPointerDown={(e) => beginPress(e, s.id)}
                onClick={() => {
                  if (!suppressClick.current) p.onSelect(s.id)
                }}
                onDoubleClick={() => setEditingId(s.id)}
                onKeyDown={(e) => {
                  if (!e.altKey) return
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    p.onReorder(s.id, i - 1)
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    p.onReorder(s.id, i + 2)
                  }
                }}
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

      {dragView &&
        createPortal(
          <div className="drag-ghost" style={{ left: dragView.x + 14, top: dragView.y + 14 }}>
            <span className="sq-ghost">{dragView.initials}</span>
            <span>{dragView.label}</span>
            {dropTarget && (
              <span className="ghost-hint">
                → {dropTarget.emoji} {dropTarget.name}
              </span>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
