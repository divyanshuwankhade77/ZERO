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

export function saveConversation(conversation: Conversation): void {
  if (!isConversation(conversation) || conversation.id.length > 100) throw new Error('Invalid conversation')
  if (JSON.stringify(conversation).length > MAX_CONVERSATION_BYTES) throw new Error('This chat is too large to save.')
  const all = load()
  const index = all.findIndex((c) => c.id === conversation.id)
  if (index >= 0) all[index] = conversation
  else all.push(conversation)
  writeJsonAtomic(file(), all)
}

export function deleteConversation(id: string): void {
  cache = load().filter((c) => c.id !== id)
  writeJsonAtomic(file(), cache)
}
