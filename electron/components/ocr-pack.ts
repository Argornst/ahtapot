// Türkçe yazı tanıma (OCR) paketi. Ekran görüntüsündeki yazıları Windows'un kendi OCR motoru okur; Türkçe harfler
// için Windows'un "Language.OCR~~~tr-TR" bileşeni gerekir. Kurulum Windows Update'ten yapılır ve yönetici izni ister.
import type { ComponentStatus } from '../../shared/components'
import { ps } from './libreoffice'

const CAPABILITY = 'Language.OCR~~~tr-TR~0.0.1.0'

export class OcrPackManager {
  private langs: string[] | null = null
  private checking: Promise<void> | null = null
  private busy = false
  private error: string | undefined
  onChange: () => void = () => {}

  private get supported() {
    return process.platform === 'win32'
  }

  installed() {
    return !!this.langs?.some((l) => /^tr(-|$)/i.test(l))
  }

  status(): ComponentStatus {
    if (this.supported && !this.langs && !this.checking) void this.refresh()
    return {
      id: 'ocr',
      installed: this.installed(),
      version: this.langs?.length ? `Yüklü diller: ${this.langs.join(', ')}` : undefined,
      busy: this.busy,
      phase: this.busy ? 'Windows Update’ten kuruluyor' : undefined,
      error: this.error,
      supported: this.supported,
      unknown: this.supported && !this.langs,
      system: true,
    }
  }

  /** Windows OCR motorunun tanıdığı diller */
  refresh(): Promise<void> {
    if (!this.supported) return Promise.resolve()
    this.checking ??= (async () => {
      try {
        const r = await ps(
          `Add-Type -AssemblyName System.Runtime.WindowsRuntime; ` +
            `$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]; ` +
            `[Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag }`,
          30_000,
        )
        this.langs = r.out
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      } catch {
        this.langs = []
      } finally {
        this.checking = null
        this.onChange()
      }
    })()
    return this.checking
  }

  async install(): Promise<void> {
    if (!this.supported) throw new Error('Yalnızca Windows için')
    if (this.busy) return
    this.busy = true
    this.error = undefined
    this.onChange()
    try {
      // Yönetici olarak çalışan ikinci bir PowerShell bileşeni ekler; kullanıcı UAC penceresinde izin verir.
      const inner = Buffer.from(`Add-WindowsCapability -Online -Name '${CAPABILITY}' | Out-Null`, 'utf16le').toString('base64')
      const r = await ps(
        `try { $p = Start-Process -FilePath powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden ` +
          `-ArgumentList @('-NoProfile','-NonInteractive','-EncodedCommand','${inner}'); $p.ExitCode } catch { 'iptal' }`,
          20 * 60_000,
      )
      const out = r.out.trim()
      if (out.endsWith('iptal')) throw new Error('Yönetici izni verilmedi; paket kurulmadı.')
      await this.refresh()
      if (!this.installed()) throw new Error('Paket kurulamadı. Windows Update’e erişim olduğundan emin olup tekrar dene.')
    } catch (e) {
      this.error = (e as Error).message
      throw e
    } finally {
      this.busy = false
      this.onChange()
    }
  }
}
