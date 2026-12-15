export function newId(): string {
  return crypto.randomUUID()
}

export function titleFrom(text: string): string {
  const firstLine = text.trim().split('\n')[0].replace(/\s+/g, ' ')
  return firstLine.length > 48 ? `${firstLine.slice(0, 47).trimEnd()}…` : firstLine || 'New chat'
}

export function relativeDay(timestamp: number): string {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const day = 24 * 60 * 60 * 1000
  if (timestamp >= startOfToday) return 'Today'
  if (timestamp >= startOfToday - day) return 'Yesterday'
  if (timestamp >= startOfToday - 7 * day) return 'Previous 7 days'
  return 'Older'
}
