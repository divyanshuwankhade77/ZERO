import type { ChatRequest, TestResult } from '@shared/types'
import { detectIntent, type Intent } from './intent'
import { checkMessage } from '@shared/commandSafety'
import { diagnose, osFromText } from './errorDiagnosis'
import { installReply, toolFactsFor } from './toolFacts'
import { buildReminder, buildSystemPrompt, diagnoseReminder, reviewReminder } from './systemPrompt'
import { providerName, SERVICES, type ServiceId } from '@shared/providers'
import { getApiKey, getSettings, needsKey, normalizeHttpUrl, sameOrigin, serviceUrl } from './settings'
import { readJsonCapped, readTextCapped } from './net'

type WireMessage = { role: 'system' | 'user' | 'assistant'; content: string }

/** Keep requests a sensible size for small local models. */
const MAX_HISTORY = 40

/**
 * One context size for every request. Changing num_ctx makes Ollama reload the model and
 * throw away its cache, which costs many seconds on a CPU.
 */
export const NUM_CTX = 8192

/** Cap on answer length: on a CPU, every generated word costs time. */
const MAX_ANSWER_TOKENS = 700
/** Explanations ("what is it?", "how does it work?"). Step-by-step answers get more room (above). */
const MAX_EXPLAIN_TOKENS = 500

// "Is this safe?", "what does this command do?": the user wants a command reviewed.
const ASKS_REVIEW =
  /\b(safe|dangerous|harmful|risky|malicious|virus|should i (run|use|try)|can i run|is (it|this|that) ok|what (does|will|would) (this|it|that|the)( \w+)? (command|do)|explain (this|that|the|these) (command|line|script)|what does .{1,60} do)\b/i

export type Mode = Intent | 'diagnose' | 'review'

