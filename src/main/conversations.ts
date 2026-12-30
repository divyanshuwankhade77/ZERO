import { app } from 'electron'
import { join } from 'path'
import type { Conversation } from '@shared/types'
import { readJson, writeJsonAtomic } from './jsonFile'

// Conversation history lives only on this computer, in the app's user-data folder
// (on Windows: %APPDATA%\zero\conversations.json).
const file = (): string => join(app.getPath('userData'), 'conversations.json')

let cache: Conversation[] | null = null

function load(): Conversation[] {
  if (!cache) {
    const data = readJson<unknown>(file(), [])
    cache = Array.isArray(data) ? (data.filter(isConversation) as Conversation[]) : []
  }
  return cache
}

function isConversation(value: unknown): boolean {
  const c = value as Conversation
  return !!c && typeof c.id === 'string' && Array.isArray(c.messages) && c.messages.every((m) => m && typeof m.content === 'string')
}

export function listConversations(): Conversation[] {
  return [...load()].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** One chat larger than this is refused, so a runaway save can't fill the disk. */
const MAX_CONVERSATION_BYTES = 5_000_000

/**
 * Save a chat. Both windows can add to the same chat, so messages already saved that this copy
 * doesn't have yet (sent from the other window) are kept, in time order. Zero never removes single
 * messages, so a missing one is always one this copy hasn't seen.
 * Returns true when the saved chat has messages the caller's copy didn't.
 */
export function saveConversation(conversation: Conversation): boolean {
  if (!isConversation(conversation) || conversation.id.length > 100) throw new Error('Invalid conversation')
  const all = load()
  const index = all.findIndex((c) => c.id === conversation.id)
  let merged = conversation
  if (index >= 0) {
    const ids = new Set(conversation.messages.map((m) => m.id))
    const missing = all[index].messages.filter((m) => typeof m.id === 'string' && !ids.has(m.id))
    if (missing.length > 0) {
      const order = [...conversation.messages, ...missing].map((m, i) => ({ m, i }))
      order.sort((a, b) => (a.m.createdAt ?? 0) - (b.m.createdAt ?? 0) || a.i - b.i)
      merged = { ...conversation, messages: order.map((o) => o.m), updatedAt: Math.max(conversation.updatedAt, all[index].updatedAt) }
    }
  }
  if (JSON.stringify(merged).length > MAX_CONVERSATION_BYTES) throw new Error('This chat is too large to save.')
  if (index >= 0) all[index] = merged
  else all.push(merged)
  writeJsonAtomic(file(), all)
  return merged !== conversation
}

export function deleteConversation(id: string): void {
  cache = load().filter((c) => c.id !== id)
  writeJsonAtomic(file(), cache)
}

/** Delete every saved chat. */
export function clearConversations(): void {
  cache = []
  writeJsonAtomic(file(), cache)
}
