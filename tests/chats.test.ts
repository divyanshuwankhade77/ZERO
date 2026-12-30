import { mkdtempSync, readFileSync, rmSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Conversation } from '../src/shared/types'

const env = vi.hoisted(() => ({ dir: '', savePath: '' as string | null }))
vi.mock('electron', () => ({
  app: { getPath: () => env.dir },
  dialog: {
    showSaveDialog: async () => (env.savePath ? { canceled: false, filePath: env.savePath } : { canceled: true })
  },
  safeStorage: { isEncryptionAvailable: () => false, getSelectedStorageBackend: () => 'unknown' }
}))

const chat = (id: string, q: string, a: string, at: number): Conversation => ({
  id,
  title: q,
  os: 'windows',
  createdAt: at,
  updatedAt: at,
  messages: [
    { id: id + 'u', role: 'user', content: q, createdAt: at },
    { id: id + 'a', role: 'assistant', content: a, createdAt: at }
  ]
})

beforeEach(() => {
  env.dir = mkdtempSync(join(tmpdir(), 'zero-chats-'))
  env.savePath = null
  vi.resetModules()
})
afterEach(() => rmSync(env.dir, { recursive: true, force: true }))

describe('Export chats', () => {
  it('writes every chat, newest first, as readable Markdown', async () => {
    const store = await import('../src/main/conversations')
    const { exportChats } = await import('../src/main/chatExport')
    store.saveConversation(chat('a', 'What is a firewall?', 'A firewall blocks traffic.', 1000))
    store.saveConversation(chat('b', 'How do I see my IP?', 'Run `ipconfig`.', 2000))
    env.savePath = join(env.dir, 'out.md')

    const result = await exportChats(null)
    expect(result).toEqual({ saved: true, count: 2, path: env.savePath })
    const text = readFileSync(env.savePath, 'utf8')
    expect(text).toContain('# Zero chats')
    expect(text).toContain('2 chats')
    expect(text.indexOf('How do I see my IP?')).toBeLessThan(text.indexOf('What is a firewall?'))
    expect(text).toContain('**You:**\n\nWhat is a firewall?')
    expect(text).toContain('**Zero:**\n\nRun `ipconfig`.')
  })

  it('writes nothing when the user closes the save window', async () => {
    const { exportChats } = await import('../src/main/chatExport')
    const result = await exportChats(null)
    expect(result.saved).toBe(false)
    expect(existsSync(join(env.dir, 'out.md'))).toBe(false)
  })
})

describe('Delete all chats', () => {
  it('removes every saved chat, also after a restart', async () => {
    let store = await import('../src/main/conversations')
    store.saveConversation(chat('a', 'q1', 'a1', 1000))
    store.saveConversation(chat('b', 'q2', 'a2', 2000))
    store.clearConversations()
    expect(store.listConversations()).toEqual([])
    vi.resetModules()
    store = await import('../src/main/conversations')
    expect(store.listConversations()).toEqual([])
  })
})

describe('Mini chat shortcut setting', () => {
  it('is on by default and can be turned off and saved', async () => {
    let s = await import('../src/main/settings')
    expect(s.getPublicSettings().miniShortcut).toBe(true)
    expect(s.updateSettings({ miniShortcut: false }).miniShortcut).toBe(false)
    vi.resetModules()
    s = await import('../src/main/settings')
    expect(s.getPublicSettings().miniShortcut).toBe(false)
  })
})

describe('Start as the mini chat', () => {
  it('is on by default, and the first start is noticed only once', async () => {
    let s = await import('../src/main/settings')
    expect(s.getPublicSettings().miniOnStart).toBe(true)
    expect(s.takeFirstRun()).toBe(true)
    expect(s.takeFirstRun()).toBe(false)
    vi.resetModules()
    s = await import('../src/main/settings')
    expect(s.takeFirstRun()).toBe(false)
    expect(s.updateSettings({ miniOnStart: false }).miniOnStart).toBe(false)
  })
})
