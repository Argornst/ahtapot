// Geçmiş: dosya araçlarıyla ve çarklarla yapılan işlerin kaydı (son 300 iş).
import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { HistoryEntry } from '../shared/types'

const MAX = 300

export class History {
  private file = path.join(app.getPath('userData'), 'history.json')
  private entries: HistoryEntry[] = []
  onChange: () => void = () => {}

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (Array.isArray(raw)) this.entries = raw.filter((e) => e && typeof e.id === 'string')
    } catch {
      this.entries = []
    }
  }

  private save() {
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.entries))
    } catch {
      /* yazılamadı; bir sonraki kayıtta yeniden denenir */
    }
    this.onChange()
  }

  add(e: Omit<HistoryEntry, 'id' | 'time'>) {
    const clean = (a: unknown) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, 200) : [])
    this.entries.unshift({
      id: crypto.randomUUID(),
      time: Date.now(),
      tool: String(e.tool).slice(0, 40),
      label: String(e.label).slice(0, 120),
      source: e.source === 'wheel' ? 'wheel' : 'tools',
      inputs: clean(e.inputs),
      outputs: clean(e.outputs),
    })
    this.entries.length = Math.min(this.entries.length, MAX)
    this.save()
  }

  /** Çıktıların hâlâ yerinde olup olmadığıyla birlikte */
  list(): (HistoryEntry & { missing: boolean })[] {
    return this.entries.map((e) => ({ ...e, missing: e.outputs.length > 0 && !e.outputs.some((o) => fs.existsSync(o)) }))
  }

  remove(ids: string[]) {
    this.entries = this.entries.filter((e) => !ids.includes(e.id))
    this.save()
  }

  clear() {
    this.entries = []
    this.save()
  }
}
