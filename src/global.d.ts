import type { MandalApi } from '../shared/types'

declare global {
  interface Window {
    mandal: MandalApi
  }
}

export {}
