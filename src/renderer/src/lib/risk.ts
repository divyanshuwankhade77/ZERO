// The safety rules live in src/shared/commandSafety.ts, so the AI side can use them too.
export { checkCommand, checkMessage, type SafetyReport } from '@shared/commandSafety'

const SHELL_LANGS = new Set([
  'bash', 'sh', 'shell', 'zsh', 'console', 'powershell', 'ps', 'ps1', 'pwsh', 'cmd', 'bat', 'batch', 'terminal'
])
const OUTPUT_LANGS = new Set(['text', 'txt', 'output', 'plaintext', 'log'])

export type BlockKind = 'command' | 'output' | 'code'

export function blockKind(lang: string): BlockKind {
  const l = lang.toLowerCase()
  if (SHELL_LANGS.has(l)) return 'command'
  if (OUTPUT_LANGS.has(l)) return 'output'
  return l ? 'code' : 'command'
}

export function shellLabel(lang: string): string {
  const l = lang.toLowerCase()
  if (['powershell', 'ps', 'ps1', 'pwsh'].includes(l)) return 'PowerShell'
  if (['cmd', 'bat', 'batch'].includes(l)) return 'Command Prompt'
  if (['bash', 'sh', 'shell', 'zsh', 'console', 'terminal', ''].includes(l)) return 'Terminal'
  return lang
}
