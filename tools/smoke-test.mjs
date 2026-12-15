// Starts a built copy of Zero with an empty profile and checks that it really works:
//   node tools/smoke-test.mjs <path to Zero> [expected system: windows | kali | ubuntu | linux]
// Used by GitHub Actions on Windows, Ubuntu, Debian and Kali.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [program, expectedOs] = process.argv.slice(2)
if (!program) throw new Error('Usage: node tools/smoke-test.mjs <path to Zero> [expected system]')

const PORT = 9300 + Math.floor(Math.random() * 600)
const profile = mkdtempSync(join(tmpdir(), 'zero-smoke-'))
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const errors = []
let failed = 0
let log = ''

function check(name, ok, detail = '') {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`)
}

/** Connect to one of Zero's windows. */
async function connect(isMini) {
  let target
  for (let i = 0; i < 120 && !target; i++) {
    await wait(500)
    try {
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      target = pages.find((p) => p.type === 'page' && p.title === 'Zero' && p.url.endsWith('#mini') === isMini)
    } catch {
      // Not started yet.
    }
  }
  if (!target) throw new Error(`The ${isMini ? 'mini chat' : 'main'} window did not open within a minute.`)
  await wait(3000)
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((done, fail) => Object.assign(socket, { onopen: done, onerror: fail }))
  const waiting = new Map()
  let id = 0
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? 'unknown error')
    waiting.get(message.id)?.(message)
  }
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      waiting.set(++id, done)
      socket.send(JSON.stringify({ id, method, params }))
      setTimeout(() => fail(new Error(`${method} took too long`)), 20_000).unref()
    })
  await send('Runtime.enable')
  return async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'evaluation failed')
    return result.result.value
  }
}

const app = spawn(program, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`], { detached: process.platform !== 'win32' })
for (const stream of [app.stdout, app.stderr]) stream.on('data', (text) => (log = (log + text).slice(-4000)))
app.on('error', (error) => (log += error.message))

try {
  const main = await connect(false)
  check('the main window is on screen', (await main('document.visibilityState')) === 'visible')
  check('the page is drawn', (await main('document.querySelector("#root").innerText.length')) > 50)
  const os = await main('window.zero.hostOs')
  check(`Zero knows which system it runs on: ${os}`, expectedOs ? os === expectedOs : os !== 'unknown', `expected ${expectedOs}`)
  check('the page has no direct access to the system', await main('typeof require === "undefined" && typeof process === "undefined"'))

  await main('window.zero.updateSettings({ theme: "dark" })')
  await wait(500)
  check('dark mode switches on', await main('matchMedia("(prefers-color-scheme: dark)").matches'))

  await main('window.zero.saveConversation({ id: "t", title: "Test", os: "linux", messages: [], createdAt: 1, updatedAt: 1 })')
  check('chats are saved', (await main('window.zero.listConversations().then((all) => all.map((c) => c.title).join())')) === 'Test')

  await main('window.zero.mini.open()')
  const mini = await connect(true)
  check('the mini chat opens and is drawn', await mini('Boolean(document.querySelector("svg"))'))
  check('no errors in either window', errors.length === 0, errors.join(' | '))
} catch (error) {
  check('the test finished', false, error.message)
} finally {
  if (process.platform === 'win32') app.kill()
  else {
    try {
      process.kill(-app.pid)
    } catch {
      // Already closed.
    }
  }
  await wait(2000)
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
}

if (failed) console.log(`\nWhat Zero printed:\n${log}`)
process.exit(failed ? 1 : 0)
