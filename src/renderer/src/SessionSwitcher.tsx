import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AlertKind, PendingAlert } from '@shared/alerts'
import {
  CHIP_SIZE,
  abbreviate,
  chipTop,
  clamp01,
  columnMaxHeight,
  dragToFraction,
  finalIndexToGap,
  insertionIndex,
  previewOrder,
  shouldAnchorUp
} from '@shared/layout'
import type { SessionStatus, Workspace } from '@shared/types'
import { TAB_COLORS } from '@shared/workspaces'
import RenameInput from './RenameInput'
import StatusDot from './StatusDot'

const DOCK_GAP = 10
const POSITION_KEY = 'ant.switcherY'
const DRAG_THRESHOLD_PX = 4 // moving the chip
const SQUARE_DRAG_START_PX = 5 // picking up a square
const SCROLL_ZONE_PX = 36
const SCROLL_MAX_SPEED = 14
/** Labels slide out to the left of the column, so the drop zone extends that far. */
const LABEL_REACH_PX = 260
/** After a drop, titles stay collapsed until the pointer has really moved. */
const SETTLE_DISTANCE_PX = 8
/** Ignore a double-click this soon after a drop: it can't be a deliberate rename. */
const DBLCLICK_GUARD_MS = 500
/** Half the size of the floating square, used to keep it inside the window. */
const GHOST_HALF_PX = 20
const SLIDE_MS = 170

