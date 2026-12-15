import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Stand-in for Electron: "encrypts" by reversing the bytes, so the test can tell plain text from stored text.
const os = vi.hoisted(() => ({ dir: '', canEncrypt: true }))
vi.mock('electron', () => ({
  app: { getPath: () => os.dir },
  safeStorage: {
    isEncryptionAvailable: () => os.canEncrypt,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (s: string) => Buffer.from(s).reverse(),
    decryptString: (b: Buffer) => Buffer.from(b).reverse().toString()
  }
}))

const fresh = async (): Promise<typeof import('../src/main/settings')> => {
  vi.resetModules()
  return import('../src/main/settings')
}
const onDisk = (): string => readFileSync(join(os.dir, 'settings.json'), 'utf8')

beforeEach(() => {
  os.dir = mkdtempSync(join(tmpdir(), 'zero-test-'))
  os.canEncrypt = true
  vi.stubEnv('ZERO_API_KEY', '')
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(os.dir, { recursive: true, force: true })
})

describe('API keys', () => {
  const KEY = 'test-key-not-real'

  it('are stored encrypted and never sent to the window', async () => {
    const s = await fresh()
    const shown = s.updateSettings({ services: { groq: { apiKey: KEY } } })
    expect(JSON.stringify(shown)).not.toContain(KEY)
    expect(onDisk()).not.toContain(KEY)
    expect((await fresh()).getApiKey('groq')).toBe(KEY)
  })

  it('are kept in memory only when the system cannot encrypt', async () => {
    os.canEncrypt = false
    const s = await fresh()
    expect(s.updateSettings({ services: { groq: { apiKey: KEY } } }).services.groq.keySource).toBe('session')
    expect(onDisk()).not.toContain(KEY)
    expect((await fresh()).getApiKey('groq')).toBeNull()
  })

  it('are not sent to a changed address without entering the key again', async () => {
    const s = await fresh()
    s.updateSettings({ services: { custom: { baseUrl: 'https://one.example/v1', apiKey: KEY } } })
    expect(() => s.updateSettings({ services: { custom: { baseUrl: 'https://two.example/v1' } } })).toThrow(/again/)
  })

  it('need an encrypted connection', async () => {
    const s = await fresh()
    expect(() => s.normalizeApiUrl('http://api.example/v1')).toThrow(/https/)
    expect(s.normalizeApiUrl('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1:1234/v1')
  })
})

describe('appearance', () => {
  it('starts light, remembers a choice and ignores nonsense', async () => {
    const s = await fresh()
    expect(s.getPublicSettings().theme).toBe('light')
    s.updateSettings({ theme: 'dark' })
    s.updateSettings({ theme: 'pink' as never })
    expect((await fresh()).getPublicSettings().theme).toBe('dark')
  })
})
