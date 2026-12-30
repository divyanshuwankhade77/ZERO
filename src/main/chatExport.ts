import { app, dialog, type BrowserWindow } from 'electron'
import { writeFileSync } from 'fs'
import { join } from 'path'
import type { Conversation, ExportResult } from '@shared/types'
import { listConversations } from './conversations'

const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** Every chat as one easy-to-read Markdown file, newest chat first. */
export function chatsToMarkdown(chats: Conversation[], now = Date.now()): string {
  const parts = [`# Zero chats\n\nSaved on ${day(now)}. ${chats.length} ${chats.length === 1 ? 'chat' : 'chats'}.\n`]
  for (const chat of chats) {
    parts.push(`---\n\n## ${chat.title || 'Chat'}\n\n_${new Date(chat.createdAt).toLocaleString()}_\n`)
    for (const m of chat.messages) {
      if (!m.content.trim()) continue
      parts.push(`**${m.role === 'user' ? 'You' : 'Zero'}:**\n\n${m.content.trim()}\n`)
    }
  }
  return parts.join('\n')
}

/** Ask where to save, then write the file. Nothing is written if the user closes the window. */
export async function exportChats(parent: BrowserWindow | null): Promise<ExportResult> {
  const chats = listConversations()
  const options = {
    title: 'Save your chats',
    defaultPath: join(app.getPath('documents'), `Zero chats ${day(Date.now())}.md`),
    filters: [{ name: 'Markdown', extensions: ['md'] }, { name: 'Text', extensions: ['txt'] }]
  }
  const picked = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  if (picked.canceled || !picked.filePath) return { saved: false, count: chats.length }
  writeFileSync(picked.filePath, chatsToMarkdown(chats), 'utf8')
  return { saved: true, count: chats.length, path: picked.filePath }
}
