import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Notification,
  shell,
  type WebContents
} from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import os from 'node:os'
import * as pty from 'node-pty'
import type { SessionStatus, TerminalSpawnOptions } from '../shared/types'
import { HookServer } from './hooks/server'
import { buildHookSettings } from './hooks/settings'
import { nextStatus } from './hooks/status'
import { buildClaudeCommand } from './sessions/command'
import { WorkspaceStore } from './sessions/store'
import { resolveCwd } from './sessions/cwd'
import { hasTranscript } from './sessions/transcript'

const terminals = new Map<string, pty.IPty>()
/** The shells each window owns, so one `destroyed` listener per window can clean them all up. */
const ownedByWindow = new WeakMap<WebContents, Map<string, pty.IPty>>()
/** PTYs the app killed on purpose (tab closed, re-mounted, window gone): their exit isn't news to the UI. */
const killedByApp = new WeakSet<pty.IPty>()

function killTerminal(term: pty.IPty): void {
  killedByApp.add(term)
  term.kill()
}
let store: WorkspaceStore
let hooks: HookServer | null = null
const statuses = new Map<string, SessionStatus>()

function hooksDir(): string {
  return join(app.getPath('userData'), 'hooks')
}

function publishStatus(tabId: string, status: SessionStatus): void {
  statuses.set(tabId, status)
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('session:status', tabId, status)
  }
}

/** Forget a tab's hook secret and settings file (its shell is gone). */
function releaseHooks(tabId: string): void {
  hooks?.unregister(tabId)
  statuses.delete(tabId)
  rmSync(join(hooksDir(), `${tabId}.json`), { force: true })
}

/**
 * Write this tab's private hook settings and return the path for `claude --settings`.
 * Returns undefined (Claude still launches, just without status) if hooks are unavailable.
 */
