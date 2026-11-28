// Bileşenler: FFmpeg, LibreOffice ve Türkçe OCR paketinin durumunu tek yerden verir, kurar, kaldırır.
import { COMPONENTS, type ComponentId, type ComponentStatus } from '../../shared/components'
import type { ToolRunner } from '../tools'
import { OcrPackManager } from './ocr-pack'

export class Components {
  readonly ocr = new OcrPackManager()
  onChange: (list: ComponentStatus[]) => void = () => {}

  constructor(private tools: ToolRunner) {
    tools.office.onChange = () => this.emit()
    this.ocr.onChange = () => this.emit()
  }

  private ffmpeg(): ComponentStatus {
    const f = this.tools.ffmpeg.status()
    const busy = f.downloading !== undefined
    return {
      id: 'ffmpeg',
      installed: f.installed,
      version: f.version,
      busy,
      progress: f.downloading,
      phase: busy ? ((f.downloading ?? 0) >= 0.98 ? 'Açılıyor' : 'İndiriliyor') : undefined,
      error: f.error,
      supported: process.platform === 'win32' || f.installed,
      removable: f.installed && !process.env.AHTAPOT_FFMPEG_DIR,
    }
  }

  list(): ComponentStatus[] {
    return COMPONENTS.map((c) => (c.id === 'ffmpeg' ? this.ffmpeg() : c.id === 'libreoffice' ? this.tools.office.status() : this.ocr.status()))
  }

  emit() {
    this.onChange(this.list())
  }

  async install(id: ComponentId): Promise<{ ok: boolean; error?: string }> {
    try {
      if (id === 'ffmpeg') await this.tools.ffmpeg.install()
      else if (id === 'libreoffice') await this.tools.office.install()
      else await this.ocr.install()
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    } finally {
      this.emit()
    }
  }

  remove(id: ComponentId) {
    if (id === 'ffmpeg') this.tools.ffmpeg.remove()
    else if (id === 'libreoffice') this.tools.office.remove()
    this.emit()
  }

  async refresh(): Promise<ComponentStatus[]> {
    await this.ocr.refresh()
    return this.list()
  }
}
