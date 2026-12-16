import { createPortal } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AlertKind } from '@shared/alerts'
import { finalIndexToGap, previewOrder, tabDropZone, type TabDrop } from '@shared/layout'
import type { SessionStatus, Workspace } from '@shared/types'
import { EMOJI_PALETTE, TAB_COLORS, aggregateStatus } from '@shared/workspaces'
import RenameInput from './RenameInput'
import StatusDot from './StatusDot'

interface Props {
  workspaces: Workspace[]
  activeId: string
  statuses: Record<string, SessionStatus>
  attention: Record<string, AlertKind>
  /** The workspace tab currently under a dragged terminal, if any. */
  dropTargetId: string | null
  onSelect: (id: string) => void
  onRename: (id: string, name: string) => void
  onEmoji: (id: string, emoji: string) => void
  onColor: (id: string, color: string | null) => void
  onMinimize: (id: string, minimized: boolean) => void
  onClose: (id: string) => void
  /** Reorder: `gap` is an index into the current list (0..n). */
  onReorder: (id: string, gap: number) => void
  /** Drop one workspace onto another: its terminals move into the target. */
  onMerge: (sourceId: string, targetId: string) => void
}

const DRAG_START_PX = 5
const EDGE_ZONE_PX = 44
const EDGE_MAX_SPEED = 16
/** Ignore a double-click this soon after a drop: it can't be a deliberate rename. */
const DBLCLICK_GUARD_MS = 500
const SLIDE_MS = 170

interface TabDragView {
  id: string
  x: number
  y: number
  /** What dropping now would do; null when the pointer is away from the tab bar. */
  drop: TabDrop | null
}

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The strongest unseen alert among a workspace's terminals ("needs input" beats "done"). */
function workspaceAttention(w: Workspace, attention: Record<string, AlertKind>): AlertKind | null {
  const kinds = w.sessions.map((s) => attention[s.id])
  return kinds.includes('waiting') ? 'waiting' : kinds.includes('done') ? 'done' : null
}

