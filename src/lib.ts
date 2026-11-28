import type { ItemSize, LineItem } from '../shared/types'

/** Ana süreçteki değerlerle aynı olmalı (electron/settings.ts → itemHeight). */
export function itemHeight(size: ItemSize) {
  return size === 'small' ? 104 : size === 'large' ? 196 : 144
}

export const ROPE_Y = 20
export const ROPE_SAG = 14

/** İp ikinci dereceden bir eğri: uçlarda ROPE_Y, ortada ROPE_Y + sarkma. */
export function ropeY(x: number, width: number) {
  if (width <= 0) return ROPE_Y
  const t = Math.min(1, Math.max(0, x / width))
  const sag = Math.min(ROPE_SAG, width / 90)
  return ROPE_Y + 4 * sag * t * (1 - t)
}

export function hashOf(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Her öğe biraz farklı açıyla asılı dursun. */
export function tiltOf(id: string) {
  return ((hashOf(id) % 1000) / 1000 - 0.5) * 4.4
}

export const PIN_COLORS = [
  { a: '#e2be8c', b: '#c49762' }, // ahşap
  { a: '#a8dcc4', b: '#77b99c' }, // nane
  { a: '#f6ab9b', b: '#de7f6c' }, // mercan
  { a: '#a9cdf2', b: '#76a6d8' }, // gök
  { a: '#f6da8a', b: '#dcb553' }, // tereyağı
  { a: '#cdbdf0', b: '#a28dd6' }, // leylak
]

export function pinColorOf(id: string) {
  return PIN_COLORS[hashOf(id + 'pin') % PIN_COLORS.length]
}

export function cardWidth(it: LineItem, h: number) {
  if (it.kind === 'image' || it.kind === 'video') {
    const aspect = it.width && it.height ? it.width / it.height : 16 / 10
    return Math.round(Math.min(h * 1.9, Math.max(h * 0.62, h * aspect)))
  }
  if (it.kind === 'link') return Math.round(h * 1.28)
  return Math.round(h * 1.06)
}

export function linkParts(raw: string) {
  const text = raw.trim()
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
    const host = u.hostname.replace(/^www\./, '')
    const rest = decodeURIComponent(u.pathname + u.search).replace(/\/$/, '')
    return { host, rest: rest || '/' }
  } catch {
    return { host: text, rest: '' }
  }
}

export function timeAgo(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 45) return 'az önce'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} dk önce`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} sa önce`
  const d = Math.round(h / 24)
  if (d === 1) return 'dün'
  if (d < 30) return `${d} gün önce`
  return new Date(ts).toLocaleDateString('tr-TR')
}

export function kindLabel(it: LineItem) {
  switch (it.kind) {
    case 'image':
      return it.name ? 'Ekran görüntüsü' : 'Görsel'
    case 'video':
      return 'Ekran kaydı'
    case 'link':
      return 'Bağlantı'
    case 'text':
      return 'Metin'
  }
}

const norm = (s: string) => s.toLocaleLowerCase('tr-TR')

export function matches(it: LineItem, query: string) {
  const q = norm(query.trim())
  if (!q) return true
  const hay = norm([it.text, it.ocrText, it.name, kindLabel(it)].filter(Boolean).join('\n'))
  return q.split(/\s+/).every((part) => hay.includes(part))
}
