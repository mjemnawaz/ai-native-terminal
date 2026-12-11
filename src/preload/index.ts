import { contextBridge, ipcRenderer } from 'electron'
import type { TerminalSpawnOptions } from '../shared/types'

const api = {
  spawn: (opts: TerminalSpawnOptions): Promise<void> => ipcRenderer.invoke('terminal:spawn', opts),
  write: (id: string, data: string): void => ipcRenderer.send('terminal:write', id, data),
  resize: (id: string, cols: number, rows: number): void =>
    ipcRenderer.send('terminal:resize', id, cols, rows),
  kill: (id: string): void => ipcRenderer.send('terminal:kill', id),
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