interface Props {
  workspace: Workspace
  statuses: Record<string, SessionStatus>
  attention: Record<string, AlertKind>
  /** Unseen alerts for terminals that aren't on screen, oldest first. */
  pending: PendingAlert[]
  /** Jump to the terminal (and workspace) an alert came from. */
  onOpenAlert: (sessionId: string) => void
  /** Terminals whose alert emote is still flying in; their icon appears when it lands. */
  arriving: Set<string>
  onSelect: (sessionId: string) => void
  onRename: (sessionId: string, name: string) => void
  onColor: (sessionId: string, color: string | null) => void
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
  initials: string
  x: number
  y: number
  /** Where it would land among the OTHER terminals (0..n-1), or null when not over the column. */
  finalIndex: number | null
  overWorkspaceId: string | null
}

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A draggable chip on the right edge. Hover (or click to pin) to expand a scrollable column of
 * small squares, one per terminal in the workspace. Pick a square up and it lifts out of the
 * column and follows the pointer while the others slide aside to make room, like moving an app
 * icon on a phone. Drop it in the column to reorder, or on another workspace's tab to move it.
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
  /** The terminal whose colour options are open, and where to anchor them (window coordinates). */
  const [colorFor, setColorFor] = useState<{
    id: string
    right: number
    top: number
    above: boolean
  } | null>(null)
  const [dragView, setDragView] = useState<DragView | null>(null)
  /** True right after a drop, until the pointer moves: keeps titles from popping open. */
  const [settling, setSettling] = useState(false)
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

  // When the column scrolls, its scrollbar pushes the squares left; shift the chip by the same
  // amount so the two stay aligned.
  useEffect(() => {
    const col = columnRef.current
    const el = root.current
    if (!col || !el) return
    const measure = () => {
      const w = col.offsetParent === null ? 0 : col.offsetWidth - col.clientWidth
      el.style.setProperty('--sb', `${w}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(col)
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

  // ---------- sliding squares aside (FLIP) ----------
  // Whenever rows change position (a gap opens, a terminal closes, ...) animate each from where it
  // was to where it is now, instead of snapping.
  const rowTops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const col = columnRef.current
    if (!col) return
    // A closed column is display:none, so every row would read offsetTop 0. Forget positions
    // then, so opening it never animates from a bogus start.
    if (col.offsetParent === null) {
      rowTops.current = new Map()
      return
    }
    const reduce = prefersReducedMotion()
    const next = new Map<string, number>()
    col.querySelectorAll<HTMLElement>('.sq-row[data-sid]').forEach((el) => {
      const id = el.dataset.sid as string
      const now = el.offsetTop
      next.set(id, now)
      const settled = rowTops.current.get(id)
      // Start from where the row is currently DRAWN (layout top plus any in-flight slide), so an
      // interrupted animation continues instead of jumping.
      const drawn =
        settled === undefined
          ? undefined
          : settled + new DOMMatrix(getComputedStyle(el).transform).m42
      if (drawn !== undefined && settled !== now && !reduce) {
        el.style.transition = 'none'
        el.style.transform = `translateY(${drawn - now}px)`
        void el.offsetHeight // commit the starting position before animating
        el.style.transition = `transform ${SLIDE_MS}ms ease`
        el.style.transform = ''
      }
    })
    rowTops.current = next
  })

  // ---------- picking a square up ----------
  const press = useRef<{ id: string; startX: number; startY: number; active: boolean } | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const target = useRef<{ finalIndex: number | null; overWorkspaceId: string | null }>({
    finalIndex: null,
    overWorkspaceId: null
  })
  const raf = useRef(0)
  const suppressClick = useRef(false)
  const lastDropAt = useRef(0)
  const dropPoint = useRef({ x: 0, y: 0 })
  const listeners = useRef<{
    move: (e: PointerEvent) => void
    up: () => void
    key: (e: KeyboardEvent) => void
  } | null>(null)

  /** Work out what is under the pointer: another workspace's tab, or a slot in the column. */
  const evaluate = useCallback((x: number, y: number) => {
    const pr = press.current
    if (!pr?.active) return
    let finalIndex: number | null = null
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
        // Compare against the OTHER rows using layout positions (not animated ones), so the
        // sliding animation can't make the slot flicker back and forth.
        const colTop = r.top - col.scrollTop
        const mids: number[] = []
        col.querySelectorAll<HTMLElement>('.sq-row[data-sid]').forEach((el) => {
          if (el.dataset.sid !== pr.id) mids.push(colTop + el.offsetTop + el.offsetHeight / 2)
        })
        finalIndex = insertionIndex(mids, y)
      }
    }
    target.current = { finalIndex, overWorkspaceId }
    setDragView((v) => (v ? { ...v, x, y, finalIndex, overWorkspaceId } : v))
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
    lastDropAt.current = Date.now()
    dropPoint.current = { ...pointer.current }
    setSettling(true) // keep titles collapsed until the pointer moves
    setDragView(null)
    latest.current.onDropTargetChange(null)
    if (!apply) return

    const { finalIndex, overWorkspaceId } = target.current
    if (overWorkspaceId) {
      latest.current.onMoveToWorkspace(pr.id, overWorkspaceId)
    } else if (finalIndex !== null) {
      const from = latest.current.workspace.sessions.findIndex((s) => s.id === pr.id)
      if (from !== -1 && finalIndex !== from) {
        latest.current.onReorder(pr.id, finalIndexToGap(from, finalIndex))
      }
    }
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
          const from = latest.current.workspace.sessions.findIndex((x) => x.id === pr.id)
          target.current = { finalIndex: from, overWorkspaceId: null }
          setDragView({
            id: pr.id,
            initials: abbreviate(s?.name ?? ''),
            x: e.clientX,
            y: e.clientY,
            finalIndex: from,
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

  // After a drop, let titles slide out again once the pointer has actually moved.
  useEffect(() => {
    if (!settling) return
    const onMove = (e: PointerEvent) => {
      const d = dropPoint.current
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= SETTLE_DISTANCE_PX) setSettling(false)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [settling])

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

  const startRename = (id: string) => {
    if (Date.now() - lastDropAt.current < DBLCLICK_GUARD_MS) return
    setEditingId(id)
  }

  // While dragging, show the order the drop would produce; the dragged square's own row becomes
  // an empty dashed slot that the others slide around.
  const baseIds = p.workspace.sessions.map((s) => s.id)
  const originalIndex = dragView ? baseIds.indexOf(dragView.id) : -1
  const shownIds = dragView
    ? previewOrder(baseIds, dragView.id, dragView.finalIndex ?? originalIndex)
    : baseIds
  const byId = new Map(p.workspace.sessions.map((s) => [s.id, s]))

  const chipAttention =
    p.workspace.sessions.map((s) => p.attention[s.id]).find((k) => k === 'waiting') ??
    p.workspace.sessions.map((s) => p.attention[s.id]).find(Boolean)

  // The dock hangs directly below the chip, in line with it, and runs down from there.
  const dockTop = top + CHIP_SIZE + DOCK_GAP

  const sameWorkspace = p.pending.filter((a) => a.workspaceId === p.workspace.id).length

  // The floating square follows the pointer but never leaves the window.
  const ghostX = dragView
    ? Math.min(Math.max(dragView.x, GHOST_HALF_PX), window.innerWidth - GHOST_HALF_PX)
    : 0
  const ghostY = dragView
    ? Math.min(Math.max(dragView.y, GHOST_HALF_PX), window.innerHeight - GHOST_HALF_PX)
    : 0

  return (
    <>
      <div
        ref={root}
        className={[
          'switcher',
          up ? 'up' : '',
          pinned || colorFor ? 'open' : '',
          movingChip ? 'dragging' : '',
          dragView ? 'sorting' : '',
          settling ? 'settling' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ top: up ? top + CHIP_SIZE : top }}
        onMouseEnter={() => {
          if (!press.current?.active) requestAnimationFrame(scrollActiveIntoView)
        }}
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
          {sameWorkspace > 0 && (
            <span className="chip-count" aria-label={`${sameWorkspace} unseen alerts here`}>
              {sameWorkspace}
            </span>
          )}
          {chipAttention && (
            <span className="bubble">{chipAttention === 'waiting' ? '❓' : '✅'}</span>
          )}
        </button>

        <div ref={columnRef} className="column" role="list" style={{ maxHeight }}>
          {shownIds.map((id) => {
            const s = byId.get(id)
            if (!s) return null
            const i = baseIds.indexOf(id)
            const active = id === p.workspace.activeSessionId
            const attn = p.attention[id]
            const editing = editingId === id
            const isSlot = dragView?.id === id
            return (
              <div
                key={id}
                data-sid={id}
                className={[
                  'sq-row',
                  editing ? 'editing' : '',
                  isSlot ? 'slot' : '',
                  colorFor?.id === id ? 'picking' : '',
                  s.color ? 'colored' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={s.color ? ({ '--sq-color': s.color } as React.CSSProperties) : undefined}
                role="listitem"
              >
                <div className="sq-label">
                  {editing ? (
                    <RenameInput
                      className="rename sq-input"
                      initial={s.name}
                      onDone={(v) => {
                        setEditingId(null)
                        p.onRename(id, v)
                      }}
                    />
                  ) : (
                    <span className="sq-name" onDoubleClick={() => startRename(id)}>
                      {s.name}
                    </span>
                  )}
                  <button
                    className={`sq-color ${s.color ? 'set' : ''}`}
                    style={s.color ? { background: s.color } : undefined}
                    aria-label={`Colour for ${s.name}`}
                    title="Colour"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect()
                      const above = r.bottom + 64 > window.innerHeight
                      setColorFor(
                        colorFor?.id === id
                          ? null
                          : {
                              id,
                              right: Math.max(8, window.innerWidth - r.right - 6),
                              top: above ? r.top - 6 : r.bottom + 6,
                              above
                            }
                      )
                    }}
                  />
                  <button
                    className="sq-close"
                    aria-label={`Close ${s.name}`}
                    onClick={() => p.onClose(id)}
                  >
                    ×
                  </button>
                </div>
                <button
                  className={`sq ${active ? 'active' : ''} ${attn ? 'attn' : ''} ${s.color ? 'colored' : ''}`}
                  style={s.color ? ({ '--sq-color': s.color } as React.CSSProperties) : undefined}
                  aria-label={`${s.name}${attn ? (attn === 'waiting' ? ' (needs your input)' : ' (finished)') : ''}`}
                  aria-current={active}
                  title="Drag to reorder or onto a workspace · double-click to rename · Alt+↑/↓ to reorder"
                  onPointerDown={(e) => beginPress(e, id)}
                  onClick={() => {
                    if (!suppressClick.current) p.onSelect(id)
                  }}
                  onDoubleClick={() => startRename(id)}
                  onKeyDown={(e) => {
                    if (!e.altKey) return
                    if (e.key === 'ArrowUp') {
                      e.preventDefault()
                      p.onReorder(id, i - 1)
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      p.onReorder(id, i + 2)
                    }
                  }}
                >
                  <span className="sq-text">{abbreviate(s.name)}</span>
                  {s.kind === 'claude' && <StatusDot status={p.statuses[id] ?? 'idle'} />}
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

        {colorFor &&
          createPortal(
            <ColorPopover
              at={colorFor}
              current={p.workspace.sessions.find((x) => x.id === colorFor.id)?.color}
              onPick={(color) => {
                p.onColor(colorFor.id, color)
                setColorFor(null)
              }}
              onClose={() => setColorFor(null)}
            />,
            document.body
          )}

        {dragView &&
          createPortal(
            <div
              className={`drag-ghost ${dragView.overWorkspaceId ? 'over-tab' : ''}`}
              style={{ left: ghostX, top: ghostY }}
            >
              {dragView.initials}
            </div>,
            document.body
          )}
      </div>
      <div
        className="alert-dock"
        style={{ top: dockTop }}
        role="group"
        aria-label="Terminals that need you"
      >
        {p.pending.map((a, i) => (
          <div
            key={a.sessionId}
            className="ad-slot"
            style={{ '--i': i, zIndex: p.pending.length - i } as React.CSSProperties}
          >
            <button
              data-dock-sid={a.sessionId}
              className={`ad-item ${a.color ? 'colored' : ''} ${p.arriving.has(a.sessionId) ? 'arriving' : ''}`}
              style={a.color ? ({ '--dock-color': a.color } as React.CSSProperties) : undefined}
              data-label={`${a.workspaceName} · ${a.sessionName}`}
              aria-label={`${a.sessionName} in ${a.workspaceName} ${a.kind === 'waiting' ? 'needs your input' : 'finished'}`}
              onClick={() => p.onOpenAlert(a.sessionId)}
            >
              {a.workspaceEmoji}
              <span className="bubble">{a.kind === 'waiting' ? '❓' : '✅'}</span>
            </button>
          </div>
        ))}
      </div>
    </>
  )
}

function ColorPopover({
  at,
  current,
  onPick,
  onClose
}: {
  at: { right: number; top: number; above: boolean }
  current?: string
  onPick: (color: string | null) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div
        className="pick-backdrop sq-backdrop"
        onMouseDown={(e) => {
          e.stopPropagation()
          onClose()
        }}
      />
      <div
        className="sq-color-pop"
        role="dialog"
        aria-label="Choose a colour"
        style={{
          right: at.right,
          top: at.top,
          transform: at.above ? 'translateY(-100%)' : undefined
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          className={`swatch none ${current ? '' : 'picked'}`}
          onClick={() => onPick(null)}
          aria-label="No colour"
          title="No colour"
        />
        {TAB_COLORS.map((c) => (
          <button
            key={c.hex}
            className={`swatch ${c.hex === current ? 'picked' : ''}`}
            style={{ background: c.hex }}
            onClick={() => onPick(c.hex)}
            aria-label={c.name}
            title={c.name}
          />
        ))}
      </div>
    </>
  )
}
