import { useEffect, useRef } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { SavedSession } from '@shared/types'

export default function Terminal({ session, active }: { session: SavedSession; active: boolean }) {
  const { id } = session
  const host = useRef<HTMLDivElement>(null)
  const fitRef = useRef<FitAddon | null>(null)

  useEffect(() => {
    const term = new XTerm({
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      fontSize: 13,
      cursorBlink: true,
      theme: { background: '#14151a' }
    })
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
    const offExit = window.api.onExit((tid) => tid === id && term.write('\r\n[process exited]\r\n'))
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

  useEffect(() => {
    if (active) fitRef.current?.fit()
  }, [active])

  return <div ref={host} className="terminal" style={{ display: active ? 'block' : 'none' }} />
}
