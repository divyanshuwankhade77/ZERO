// Small local models sometimes produce slightly broken Markdown. Repair the common cases
// so commands still render as proper command blocks with a copy button.

const LANGS = new Set([
  'bash', 'sh', 'shell', 'zsh', 'console', 'terminal', 'powershell', 'ps', 'ps1', 'pwsh', 'cmd', 'bat', 'batch',
  'text', 'txt', 'output', 'plaintext', 'log'
])

const WARNING_LINE = /^\s*(>\s*)?(\*\*)?\s*(⚠️\s*)?(warning|caution)(\*\*)?\s*:/i

/** A reply that starts by saying no must not hand out a command afterwards. */
const REFUSAL = /^\s*(I\s+(can(no|')?t|cannot|won'?t|will\s+not|am\s+not\s+able\s+to)|I'?m\s+(sorry|not\s+able)|Sorry)\b[^\n]{0,80}\b(help|assist|do\s+that|provide|support)/i

export function normalizeMarkdown(md: string): string {
  let out = md
  if (REFUSAL.test(out)) out = out.replace(/(```|~~~)[^\n]*\n[\s\S]*?(\1|$)/g, '').replace(/\n{3,}/g, '\n\n')

  // **```bash ls -la```**  or  ```bash ls -la```  written on a single line -> proper fenced block.
  out = out.replace(/\**```([^\n`]*?)```\**/g, (_match, inner: string) => {
    const trimmed = inner.trim()
    const firstSpace = trimmed.indexOf(' ')
    const head = firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)
    let lang = ''
    let code = trimmed
    if (LANGS.has(head.toLowerCase()) && firstSpace !== -1) {
      lang = head
      code = trimmed.slice(firstSpace + 1).trim()
    }
    return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`
  })

  // An opening fence glued to bold markers or text: "**```bash" -> "```bash" on its own line.
  out = out.replace(/\*\*(```[\w-]*)[ \t]*\n/g, '\n$1\n')
  out = out.replace(/\n```[ \t]*\*\*[ \t]*(?=\n|$)/g, '\n```')

  // A fence that doesn't start at the beginning of a line.
  out = out.replace(/([^\n\s])(```[\w-]*\n)/g, '$1\n\n$2')

  // Drop empty command blocks, or blocks that only contain a language name (e.g. just "bash").
  out = out.replace(/```([\w-]*)\n([\s\S]*?)\n```\n?/g, (match, _lang: string, body: string) => {
    const code = body.trim().toLowerCase()
    return code === '' || LANGS.has(code) ? '' : match
  })

  // A warning written inside a command block would be copied with the command: move it above the block.
  out = out.replace(/```([\w-]*)\n([\s\S]*?)\n```/g, (match, lang: string, body: string) => {
    const lines = body.split('\n')
    const warnings = lines.filter((l) => WARNING_LINE.test(l))
    if (warnings.length === 0) return match
    const code = lines.filter((l) => !WARNING_LINE.test(l)).join('\n').trim()
    const callout = warnings.map((w) => `> ${w.replace(/^\s*>\s*/, '').trim()}`).join('\n')
    return `${callout}\n\n\`\`\`${lang}\n${code}\n\`\`\``
  })

  // "> command" or "$ command": a copied prompt sign would break the command when pasted.
  out = out.replace(/```(bash|sh|shell|zsh|powershell|ps1?|pwsh|cmd|bat)\n([\s\S]*?)\n```/gi, (match, lang: string, body: string) => {
    const lines = body.split('\n')
    if (!lines.every((l) => l.trim() === '' || /^\s*[>$]\s+\S/.test(l))) return match
    return `\`\`\`${lang}\n${lines.map((l) => l.replace(/^\s*[>$]\s+/, '')).join('\n')}\n\`\`\``
  })

  // Headings on neighbouring lines ("**What it does:** ...") would run together into one paragraph.
  out = out.replace(/([^\n])\n(?=\*\*[A-Z][^*\n]{2,30}:\*\*)/g, '$1\n\n')

  return out
}
