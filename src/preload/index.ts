import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ChatEvent, TargetOS, ZeroApi } from '@shared/types'

// The only bridge between the UI and the system. It exposes narrow, typed calls:
// no file system, no shell, no command execution, and never the API key.
const OS_ARG = '--zero-os='
const hostOs = (process.argv.find((a) => a.startsWith(OS_ARG))?.slice(OS_ARG.length) ?? 'unknown') as TargetOS

const api: ZeroApi = {
  hostOs,
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  saveConversation: (conversation) => ipcRenderer.invoke('conversations:save', conversation),
  deleteConversation: (id) => ipcRenderer.invoke('conversations:delete', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (update) => ipcRenderer.invoke('settings:update', update),
  listOllamaModels: (url) => ipcRenderer.invoke('ollama:models', url),
  listServiceModels: (id, typed) => ipcRenderer.invoke('service:models', id, typed),
  testConnection: () => ipcRenderer.invoke('ai:test'),
  fetchRepo: (input) => ipcRenderer.invoke('github:fetch', input),
  listRepos: () => ipcRenderer.invoke('repos:list'),
  refreshRepos: () => ipcRenderer.invoke('repos:refresh'),
  addRepo: (input) => ipcRenderer.invoke('repos:add', input),
  saveRepo: (repo) => ipcRenderer.invoke('repos:save', repo),
  removeRepo: (fullName) => ipcRenderer.invoke('repos:remove', fullName),
  checkInstall: (code, fullName) => ipcRenderer.invoke('install:check', code, fullName),
  warmup: (request) => ipcRenderer.invoke('ai:warmup', request),
  startChat: (request) => ipcRenderer.invoke('chat:start', request),
  stopChat: (requestId) => ipcRenderer.invoke('chat:stop', requestId),
  onChatEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, payload: ChatEvent): void => listener(payload)
    ipcRenderer.on('chat:event', handler)
    return () => {
      ipcRenderer.removeListener('chat:event', handler)
    }
  },
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  onConversationsChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('conversations:changed', handler)
    return () => {
      ipcRenderer.removeListener('conversations:changed', handler)
    }
  },
  getCurrentChat: () => ipcRenderer.invoke('chat:getCurrent'),
  setCurrentChat: (id) => ipcRenderer.invoke('chat:setCurrent', id),
  onCurrentChat: (listener) => {
    const handler = (_event: IpcRendererEvent, id: string | null): void => listener(id)
    ipcRenderer.on('chat:current', handler)
    return () => {
      ipcRenderer.removeListener('chat:current', handler)
    }
  },
  getBusyChats: () => ipcRenderer.invoke('chat:getBusy'),
  onBusyChats: (listener) => {
    const handler = (_event: IpcRendererEvent, ids: string[]): void => listener(ids)
    ipcRenderer.on('chat:busy', handler)
    return () => {
      ipcRenderer.removeListener('chat:busy', handler)
    }
  },
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  exportChats: () => ipcRenderer.invoke('conversations:export'),
  clearChats: () => ipcRenderer.invoke('conversations:clear'),
  emailSupport: () => ipcRenderer.invoke('support:email'),
  mini: {
    open: () => ipcRenderer.invoke('mini:open'),
    close: () => ipcRenderer.invoke('mini:close'),
    setMode: (mode) => ipcRenderer.invoke('mini:mode', mode),
    dragStart: () => ipcRenderer.invoke('mini:dragStart'),
    dragMove: (dx, dy) => ipcRenderer.send('mini:dragMove', dx, dy),
    dragEnd: () => ipcRenderer.invoke('mini:dragEnd'),
    openMain: (conversationId) => ipcRenderer.invoke('mini:openMain', conversationId),
    onCursor: (listener) => {
      const handler = (_event: IpcRendererEvent, point: { x: number; y: number }): void => listener(point)
      ipcRenderer.on('mini:cursor', handler)
      return () => {
        ipcRenderer.removeListener('mini:cursor', handler)
      }
    },
    onToggle: (listener) => {
      const handler = (_event: IpcRendererEvent, action: 'expand' | 'collapse'): void =>
        listener(action === 'collapse' ? 'collapse' : 'expand')
      ipcRenderer.on('mini:toggle', handler)
      return () => {
        ipcRenderer.removeListener('mini:toggle', handler)
      }
    },
    takeExpand: () => ipcRenderer.invoke('mini:takeExpand')
  }
}

contextBridge.exposeInMainWorld('zero', api)
