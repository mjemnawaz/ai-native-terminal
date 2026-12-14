import { contextBridge, ipcRenderer } from 'electron'
import type { SavedSession, SessionStatus, TerminalSpawnOptions } from '../shared/types'

const api = {
  spawn: (opts: TerminalSpawnOptions): Promise<void> => ipcRenderer.invoke('terminal:spawn', opts),
  listSessions: (): Promise<SavedSession[]> => ipcRenderer.invoke('sessions:list'),
  saveSession: (s: SavedSession): Promise<void> => ipcRenderer.invoke('sessions:save', s),
  removeSession: (id: string): Promise<void> => ipcRenderer.invoke('sessions:remove', id),
  pickDirectory: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickDirectory'),
  write: (id: string, data: string): void => ipcRenderer.send('terminal:write', id, data),
  resize: (id: string, cols: number, rows: number): void =>
    ipcRenderer.send('terminal:resize', id, cols, rows),
  kill: (id: string): void => ipcRenderer.send('terminal:kill', id),
  onStatus: (cb: (id: string, status: SessionStatus) => void): (() => void) => {
    const fn = (_: unknown, id: string, status: SessionStatus): void => cb(id, status)
    ipcRenderer.on('session:status', fn)
    return () => ipcRenderer.removeListener('session:status', fn)
  },
  notify: (tabId: string, title: string, body: string, bounce: boolean): void =>
    ipcRenderer.send('notify:show', tabId, title, body, bounce),
  onActivateTab: (cb: (id: string) => void): (() => void) => {
    const fn = (_: unknown, id: string): void => cb(id)
    ipcRenderer.on('tab:activate', fn)
    return () => ipcRenderer.removeListener('tab:activate', fn)
  },
  onData: (cb: (id: string, data: string) => void): (() => void) => {
    const fn = (_: unknown, id: string, data: string): void => cb(id, data)
    ipcRenderer.on('terminal:data', fn)
    return () => ipcRenderer.removeListener('terminal:data', fn)
  },
  onExit: (cb: (id: string, code: number) => void): (() => void) => {
    const fn = (_: unknown, id: string, code: number): void => cb(id, code)
    ipcRenderer.on('terminal:exit', fn)
    return () => ipcRenderer.removeListener('terminal:exit', fn)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
