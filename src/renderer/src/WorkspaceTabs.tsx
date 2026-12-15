import { createPortal } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AlertKind } from '@shared/alerts'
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
  onClose: (id: string) => void
}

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
      {p.workspaces.map((w) => {
        const claude = w.sessions.filter((s) => s.kind === 'claude')
        const attn = workspaceAttention(w, p.attention)
        return (
          <div
            key={w.id}
            data-workspace-id={w.id}
            className={`tab wtab ${w.id === p.activeId ? 'active' : ''} ${attn ? 'attn' : ''} ${w.color ? 'colored' : ''} ${p.dropTargetId === w.id ? 'drop-target' : ''}`}
            style={w.color ? ({ '--tab-color': w.color } as React.CSSProperties) : undefined}
            onClick={() => p.onSelect(w.id)}
            onDoubleClick={() => setEditingId(w.id)}
            title="Double-click to rename"
          >
            <button
              className="emoji"
              title="Change emoji or colour"
              aria-label={`Change emoji or colour for ${w.name}`}
              onClick={(e) => {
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
