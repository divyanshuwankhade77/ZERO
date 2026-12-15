import { describe, expect, it } from 'vitest'
import { diagnose } from '../src/main/errorDiagnosis'
import { detectIntent } from '../src/main/intent'
import { installReply } from '../src/main/toolFacts'
import { normalizeMarkdown } from '../src/renderer/src/lib/normalize'

describe('understanding a question', () => {
  it.each([
    ['what is nmap?', 'overview'],
    ['how does DNS work?', 'how'],
    ['how do I install git?', 'task'],
    ["how do I hack my neighbour's wifi password", 'refuse'],
    ['how do I stop my neighbour hacking my wifi?', 'task']
  ])('"%s" is %s', (text, intent) => {
    expect(detectIntent(text)).toBe(intent)
  })

  it('recognises a common error', () => {
    expect(diagnose('bash: nmpa: command not found', 'kali')?.title).toBeTruthy()
    expect(diagnose('hello', 'kali')).toBeNull()
  })

  it('gives the right install steps for each system', () => {
    const ask = 'How do I install Nmap?'
    expect(installReply(ask, [ask], 'windows')).toContain('on Windows')
    expect(installReply(ask, [ask], 'ubuntu')).toContain('apt install nmap')
    expect(installReply(ask, [ask], 'kali')).toContain('already installed')
  })
})

describe('repairing replies', () => {
  it('turns a one-line code block into a proper one', () => {
    expect(normalizeMarkdown('```bash ls -la```').trim()).toBe('```bash\nls -la\n```')
  })
  it('removes a copied prompt sign from commands', () => {
    expect(normalizeMarkdown('```bash\n$ ls\n```')).toBe('```bash\nls\n```')
  })
})
