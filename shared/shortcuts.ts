// Kısayol (Electron "accelerator") yardımcıları: hem ana süreç hem arayüz kullanır.

const LABELS: Record<string, string> = {
  Control: 'Ctrl',
  CommandOrControl: 'Ctrl',
  Super: 'Win',
  Meta: 'Win',
  Space: 'Boşluk',
  PrintScreen: 'PrtSc',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
  Delete: 'Del',
  Insert: 'Ins',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
}

/** "Control+Alt+Space" → "Ctrl + Alt + Boşluk" */
export function formatShortcut(accel: string): string {
  if (!accel) return 'Kapalı'
  return accel
    .split('+')
    .map((p) => LABELS[p] ?? (p.startsWith('num') ? `Num ${p.slice(3)}` : p))
    .join(' + ')
}

const SPECIAL: Record<string, string> = {
  Space: 'Space',
  PrintScreen: 'PrintScreen',
  Insert: 'Insert',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Pause: 'Pause',
}

/** Fiziksel tuş kodundan (KeyboardEvent.code) Electron tuş adı. Desteklenmeyen tuşlar için null. */
export function keyFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code
  if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`
  return SPECIAL[code] ?? null
}

export interface KeyLike {
  code: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

export type ShortcutParse = { accel: string } | { error: string } | { pending: true }

/**
 * Basılan tuşlardan kısayol üretir.
 * - Yalnızca Ctrl/Alt/Shift/Win basılıysa henüz tamamlanmamıştır.
 * - Harf, rakam, Boşluk gibi tuşlar Ctrl, Alt ya da Win olmadan kullanılamaz (yazı yazmayı bozar).
 * - F tuşları ve PrtSc tek başına da kullanılabilir.
 */
export function shortcutFromEvent(e: KeyLike): ShortcutParse {
  if (/^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/.test(e.code)) return { pending: true }
  const key = keyFromCode(e.code)
  if (!key) return { error: 'Bu tuş kullanılamıyor. Harf, rakam, F tuşu ya da PrtSc dene.' }
  const mods: string[] = []
  if (e.ctrlKey) mods.push('Control')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  if (e.metaKey) mods.push('Super')
  const standalone = /^F\d+$/.test(key) || key === 'PrintScreen' || key === 'Pause'
  const strong = e.ctrlKey || e.altKey || e.metaKey
  if (!standalone && !strong) return { error: 'Ctrl, Alt ya da Win tuşlarından en az biriyle birlikte bas.' }
  return { accel: [...mods, key].join('+') }
}
