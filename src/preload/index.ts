import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, Change } from '../shared/contract'
const bridge: Bridge = {
  command: command => ipcRenderer.invoke('dekki:command', command),
  subscribe: listener => {
    const handler = (_event: unknown, data: Change) => listener(data)
    ipcRenderer.on('dekki:change', handler)
    return () => ipcRenderer.removeListener('dekki:change', handler)
  }
}
contextBridge.exposeInMainWorld('dekki', bridge)
