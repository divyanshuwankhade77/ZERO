/// <reference types="vite/client" />
import type { ZeroApi } from '@shared/types'

declare global {
  interface Window {
    zero: ZeroApi
  }
}

export {}
