import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { gzipSync } from 'zlib'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readJson, writeJsonAtomic } from '../src/main/jsonFile'
import { readJsonCapped, readTextCapped } from '../src/main/net'

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'zero-test-'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

describe('saved files', () => {
  it('reads back what it wrote, including other languages', () => {
    const file = join(dir, 'sub', 'a.json')
    writeJsonAtomic(file, { name: 'नमस्ते' })
    expect(readJson(file, null)).toEqual({ name: 'नमस्ते' })
  })

  it('keeps a copy of a damaged file, so the next save cannot destroy it', () => {
    const file = join(dir, 'conversations.json')
    writeFileSync(file, '[{"id":"my chat"')
    expect(readJson(file, [])).toEqual([])
    writeJsonAtomic(file, [])
    const copy = readdirSync(dir).find((f) => f.includes('.damaged-'))
    expect(copy && readFileSync(join(dir, copy), 'utf8')).toBe('[{"id":"my chat"')
  })

  it.skipIf(process.platform === 'win32')('lets only this user read them on Linux', () => {
    const file = join(dir, 'a.json')
    writeJsonAtomic(file, {})
    expect(statSync(file).mode & 0o777).toBe(0o600)
  })
})

describe('network limits', () => {
  it('stops a small compressed reply from growing past the limit', async () => {
    const body = gzipSync(Buffer.alloc(20_000_000, 'a'))
    const server = createServer((_req, res) => res.writeHead(200, { 'content-encoding': 'gzip', 'content-length': body.length }).end(body))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
      expect((await readTextCapped(res, 1_000_000)).length).toBe(1_000_000)
    } finally {
      server.close()
      server.closeAllConnections()
    }
  })

  it('reads normal JSON and rejects broken JSON', async () => {
    expect(await readJsonCapped(new Response('{"a":1}'), 100)).toEqual({ a: 1 })
    await expect(readJsonCapped(new Response('{"a":'), 100)).rejects.toThrow()
  })
})
