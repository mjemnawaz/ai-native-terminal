import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import os from 'node:os'
import * as pty from 'node-pty'
import type { SavedSession, TerminalSpawnOptions } from '../shared/types'
import { buildClaudeCommand } from './sessions/command'
import { SessionStore } from './sessions/store'
import { resolveCwd } from './sessions/cwd'
import { hasTranscript } from './sessions/transcript'

const terminals = new Map<string, pty.IPty>()
let store: SessionStore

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
      sandbox: false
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
    const shellPath = process.env.SHELL || (process.platform === 'win32' ? 'powershell.exe' : '/bin/zsh')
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

    term.onData((data) => send('terminal:data', opts.id, data))
    term.onExit(({ exitCode }) => {
      // Only clear the entry if it still belongs to this PTY (a re-spawn may have replaced it).
      if (terminals.get(opts.id) === term) terminals.delete(opts.id)
      send('terminal:exit', opts.id, exitCode)
    })

    // Kill the shell when its window goes away so it doesn't outlive the UI.
    sender.once('destroyed', () => {
      if (terminals.get(opts.id) === term) terminals.delete(opts.id)
      term.kill()
    })

    // Launch (or resume) Claude inside the shell, so exiting Claude leaves a usable shell.
    // Done last so the cleanup hooks above are in place even if building the command throws.
    if (opts.claude) {
      try {
        const resume = hasTranscript(join(os.homedir(), '.claude'), opts.claude.sessionId)
        term.write(buildClaudeCommand({ ...opts.claude, resume }) + '\r')
      } catch (err) {
        send('terminal:data', opts.id, `\r\n[could not start Claude: ${(err as Error).message}]\r\n`)
      }
    }
  })

  ipcMain.handle('sessions:list', () => store.list())
  ipcMain.handle('sessions:save', (_e, session: SavedSession) => store.save(session))
  ipcMain.handle('sessions:remove', (_e, id: string) => store.remove(id))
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
  ipcMain.on('terminal:kill', (_e, id: string) => terminals.get(id)?.kill())
}

app.whenReady().then(() => {
  store = new SessionStore(join(app.getPath('userData'), 'sessions.json'))
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => terminals.forEach((t) => t.kill()))
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
