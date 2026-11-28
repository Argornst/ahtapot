import { globalShortcut } from 'electron'
import type { ShortcutKind, ShortcutState } from '../shared/types'
import { formatShortcut } from '../shared/shortcuts'
import { getSettings, updateSettings } from './settings'

/**
 * Genel (sistem çapında) kısayolları yönetir: ipi göster/gizle ve ekran görüntüsü al.
 */
export class Shortcuts {
  private status = { line: true, capture: true }
  private recording = false

  constructor(
    private actions: {
      toggleLine(): void
      capture(): void
      onConflict(kind: ShortcutKind, accel: string): void
      onChange(): void
    },
  ) {}

  state(): ShortcutState {
    const s = getSettings()
    return { line: s.shortcut, capture: s.captureShortcut, lineOk: this.status.line, captureOk: this.status.capture }
  }

  isOk(kind: ShortcutKind) {
    return this.status[kind]
  }

  /** Ayarlardaki kısayolları kaydeder. notify=true ise çakışmada bildirim gösterir. */
  register(notify = false) {
    globalShortcut.unregisterAll()
    if (this.recording) return
    const s = getSettings()
    this.status.line = this.tryRegister(s.shortcut, () => this.actions.toggleLine())
    this.status.capture = this.tryRegister(s.captureShortcut, () => this.actions.capture())
    if (notify) {
      if (!this.status.line) this.actions.onConflict('line', s.shortcut)
      if (!this.status.capture) this.actions.onConflict('capture', s.captureShortcut)
    }
    this.actions.onChange()
  }

  /** Kısayol değiştirilirken tuşlar dinlenir; o sırada mevcut kısayollar çalışmasın. */
  setRecording(on: boolean) {
    this.recording = on
    this.register()
  }

  /** Yeni kısayolu dener; çalışıyorsa kaydeder. */
  set(kind: ShortcutKind, accel: string): { ok: boolean; error?: string } {
    const s = getSettings()
    const other = kind === 'line' ? s.captureShortcut : s.shortcut
    if (accel && accel === other) return { ok: false, error: 'İki kısayol aynı olamaz.' }
    if (accel) {
      globalShortcut.unregisterAll()
      let ok = false
      try {
        ok = globalShortcut.register(accel, () => {})
      } catch {
        ok = false
      }
      globalShortcut.unregisterAll()
      if (!ok) {
        this.register()
        return { ok: false, error: `${formatShortcut(accel)} başka bir uygulama ya da Windows tarafından kullanılıyor. Başka bir kombinasyon dene.` }
      }
    }
    updateSettings(kind === 'line' ? { shortcut: accel } : { captureShortcut: accel })
    this.register()
    return { ok: true }
  }

  private tryRegister(accel: string, fn: () => void) {
    if (!accel) return true
    try {
      return globalShortcut.register(accel, fn)
    } catch {
      return false
    }
  }
}