export default function WorkspaceTabs(p: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  /** Where the open picker sits, in window coordinates (it escapes the scrolling strip). */
  const [pickerAt, setPickerAt] = useState<{ left: number; top: number }>({ left: 0, top: 0 })
  const strip = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ left: false, right: false })
  const [drag, setDrag] = useState<TabDragView | null>(null)
  const press = useRef<{ id: string; startX: number; startY: number; active: boolean } | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const target = useRef<TabDrop | null>(null)
  const raf = useRef(0)
  const suppressClick = useRef(false)
  const lastDropAt = useRef(0)
  const listeners = useRef<{
    move: (e: PointerEvent) => void
    up: () => void
    key: (e: KeyboardEvent) => void
  } | null>(null)
  const latest = useRef(p)
  latest.current = p

  // Show a soft fade on whichever edge has more tabs hidden past it.
  const measure = useCallback(() => {
    const el = strip.current
    if (!el) return
    const left = el.scrollLeft > 1
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setFade((f) => (f.left === left && f.right === right ? f : { left, right }))
  }, [])

  useEffect(() => {
    const el = strip.current
    if (!el) return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure])

  // Keep the open workspace's tab in view when it changes, is created, or is renamed.
  useLayoutEffect(() => {
    const el = strip.current
    const tab = el?.querySelector<HTMLElement>('.wtab.active')
    if (el && tab) {
      const margin = 24
      if (tab.offsetLeft - margin < el.scrollLeft) el.scrollLeft = tab.offsetLeft - margin
      else if (tab.offsetLeft + tab.offsetWidth + margin > el.scrollLeft + el.clientWidth)
        el.scrollLeft = tab.offsetLeft + tab.offsetWidth + margin - el.clientWidth
    }
    measure()
  }, [p.activeId, p.workspaces, measure])

  // ---------- sliding tabs aside (FLIP) ----------
  const tabLefts = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const reduce = prefersReducedMotion()
    const next = new Map<string, number>()
    el.querySelectorAll<HTMLElement>('.wtab[data-workspace-id]').forEach((tab) => {
      const id = tab.dataset.workspaceId as string
      const now = tab.offsetLeft
      next.set(id, now)
      const settled = tabLefts.current.get(id)
      // Start from where the tab is currently DRAWN so an interrupted slide continues smoothly.
      const drawn =
        settled === undefined
          ? undefined
          : settled + new DOMMatrix(getComputedStyle(tab).transform).m41
      if (drawn !== undefined && settled !== now && !reduce) {
        tab.style.transition = 'none'
        tab.style.transform = `translateX(${drawn - now}px)`
        void tab.offsetHeight
        tab.style.transition = `transform ${SLIDE_MS}ms ease`
        tab.style.transform = ''
      }
    })
    tabLefts.current = next
  })

  // ---------- dragging a workspace tab ----------
  /** Work out what the pointer is over: a tab's middle (merge) or a slot (reorder). */
  const evaluate = useCallback((x: number, y: number) => {
    const pr = press.current
    const el = strip.current
    if (!pr?.active || !el) return
    const r = el.getBoundingClientRect()
    let drop: TabDrop | null = null
    if (y >= r.top - 12 && y <= r.bottom + 14) {
      // Layout positions (not animated ones) so the sliding can't make the slot flicker.
      const others: { id: string; left: number; right: number }[] = []
      el.querySelectorAll<HTMLElement>('.wtab[data-workspace-id]').forEach((tab) => {
        const id = tab.dataset.workspaceId as string
        if (id === pr.id) return
        const left = r.left - el.scrollLeft + tab.offsetLeft
        others.push({ id, left, right: left + tab.offsetWidth })
      })
      drop = tabDropZone(others, x)
    }
    target.current = drop
    setDrag((v) => (v ? { ...v, x, y, drop } : v))
  }, [])

  /** Holding a dragged tab near either end of the strip scrolls it. */
  const autoScroll = useCallback(() => {
    raf.current = 0
    if (!press.current?.active) return
    const el = strip.current
    if (el) {
      const r = el.getBoundingClientRect()
      const { x, y } = pointer.current
      if (y >= r.top - 12 && y <= r.bottom + 14) {
        const intoLeft = EDGE_ZONE_PX - (x - r.left)
        const intoRight = EDGE_ZONE_PX - (r.right - x)
        let dx = 0
        if (intoLeft > 0)
          dx = -Math.min(EDGE_MAX_SPEED, 2 + (intoLeft / EDGE_ZONE_PX) * EDGE_MAX_SPEED)
        else if (intoRight > 0)
          dx = Math.min(EDGE_MAX_SPEED, 2 + (intoRight / EDGE_ZONE_PX) * EDGE_MAX_SPEED)
        if (dx !== 0) {
          el.scrollLeft += dx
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
    if (!pr?.active) return // a plain click; onClick handles it

    suppressClick.current = true // the click that follows a drag must not select
    setTimeout(() => (suppressClick.current = false), 0)
    lastDropAt.current = Date.now()
    setDrag(null)
    if (!apply) return

    const drop = target.current
    if (drop?.kind === 'merge') {
      latest.current.onMerge(pr.id, drop.id)
    } else if (drop?.kind === 'gap') {
      const from = latest.current.workspaces.findIndex((w) => w.id === pr.id)
      if (from !== -1 && drop.finalIndex !== from) {
        latest.current.onReorder(pr.id, finalIndexToGap(from, drop.finalIndex))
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
          if (Math.hypot(e.clientX - pr.startX, e.clientY - pr.startY) < DRAG_START_PX) return
          pr.active = true
          const from = latest.current.workspaces.findIndex((w) => w.id === pr.id)
          target.current = { kind: 'gap', finalIndex: from }
          setDrag({ id: pr.id, x: e.clientX, y: e.clientY, drop: target.current })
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

  // Never leave window listeners behind if the tabs unmount mid-drag.
  useEffect(() => () => finish(false), [finish])

  const beginPress = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || editingId) return
    if ((e.target as HTMLElement).closest('button, input')) return // emoji, close, rename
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

  // While dragging, preview the order a drop would produce; the dragged tab's own spot becomes an
  // empty dashed slot. Over another tab's middle (merge) nothing reshuffles.
  const baseIds = p.workspaces.map((w) => w.id)
  const shownIds = drag
    ? previewOrder(
        baseIds,
        drag.id,
        drag.drop?.kind === 'gap' ? drag.drop.finalIndex : baseIds.indexOf(drag.id)
      )
    : baseIds
  const byId = new Map(p.workspaces.map((w) => [w.id, w]))
  const dragged = drag ? byId.get(drag.id) : undefined

  return (
    <div
      ref={strip}
      className={`tabstrip ${fade.left ? 'fade-left' : ''} ${fade.right ? 'fade-right' : ''}`}
      onScroll={measure}
      onWheel={(e) => {
        // A mouse wheel scrolls the strip sideways, like VS Code's tabs.
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && strip.current)
          strip.current.scrollLeft += e.deltaY
      }}
    >
      {shownIds.map((wid) => {
        const w = byId.get(wid)
        if (!w) return null
        const claude = w.sessions.filter((s) => s.kind === 'claude')
        const attn = workspaceAttention(w, p.attention)
        return (
          <div
            key={w.id}
            data-workspace-id={w.id}
            className={`tab wtab ${w.id === p.activeId ? 'active' : ''} ${attn ? 'attn' : ''} ${w.color ? 'colored' : ''} ${w.minimized ? 'mini' : ''} ${p.dropTargetId === w.id || (drag?.drop?.kind === 'merge' && drag.drop.id === w.id) ? 'drop-target' : ''} ${drag?.id === w.id ? 'slot' : ''}`}
            style={w.color ? ({ '--tab-color': w.color } as React.CSSProperties) : undefined}
            onPointerDown={(e) => beginPress(e, w.id)}
            onClick={() => {
              if (!suppressClick.current) p.onSelect(w.id)
            }}
            onDoubleClick={() => !w.minimized && startRename(w.id)}
            title={
              w.minimized
                ? `${w.name} (minimized) · click to open`
                : 'Drag to reorder, or onto another workspace to merge · double-click to rename'
            }
          >
            <button
              className="emoji"
              title="Change emoji or colour"
              aria-label={`Change emoji or colour for ${w.name}`}
              onClick={(e) => {
                // Minimized: the emoji is just part of the tab, so a click switches as usual.
                if (w.minimized) return
                e.stopPropagation()
                const r = e.currentTarget.getBoundingClientRect()
                setPickerAt({
                  left: Math.max(8, Math.min(r.left, window.innerWidth - 226)),
                  top: r.bottom + 10
                })
                setPickerFor(pickerFor === w.id ? null : w.id)
              }}
            >
              {w.emoji}
              {attn && <span className="bubble">{attn === 'waiting' ? '❓' : '✅'}</span>}
            </button>
            {claude.length > 0 && (
              <StatusDot status={aggregateStatus(claude.map((s) => p.statuses[s.id] ?? 'idle'))} />
            )}
            {editingId === w.id ? (
              <RenameInput
                initial={w.name}
                onDone={(v) => {
                  setEditingId(null)
                  p.onRename(w.id, v)
                }}
              />
            ) : (
              <span className="wname" title={w.name}>
                {w.name}
              </span>
            )}
            <span className="count" title={`${w.sessions.length} terminal(s)`}>
              {w.sessions.length}
            </span>
            <button
              className="mini-toggle"
              title={w.minimized ? 'Expand' : 'Minimize to just the emoji'}
              aria-label={`${w.minimized ? 'Expand' : 'Minimize'} ${w.name}`}
              onClick={(e) => {
                e.stopPropagation()
                p.onMinimize(w.id, !w.minimized)
              }}
            >
              {w.minimized ? '+' : '−'}
            </button>
            <button
              className="close"
              aria-label={`Close ${w.name}`}
              onClick={(e) => {
                e.stopPropagation()
                p.onClose(w.id)
              }}
            >
              ×
            </button>
            {pickerFor === w.id &&
              createPortal(
                <EmojiPicker
                  at={pickerAt}
                  current={w.emoji}
                  color={w.color}
                  onColor={(color) => {
                    setPickerFor(null)
                    p.onColor(w.id, color)
                  }}
                  onPick={(emoji) => {
                    setPickerFor(null)
                    p.onEmoji(w.id, emoji)
                  }}
                  onClose={() => setPickerFor(null)}
                />,
                document.body
              )}
          </div>
        )
      })}
      {drag &&
        dragged &&
        createPortal(
          <div
            className={`tab-ghost ${drag.drop?.kind === 'merge' ? 'merging' : ''} ${dragged.color ? 'colored' : ''}`}
            style={
              {
                left: Math.min(Math.max(drag.x, 70), window.innerWidth - 70),
                top: Math.min(Math.max(drag.y, 18), window.innerHeight - 18),
                ...(dragged.color ? { '--tab-color': dragged.color } : {})
              } as React.CSSProperties
            }
          >
            <span className="emoji-g">{dragged.emoji}</span>
            <span className="wname">{dragged.name}</span>
            <span className="count">{dragged.sessions.length}</span>
          </div>,
          document.body
        )}
    </div>
  )
}

function EmojiPicker({
  at,
  current,
  color,
  onColor,
  onPick,
  onClose
}: {
  at: { left: number; top: number }
  current: string
  color?: string
  onColor: (color: string | null) => void
  onPick: (emoji: string) => void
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
        className="pick-backdrop"
        onMouseDown={(e) => {
          e.stopPropagation()
          onClose()
        }}
      />
      <div
        className="emoji-pop"
        role="dialog"
        style={{ left: at.left, top: at.top }}
        aria-label="Choose an emoji"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="emoji-grid">
          {EMOJI_PALETTE.map((e) => (
            <button
              key={e}
              className={e === current ? 'picked' : ''}
              onClick={() => onPick(e)}
              aria-label={`Use ${e}`}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="color-row" role="group" aria-label="Tab colour">
          <button
            className={`swatch none ${color ? '' : 'picked'}`}
            onClick={() => onColor(null)}
            aria-label="No colour"
            title="No colour"
          />
          {TAB_COLORS.map((c) => (
            <button
              key={c.hex}
              className={`swatch ${c.hex === color ? 'picked' : ''}`}
              style={{ background: c.hex }}
              onClick={() => onColor(c.hex)}
              aria-label={c.name}
              title={c.name}
            />
          ))}
        </div>
        <input
          className="emoji-custom"
          placeholder="Or type/paste any emoji…"
          aria-label="Custom emoji"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.currentTarget.value.trim()) onPick(e.currentTarget.value)
          }}
        />
      </div>
    </>
  )
}
