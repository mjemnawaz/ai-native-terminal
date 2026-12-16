import { useEffect, useRef } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { SavedSession } from '@shared/types'
import { shouldCloseOnExit } from '@shared/exit'

interface Props {
  session: SavedSession
  active: boolean
  /** Bump this number to move keyboard focus into the terminal (when it is the active tab). */
  focusSignal: number
  /** Called when the shell process exits on its own (not when the app kills it). */
  onExit: (exitCode: number) => void
  /** Terminal (or workspace) colour; lightly tints the terminal's default text. */
  tint?: string
}

const BASE_FG = '#d4d4d8'
const TINT_STRENGTH = 0.35

function tintTheme(color?: string) {
  const fg = tintedForeground(color)
  return { foreground: fg, cursor: color ? fg : undefined }
}

/** Blend `color` into the default text colour so the tint stays readable. */
function tintedForeground(color?: string): string {
  const m = color && /^#([0-9a-f]{6})$/i.exec(color)
  if (!m) return BASE_FG
  const mix = (a: number, b: number) => Math.round(a + (b - a) * TINT_STRENGTH)
  const n = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  const base = BASE_FG.slice(1)
  const c = m[1]
  return '#' + [0, 2, 4].map((i) => mix(n(base, i), n(c, i)).toString(16).padStart(2, '0')).join('')
}

export default function Terminal({ session, active, focusSignal, onExit, tint }: Props) {
  const { id } = session
  const host = useRef<HTMLDivElement>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const termRef = useRef<XTerm | null>(null)
  // Always call the latest callback without re-running the spawn effect.
  const onExitRef = useRef(onExit)
  onExitRef.current = onExit
  const tintRef = useRef(tint)
  tintRef.current = tint

  useEffect(() => {
    const term = new XTerm({
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      fontSize: 13,
      cursorBlink: true,
      theme: { background: '#14151a', ...tintTheme(tintRef.current) }
    })
    termRef.current = term
    const fit = new FitAddon()
    fitRef.current = fit
    term.loadAddon(fit)
    term.open(host.current!)
    fit.fit()

    window.api.spawn({
      id,
      cwd: session.cwd,
      cols: term.cols,
      rows: term.rows,
      claude:
        session.kind === 'claude' && session.claudeSessionId
          ? { sessionId: session.claudeSessionId, name: session.name }
          : undefined
    })
    const offData = window.api.onData((tid, data) => tid === id && term.write(data))
    const offExit = window.api.onExit((tid, code) => {
      if (tid !== id) return
      if (shouldCloseOnExit(code)) onExitRef.current(code)
      else term.write(`\r\n[process exited with code ${code}]\r\n`)
    })
    const input = term.onData((d) => window.api.write(id, d))
    const resize = term.onResize(({ cols, rows }) => window.api.resize(id, cols, rows))

    const observer = new ResizeObserver(() => fit.fit())
    observer.observe(host.current!)

    return () => {
      observer.disconnect()
      input.dispose()
      resize.dispose()
      offData()
      offExit()
      window.api.kill(id)
      term.dispose()
    }
  }, [id])

  // Re-tint live when the colour changes (no terminal recreation, scrollback kept).
  useEffect(() => {
    const term = termRef.current
    if (term) term.options.theme = { background: '#14151a', ...tintTheme(tint) }
  }, [tint])

  // Size and focus the terminal whenever it becomes active, or the app asks for focus.
  useEffect(() => {
    if (!active) return
    fitRef.current?.fit()
    termRef.current?.focus()
  }, [active, focusSignal])

  return <div ref={host} className="terminal" style={{ display: active ? 'block' : 'none' }} />
}