/** Which answer the latest message needs, plus the notes for the AI. Exported for tests. */
export function planReply(request: ChatRequest): { mode: Mode; note: string; prefix: string; fixedReply: string | null } {
  const msgs = request.messages.filter((m) => m.role === 'user' || m.role === 'assistant')
  const last = msgs[msgs.length - 1]
  const userTexts = request.messages.filter((m) => m.role === 'user').map((m) => m.content).reverse()
  const text = last.content
  const firstMessage = msgs.length === 1
  const intent = detectIntent(text, firstMessage ? request.repo?.fullName.split('/')[1] : undefined)
  const shortReply = text.trim().split(/\s+/).length <= 3
  if (intent === 'refuse') return { mode: intent, note: buildReminder(request.os, request.repo, intent), prefix: '', fixedReply: null }

  // Checked facts about tools named in the chat (from what the user typed, not from Zero's notes).
  const facts = toolFactsFor(userTexts, request.os)
  const join = (...parts: string[]): string => parts.filter(Boolean).join('\n\n')

  // 1. A command the user pasted: Zero's own safety check goes to the AI too.
  const safety = checkMessage(text)
  const safetyNote =
    safety.level === 'safe'
      ? ''
      : `SAFETY CHECK by Zero on the command the user shared: ${safety.level === 'danger' ? 'DANGEROUS' : 'changes the system'}. This command ${[...safety.danger, ...safety.caution].join('; ')}. Make sure the user understands this before anything else.`
  const commandOnly = safety.commands.length > 0 && text.replace(/```[\s\S]*?```|`[^`]*`/g, '').replace(/\s+/g, ' ').trim().length < 80 && !/\n.*\n/.test(text.replace(/```[\s\S]*?```/g, ''))
  if (safety.commands.length > 0 && (ASKS_REVIEW.test(text) || commandOnly) && !diagnose(text, request.os)?.title) {
    return { mode: 'review', note: join(facts, reviewReminder(safety.level, [...safety.danger, ...safety.caution], safety.safer)), prefix: '', fixedReply: null }
  }

  if (intent === 'task') {
    // 2. "How do I install Nmap?": Zero knows the checked answer, so it doesn't ask the AI.
    const fixedReply = !request.repo ? installReply(text, userTexts, request.os) : null
    if (fixedReply) return { mode: 'task', note: join(facts, buildReminder(request.os, request.repo, intent, firstMessage, shortReply)), prefix: '', fixedReply }

    // 3. An error message: diagnose it.
    const diagnosis = diagnose(text, request.os)
    if (diagnosis) {
      const os = request.os === 'unknown' ? (osFromText(text) ?? 'unknown') : request.os
      const reminder = diagnoseReminder(os, Boolean(diagnosis.title), diagnosis.facts.includes('Command to check'))
      return {
        mode: 'diagnose',
        note: join(facts, diagnosis.facts, safetyNote, reminder),
        prefix: diagnosis.headline ? `${diagnosis.headline}\n\n` : '',
        fixedReply: null
      }
    }
  }
  return { mode: intent, note: join(facts, safetyNote, buildReminder(request.os, request.repo, intent, firstMessage, shortReply)), prefix: '', fixedReply: null }
}

function buildMessages(request: ChatRequest): { messages: WireMessage[]; lastSent: string | null; mode: Mode; prefix: string; fixedReply: string | null } {
  const history = request.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-MAX_HISTORY)
    // Past user messages are sent exactly as they were sent the first time (with their note),
    // so the start of the prompt never changes and Ollama can reuse its cached work.
    .map((m) => ({ role: m.role, content: m.role === 'user' && m.sent ? m.sent : m.content }))
  // Attach the reminder to the latest user message. (A trailing system message confuses some
  // chat templates: Llama 3.2 starts echoing "assistant".)
  let lastSent: string | null = null
  const last = history[history.length - 1]
  let mode: Mode = 'task'
  let prefix = ''
  let fixedReply: string | null = null
  if (last?.role === 'user') {
    const plan = planReply(request)
    mode = plan.mode
    prefix = plan.prefix
    fixedReply = plan.fixedReply
    lastSent = `${last.content}\n\n[Zero app note, not from the user]\n${plan.note}`
    history[history.length - 1] = { role: 'user', content: lastSent }
  }
  return {
    messages: [{ role: 'system', content: buildSystemPrompt(request.os, request.repo) }, ...history],
    lastSent,
    mode,
    prefix,
    fixedReply
  }
}

/** "llama3.2" and "llama3.2:latest" are the same Ollama model. */
export function sameOllamaModel(a: string, b: string): boolean {
  const norm = (name: string): string => (name.includes(':') ? name : `${name}:latest`).toLowerCase()
  return norm(a) === norm(b)
}

/** One streamed line longer than this means the server is misbehaving: stop instead of filling memory. */
const MAX_LINE = 1_000_000

/** Read a streamed HTTP body line by line. */
async function readLines(
  body: Response['body'],
  onLine: (line: string) => boolean | void
): Promise<void> {
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (line && onLine(line) === true) {
        await reader.cancel()
        return
      }
    }
    if (buffer.length > MAX_LINE) {
      await reader.cancel()
      throw new Error('The AI server sent an unexpected, very large reply. Stopped reading it.')
    }
  }
  const rest = buffer.trim()
  if (rest) onLine(rest)
}

function friendlyNetworkError(err: unknown, target: string): Error {
  if (err instanceof Error && err.name === 'AbortError') return err
  const detail = err instanceof Error ? err.message : String(err)
  return new Error(`Could not reach ${target}. (${detail})`)
}

async function streamOllama(
  messages: WireMessage[],
  maxTokens: number,
  signal: AbortSignal,
  onDelta: (text: string) => void
): Promise<void> {
  const s = getSettings()
  if (!s.ollamaModel) {
    throw new Error('No Ollama model selected. Open Settings and choose a model.')
  }
  const base = normalizeHttpUrl(s.ollamaUrl)
  let res: Response
  try {
    res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: s.ollamaModel,
        messages,
        stream: true,
        keep_alive: '30m',
        options: { temperature: 0.2, num_ctx: NUM_CTX, num_predict: maxTokens }
      }),
      signal
    })
  } catch (err) {
    const e = friendlyNetworkError(err, `Ollama at ${base}`)
    if (e.name !== 'AbortError') {
      e.message +=
        process.platform === 'linux'
          ? ' Make sure Ollama is installed and running (check with "systemctl status ollama", or run "ollama serve").'
          : ' Make sure Ollama is installed and running (open the Ollama app, or run "ollama serve").'
    }
    throw e
  }
  if (!res.ok) {
    const text = await readTextCapped(res, 20_000).catch(() => '')
    if (res.status === 404 && /model/i.test(text)) {
      throw new Error(`Ollama doesn't have the model "${s.ollamaModel}". Download it with: ollama pull ${s.ollamaModel}`)
    }
    throw new Error(`Ollama returned an error (${res.status}): ${text.slice(0, 500) || res.statusText}`)
  }
  await readLines(res.body, (line) => {
    let json: { message?: { content?: string }; error?: string; done?: boolean }
    try {
      json = JSON.parse(line)
    } catch {
      return
    }
    if (json.error) throw new Error(`Ollama: ${json.error}`)
    if (json.message?.content) onDelta(json.message.content)
    return json.done === true
  })
}

