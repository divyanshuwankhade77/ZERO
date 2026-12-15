// The AI services Zero knows. Addresses of the built-in online services are fixed here, so a key
// saved for one company can never be sent to another.

export type ServiceId = 'groq' | 'gemini' | 'openrouter' | 'custom' | 'lmstudio' | 'jan' | 'llamacpp'
export type ProviderId = 'ollama' | ServiceId

export interface ServiceInfo {
  name: string
  /** Short line under the name in Settings. */
  sub: string
  offline: boolean
  baseUrl: string
  /** The address can be changed in Settings. */
  editableUrl: boolean
  /** Page where the user creates a key, or downloads an offline app. */
  link?: string
  /** One or two plain sentences shown in Settings. */
  help: string
}

// Free plans checked on each company's own pages on 15 December 2026. Not listed, because their API
// is no longer free: Mistral (free mode has no API usage) and Cerebras (trial credits only).
export const SERVICES: Record<ServiceId, ServiceInfo> = {
  groq: {
    name: 'Groq',
    sub: 'Free plan · very fast',
    offline: false,
    baseUrl: 'https://api.groq.com/openai/v1',
    editableUrl: false,
    link: 'https://console.groq.com/keys',
    help: 'The free plan has a limit per minute and per day.'
  },
  gemini: {
    name: 'Google Gemini',
    sub: 'Free plan',
    offline: false,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    editableUrl: false,
    link: 'https://aistudio.google.com/apikey',
    help: 'On the free plan, Google uses what you send to improve its products. Some models in the list need a paid plan.'
  },
  openrouter: {
    name: 'OpenRouter',
    sub: 'Many free models',
    offline: false,
    baseUrl: 'https://openrouter.ai/api/v1',
    editableUrl: false,
    link: 'https://openrouter.ai/settings/keys',
    help: 'Zero lists only the free models. Other companies run them, and some may keep what you send. There is a daily limit.'
  },
  custom: {
    name: 'Other',
    sub: 'Any OpenAI-style API',
    offline: false,
    baseUrl: 'https://api.openai.com/v1',
    editableUrl: true,
    help: 'For any service with an OpenAI-compatible API. Many of these cost money: check the price first.'
  },
  lmstudio: {
    name: 'LM Studio',
    sub: 'Free app',
    offline: true,
    baseUrl: 'http://127.0.0.1:1234/v1',
    editableUrl: true,
    link: 'https://lmstudio.ai',
    help: 'In LM Studio, download a model and start the local server. No key needed unless you turned that on.'
  },
  jan: {
    name: 'Jan',
    sub: 'Free app',
    offline: true,
    baseUrl: 'http://127.0.0.1:1337/v1',
    editableUrl: true,
    link: 'https://www.jan.ai',
    help: 'In Jan, download a model and start the Local API Server. If Jan asks for an API key there, enter the same one here.'
  },
  llamacpp: {
    name: 'llama.cpp',
    sub: 'For advanced users',
    offline: true,
    baseUrl: 'http://127.0.0.1:8080/v1',
    editableUrl: true,
    link: 'https://github.com/ggml-org/llama.cpp',
    help: 'Start llama-server with a model file first. No key needed unless you set one.'
  }
}

export const SERVICE_IDS = Object.keys(SERVICES) as ServiceId[]

export function isServiceId(value: unknown): value is ServiceId {
  return typeof value === 'string' && (SERVICE_IDS as string[]).includes(value)
}

export function providerName(id: ProviderId): string {
  return id === 'ollama' ? 'Ollama' : SERVICES[id].name
}
