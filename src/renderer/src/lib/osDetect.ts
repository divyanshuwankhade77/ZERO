import type { TargetOS } from '@shared/types'

// Zero starts every chat with the system it runs on. People also ask about another computer
// (Kali in a virtual machine, a friend's laptop), so a chat follows the user when they say so
// or paste output that clearly comes from another system. Only naming a system is not enough:
// "scan a Windows machine" typed on Kali is still a question for Kali.
const NAMES: { os: TargetOS; name: string }[] = [
  { os: 'kali', name: 'kali(?:\\s+linux)?' },
  { os: 'ubuntu', name: '(?:ubuntu|debian|linux\\s*mint|pop!?_?os|raspbian|raspberry\\s*pi\\s*os)' },
  { os: 'windows', name: '(?:microsoft\\s+)?(?:windows(?:\\s*(?:7|8|10|11))?|win\\s?(?:7|8|10|11))' },
  { os: 'macos', name: '(?:mac\\s?os|macbook|os\\s?x|mac(?!\\s*(?:address|filter|spoof|changer)))' },
  { os: 'linux', name: '(?:linux|fedora|arch(?:\\s+linux)?|manjaro|centos|rhel|red\\s*hat|opensuse|parrot(?:\\s*os)?)' }
]

const DEVICE = '(?:pc|laptop|computer|desktop|machine|system)'
const OTHER_TARGET = '(?!\\s+(?:machines?|targets?|hosts?|servers?|box(?:es)?|computers?|pcs?|laptops?|systems?|devices?|clients?|users?|networks?|shares?|subsystem)\\b)'

/** The earliest match wins: "I'm on Kali, how do I find ports on Windows?" is about Kali. */
function earliest(text: string, build: (name: string) => string): { os: TargetOS; word: string } | null {
  let best: { os: TargetOS; word: string; at: number } | null = null
  for (const { os, name } of NAMES) {
    const m = new RegExp(build(`(${name})\\b`), 'i').exec(text)
    if (m && (!best || m.index < best.at)) best = { os, word: m[1], at: m.index }
  }
  return best
}

function fromStatement(text: string): { os: TargetOS; word: string } | null {
  return (
    // The whole message is the answer: "Kali Linux", "it's windows 11".
    earliest(text, (n) => `^\\s*(?:it'?s\\s+|it is\\s+|on\\s+)?${n}[\\s.!]*$`) ??
    // "I'm on Kali", "I use Windows", "my laptop runs Ubuntu", "my Windows PC".
    earliest(text, (n) => `\\bi(?:'m|\\s+am|m)?\\s+(?:now\\s+|currently\\s+)?(?:on|use|using|running|run)\\s+(?:an?\\s+|my\\s+)?${n}`) ??
    earliest(text, (n) => `\\bmy\\s+(?:os|operating\\s+system|${DEVICE})\\s+(?:is|runs|has|uses)\\s+(?:on\\s+)?${n}`) ??
    earliest(text, (n) => `\\bmy\\s+${n}\\s+(?:${DEVICE}|vm)\\b`) ??
    // "install nmap on Kali", but not "ports on Windows machines".
    earliest(text, (n) => `(?<!\\bnot\\s)(?<!subsystem\\s)\\b(?:on|in|for)\\s+(?:my\\s+)?${n}${OTHER_TARGET}`)
  )
}

/** Signs in pasted terminal output. */
function fromPaste(text: string): TargetOS | null {
  if (/┌──\(\S+㉿|\w@kali\b/.test(text)) return 'kali'
  if (/^\s*(?:PS )?[A-Z]:\\[^\n>]*>/m.test(text) || /is not recognized as (?:the name of a cmdlet|an internal or external)|Microsoft Windows \[Version/i.test(text)) return 'windows'
  if (/\w@ubuntu\b/.test(text)) return 'ubuntu'
  if (/^\s*(?:-?bash|zsh|sudo): |^\s*(?:\$\s*)?sudo \w|^E: (?:Unable|Could|Package)|\bapt(?:-get)? (?:install|update)\b|^\w[\w.-]*@[\w.-]+:[^\n]*[$#]/m.test(text)) return 'linux'
  return null
}

/** The system to use for this message. A choice the user made in the menu is never changed. */
export function osForMessage(chat: { os: TargetOS; osAuto?: boolean }, text: string, host: TargetOS): TargetOS {
  if (chat.os !== 'unknown' && !chat.osAuto) return chat.os
  const current = chat.os === 'unknown' ? host : chat.os
  const clean = text.replace(/[‘’]/g, "'")
  const said = clean.length <= 400 ? fromStatement(clean) : null
  if (said) {
    // "Linux" adds nothing when Zero already knows which Linux it is.
    const generic = /^linux$/i.test(said.word) && (current === 'kali' || current === 'ubuntu')
    return generic ? current : said.os
  }
  const pasted = fromPaste(clean.slice(0, 20_000))
  // sudo, bash and zsh look the same on every Linux and on macOS.
  if (pasted === 'linux' && current !== 'windows' && current !== 'unknown') return current
  return pasted ?? current
}