/** The server's own error text, whatever its shape, without the key in case the server repeats it. */
function serverMessage(text: string, key: string | null): string {
  let message = text
  try {
    const json = JSON.parse(text)
    const body = Array.isArray(json) ? json[0] : json
    const found = body?.error?.message ?? body?.error ?? body?.detail ?? body?.message
    if (typeof found === 'string') message = found
  } catch {
    // Not JSON: show it as it is.
  }
  if (key) message = message.split(key).join('[your key]')
  return message.replace(/\s+/g, ' ').trim().slice(0, 300)
}

/** Turn a refused request into something a beginner can act on. */
async function serviceError(id: ServiceId, res: Response, key: string | null): Promise<Error> {
  const name = id === 'custom' ? 'The API' : providerName(id)
  const detail = serverMessage(await readTextCapped(res, 20_000).catch(() => ''), key)
  if (res.status === 401 || res.status === 403 || (res.status === 400 && /api key/i.test(detail))) {
    return new Error(key ? `${name} rejected the API key. Check the key in Settings.` : `${name} needs an API key. Add it in Settings.`)
  }
  if (res.status === 402) return new Error(`${name} wants payment for this model. Choose a free model in Settings.${detail ? ` (${detail})` : ''}`)
  if (res.status === 404) return new Error(`${name} doesn't have this model. Choose another one in Settings.${detail ? ` (${detail})` : ''}`)
  if (res.status === 413) return new Error(`This chat is too long for ${name}'s plan. Start a new chat, or choose another model in Settings.`)
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after'))
    const when = wait > 0 && wait < 120 ? `Try again in ${Math.ceil(wait)} seconds` : 'Wait a minute and try again'
    return new Error(`${name}'s limit was reached, or this model isn't on your plan. ${when}, or choose another model or service in Settings.`)
  }
  return new Error(`${name} returned an error (${res.status}): ${detail || res.statusText}`)
}

function unreachable(id: ServiceId, base: string, err: unknown): Error {
  if (SERVICES[id].offline) {
    if (err instanceof Error && err.name === 'AbortError') return err
    return new Error(`Can't reach ${providerName(id)} at ${base}. Open it, load a model and start its local server.`)
  }
  return friendlyNetworkError(err, id === 'custom' ? base : providerName(id))
}

/** Some models write their private reasoning first, as <think>...</think>. Don't show it. */
export function withoutThinking(onDelta: (text: string) => void): (text: string) => void {
  let state: 'start' | 'thinking' | 'answer' = 'start'
  let held = ''
  return (text) => {
    if (state === 'answer') return onDelta(text)
    held += text
    if (state === 'start') {
      const start = held.trimStart()
      if ('<think>'.startsWith(start)) return // too little to tell yet
      state = start.startsWith('<think>') ? 'thinking' : 'answer'
    }
    if (state === 'thinking') {
      const end = held.indexOf('</think>')
      if (end < 0) {
        held = held.slice(-10) // enough to find a closing tag split over two parts
        return
      }
      held = held.slice(end + 8).trimStart()
      state = 'answer'
    }
    if (held) onDelta(held)
    held = ''
  }
}