function prepareHooks(tabId: string): string | undefined {
  if (!hooks) return undefined
  try {
    const token = hooks.register(tabId)
    mkdirSync(hooksDir(), { recursive: true, mode: 0o700 })
    const file = join(hooksDir(), `${tabId}.json`)
    writeFileSync(file, JSON.stringify(buildHookSettings(hooks.urlFor(tabId), token)), {
      mode: 0o600
    })
    publishStatus(tabId, 'idle')
    return file
  } catch (err) {
    console.error('could not prepare hooks', err)
    return undefined
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    backgroundColor: '#14151a',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      autoplayPolicy: 'no-user-gesture-required' // alert chimes play while you're in another app
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle('terminal:spawn', (event, opts: TerminalSpawnOptions) => {
    const shellPath =
      process.env.SHELL || (process.platform === 'win32' ? 'powershell.exe' : '/bin/zsh')
    const term = pty.spawn(shellPath, [], {
      name: 'xterm-256color',
      cols: opts.cols,
      rows: opts.rows,
      cwd: resolveCwd(opts.cwd, os.homedir()),
      env: process.env as Record<string, string>
    })
    const sender = event.sender
    terminals.set(opts.id, term)

    // Never send to a destroyed window (closed or reloaded while the shell is still writing).
    const send = (channel: string, ...args: unknown[]): void => {
      if (!sender.isDestroyed()) sender.send(channel, ...args)
    }

    // Events are keyed by tab id, so ignore any PTY that has since been replaced for this tab
    // (React StrictMode mounts twice in dev); otherwise a dead shell's output/exit leaks into the live one.
    term.onData((data) => {
      if (terminals.get(opts.id) === term) send('terminal:data', opts.id, data)
    })
    term.onExit(({ exitCode }) => {
      const isCurrent = terminals.get(opts.id) === term
      if (isCurrent) {
        terminals.delete(opts.id)
        releaseHooks(opts.id)
      }
      if (isCurrent && !killedByApp.has(term)) send('terminal:exit', opts.id, exitCode)
    })

    // Kill the window's shells when it goes away so they don't outlive the UI. One listener per
    // window (not per shell), or 11+ terminals trip Node's MaxListeners leak warning.
    let owned = ownedByWindow.get(sender)
    if (!owned) {
      const mine = new Map<string, pty.IPty>()
      owned = mine
      ownedByWindow.set(sender, mine)
      sender.once('destroyed', () => {
        for (const [id, t] of mine) {
          if (terminals.get(id) === t) {
            terminals.delete(id)
            releaseHooks(id)
          }
          killTerminal(t)
        }
        mine.clear()
      })
    }
    owned.set(opts.id, term)
    term.onExit(() => {
      if (owned.get(opts.id) === term) owned.delete(opts.id)
    })

    // Launch (or resume) Claude inside the shell, so exiting Claude leaves a usable shell.
    // Done last so the cleanup hooks above are in place even if building the command throws.
    if (opts.claude) {
      try {
        const resume = hasTranscript(join(os.homedir(), '.claude'), opts.claude.sessionId)
        const settingsPath = prepareHooks(opts.id)
        term.write(buildClaudeCommand({ ...opts.claude, resume, settingsPath }) + '\r')
      } catch (err) {
        send(
          'terminal:data',
          opts.id,
          `\r\n[could not start Claude: ${(err as Error).message}]\r\n`
        )
      }
    }
  })

  // Keep references so notifications aren't garbage-collected before the user clicks them.
  const live = new Set<Notification>()
  ipcMain.on('notify:show', (e, tabId: unknown, title: unknown, body: unknown, bounce: unknown) => {
    if (typeof tabId !== 'string' || typeof title !== 'string' || typeof body !== 'string') return
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || win.isDestroyed()) return
    if (Notification.isSupported()) {
      // silent: the renderer plays its own chime.
      const n = new Notification({
        title: title.slice(0, 120),
        body: body.slice(0, 240),
        silent: true
      })
      live.add(n)
      n.on('click', () => {
        if (win.isDestroyed()) return
        if (win.isMinimized()) win.restore()
        win.show()
        win.focus()
        win.webContents.send('tab:activate', tabId)
      })
      n.on('close', () => live.delete(n))
      n.show()
    }
    if (bounce === true && process.platform === 'darwin' && !win.isFocused())
      app.dock?.bounce('informational')
  })

  ipcMain.handle('workspaces:load', () => store.load())
  ipcMain.handle('workspaces:save', (_e, state: unknown) => {
    store.save(state) // validated inside; garbage is refused rather than written
  })
  ipcMain.handle('dialog:pickDirectory', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const opts = { properties: ['openDirectory' as const, 'createDirectory' as const] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled ? null : res.filePaths[0]
  })

  ipcMain.on('terminal:write', (_e, id: string, data: string) => terminals.get(id)?.write(data))
  ipcMain.on('terminal:resize', (_e, id: string, cols: number, rows: number) =>
    terminals.get(id)?.resize(cols, rows)
  )
  ipcMain.on('terminal:kill', (_e, id: string) => {
    const term = terminals.get(id)
    if (term) killTerminal(term)
  })
}

app.whenReady().then(async () => {
  rmSync(hooksDir(), { recursive: true, force: true }) // leftovers from a crash or force-quit
  hooks = new HookServer((tabId, event) => {
    const prev = statuses.get(tabId) ?? 'idle'
    const next = nextStatus(prev, event)
    if (next !== prev) publishStatus(tabId, next)
  })
  try {
    await hooks.start()
  } catch (err) {
    console.error('hook server failed to start; status detection disabled', err)
    hooks = null
  }
  store = new WorkspaceStore(
    join(app.getPath('userData'), 'workspaces.json'),
    join(app.getPath('userData'), 'sessions.json'), // older flat-tab format, adopted on first run
    randomUUID
  )
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  terminals.forEach(killTerminal)
  hooks?.stop()
  rmSync(hooksDir(), { recursive: true, force: true }) // settings files hold per-run secrets
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