async function streamService(
  id: ServiceId,
  messages: WireMessage[],
  maxTokens: number,
  signal: AbortSignal,
  onDelta: (text: string) => void
): Promise<void> {
  const s = getSettings().services[id]
  const key = getApiKey(id)
  const base = serviceUrl(id, s.baseUrl)
  if (!key && needsKey(base)) throw new Error(`No API key saved for ${providerName(id)}. Open Settings and add one, or choose an offline model.`)
  if (!s.model) throw new Error('No model chosen. Open Settings and choose a model.')

  // Many online models think before they answer, and that counts towards the limit.
  const request = { model: s.model, messages, max_tokens: maxTokens + 1500, stream: true }
  const thinksLess = (id === 'groq' && /gpt-oss/.test(s.model)) || (id === 'gemini' && /^gemini/.test(s.model))
  const send = (extra: object): Promise<Response> =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      // Never follow a redirect with the key attached: it could lead to another server.
      redirect: 'error',
      body: JSON.stringify({ ...request, ...extra }),
      signal
    })
  let res: Response
  try {
    res = await send({ temperature: 0.2, ...(thinksLess ? { reasoning_effort: 'low' } : {}) })
    if (res.status === 400) {
      const first = res.clone()
      // Some models refuse these optional settings: try once without them.
      if (/temperature|reasoning|thinking/i.test(await readTextCapped(first, 20_000))) {
        await res.body?.cancel()
        res = await send({})
      }
    }
  } catch (err) {
    throw unreachable(id, base, err)
  }
  if (!res.ok) throw await serviceError(id, res, key)

  let answered = false
  const show = withoutThinking((text) => {
    answered = true
    onDelta(text)
  })
  await readLines(res.body, (line) => {
    if (!line.startsWith('data:')) return
    const payload = line.slice(5).trim()
    if (payload === '[DONE]') return true
    let json: { choices?: { delta?: { content?: string } }[]; error?: { message?: string } }
    try {
      json = JSON.parse(payload)
    } catch {
      return
    }
    if (json.error) throw new Error(`${providerName(id)}: ${serverMessage(JSON.stringify(json), key) || 'unknown error'}`)
    const delta = json.choices?.[0]?.delta?.content
    if (delta) show(delta)
    return
  })
  if (!answered) throw new Error('The model sent an empty answer. Try again, or choose another model in Settings.')
}

/** Not for chatting: speech, pictures, search and safety filters. */
const NOT_CHAT = /embed|whisper|tts|audio|speech|orpheus|lyria|image|imagen|veo|banana|live|guard|moderation|ocr|transcri|rerank|robotics|computer-use|deep-research|aqa/i
/** Good first choices per service, best first. The list itself always comes from the service. */
const PREFERRED: Partial<Record<ServiceId, RegExp[]>> = {
  groq: [/gpt-oss-120b/, /gpt-oss-20b/, /llama/, /qwen/],
  gemini: [/^gemini-flash-latest$/, /^gemini-flash-lite-latest$/, /^gemini.*flash/],
  openrouter: [/^openrouter\/free$/]
}

/** Models a service offers, best choice first. */
export async function listServiceModels(id: ServiceId, typed: { baseUrl?: string; apiKey?: string } = {}): Promise<string[]> {
  const saved = getSettings().services[id].baseUrl
  const base = serviceUrl(id, typed.baseUrl ?? saved)
  // The saved key only goes to the address it was saved for.
  const key = typed.apiKey?.trim() || (sameOrigin(base, saved) ? getApiKey(id) : null)
  // OpenRouter's model list is public, so it can be shown before there is a key.
  if (!key && needsKey(base) && id !== 'openrouter') throw new Error('Paste your API key first.')
  let res: Response
  try {
    res = await fetch(`${base}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(12_000)
    })
  } catch (err) {
    throw unreachable(id, base, err)
  }
  if (!res.ok) throw await serviceError(id, res, key)
  type Model = { id?: unknown; pricing?: { prompt?: string; completion?: string } }
  const json = (await readJsonCapped(res, 8_000_000)) as { data?: Model[] }
  const models = (Array.isArray(json?.data) ? json.data : []).filter(
    (m): m is Model & { id: string } => typeof m?.id === 'string' && m.id.length <= 200 && !NOT_CHAT.test(m.id)
  )
  const usable = id === 'openrouter' ? models.filter((m) => Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0) : models
  const names = [...new Set(usable.map((m) => (id === 'gemini' ? m.id.replace(/^models\//, '') : m.id)))]
  const rank = (name: string): number => {
    const i = (PREFERRED[id] ?? []).findIndex((re) => re.test(name))
    return i < 0 ? 99 : i
  }
  return names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).slice(0, 500)
}

/** OpenRouter lists its models for anyone, so the key needs its own check. */
async function checkOpenRouterKey(): Promise<void> {
  const key = getApiKey('openrouter')
  const res = await fetch(`${SERVICES.openrouter.baseUrl}/key`, {
    headers: { Authorization: `Bearer ${key}` },
    redirect: 'error',
    signal: AbortSignal.timeout(12_000)
  })
  if (!res.ok) throw await serviceError('openrouter', res, key)
}

export async function streamChat(
  request: ChatRequest,
  signal: AbortSignal,
  onDelta: (text: string) => void,
  /** Receives the exact text sent for the user's message, so the next turn can resend it unchanged. */
  onSent?: (text: string) => void
): Promise<void> {
  const { messages, lastSent, mode, prefix, fixedReply } = buildMessages(request)
  const maxTokens = mode === 'refuse' ? 150 : mode === 'task' || mode === 'diagnose' ? MAX_ANSWER_TOKENS : MAX_EXPLAIN_TOKENS
  if (lastSent && onSent) onSent(lastSent)
  if (fixedReply) {
    onDelta(fixedReply)
    return
  }
  // A recognised error: show the diagnosis at once, while the AI works on the details.
  if (prefix) onDelta(prefix)
  const { provider } = getSettings()
  if (provider !== 'ollama') return streamService(provider, messages, maxTokens, signal, onDelta)
  return streamOllama(messages, maxTokens, signal, onDelta)
}

/**
 * Pre-load the model (and an attached repository) into Ollama before the user asks:
 * at app start and when a repo is attached. Ollama keeps the processed prompt in memory,
 * so the first real answer starts much sooner.
 */
export async function warmupOllama(request: Pick<ChatRequest, 'os' | 'repo'>): Promise<void> {
  const s = getSettings()
  if (s.provider !== 'ollama' || !s.ollamaModel) return
  try {
    await fetch(`${normalizeHttpUrl(s.ollamaUrl)}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: s.ollamaModel,
        messages: [{ role: 'system', content: buildSystemPrompt(request.os, request.repo) }],
        stream: false,
        keep_alive: '30m',
        options: { temperature: 0.2, num_ctx: NUM_CTX, num_predict: 1 }
      }),
      signal: AbortSignal.timeout(300000)
    })
  } catch {
    // Best effort only.
  }
}

export async function listOllamaModels(url?: string): Promise<string[]> {
  const base = normalizeHttpUrl(url || getSettings().ollamaUrl)
  const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Ollama returned ${res.status}`)
  const json = (await readJsonCapped(res, 2_000_000)) as { models?: { name: string }[] }
  return (json.models ?? []).map((m) => m.name).sort()
}

export async function testConnection(): Promise<TestResult> {
  const s = getSettings()
  try {
    if (s.provider === 'ollama') {
      const models = await listOllamaModels()
      if (models.length === 0) {
        return { ok: false, message: 'Ollama is running but has no models. Run: ollama pull llama3.1' }
      }
      if (!s.ollamaModel) return { ok: false, message: 'Ollama is running. Now choose a model.' }
      if (!models.some((m) => sameOllamaModel(m, s.ollamaModel))) {
        return {
          ok: false,
          message: `Ollama is running, but "${s.ollamaModel}" isn't downloaded. Run: ollama pull ${s.ollamaModel}`
        }
      }
      return { ok: true, message: `Connected to Ollama. Model "${s.ollamaModel}" is ready.` }
    }
    const id = s.provider
    const { model, baseUrl } = s.services[id]
    if (!getApiKey(id) && needsKey(baseUrl)) return { ok: false, message: 'No API key saved.' }
    if (id === 'openrouter') await checkOpenRouterKey()
    const models = await listServiceModels(id)
    if (!model) return { ok: false, message: `Connected to ${providerName(id)}. Now choose a model.` }
    if (models.length > 0 && !models.includes(model)) {
      return { ok: false, message: `Connected to ${providerName(id)}, but "${model}" isn't in its list of ${id === 'openrouter' ? 'free ' : ''}chat models. Choose one from the list.` }
    }
    return { ok: true, message: `Connected to ${providerName(id)}. Model "${model}" is selected.` }
  } catch (err) {
    return {
      ok: false,
      message:
        s.provider === 'ollama'
          ? `Can't reach Ollama at ${s.ollamaUrl}. Is it installed and running?`
          : err instanceof Error
            ? err.message
            : String(err)
    }
  }
}
