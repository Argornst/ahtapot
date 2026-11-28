import { app } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'

/**
 * Ekran görüntülerindeki yazıları Windows'un yerleşik OCR motoruyla (Windows.Media.Ocr)
 * okur. Her görsel sırayla, arka planda ve gizli bir PowerShell sürecinde işlenir.
 */
export class OcrQueue {
  private queue: { id: string; file: string }[] = []
  private running = false
  private broken = false

  constructor(private onResult: (id: string, text: string | null) => void) {}

  private scriptPath() {
    const packed = path.join(process.resourcesPath ?? '', 'ocr.ps1')
    if (app.isPackaged && fs.existsSync(packed)) return packed
    return path.join(app.getAppPath(), 'resources', 'ocr.ps1')
  }

  add(id: string, file: string) {
    if (process.platform !== 'win32' || this.broken) return
    if (this.queue.some((q) => q.id === id)) return
    this.queue.push({ id, file })
    void this.next()
  }

  clear() {
    this.queue = []
  }

  private async next() {
    if (this.running) return
    const job = this.queue.shift()
    if (!job) return
    this.running = true
    try {
      const text = await this.run(job.file)
      this.onResult(job.id, text)
    } finally {
      this.running = false
      void this.next()
    }
  }

  private run(file: string): Promise<string | null> {
    return new Promise((resolve) => {
      let out = ''
      let done = false
      const finish = (v: string | null) => {
        if (done) return
        done = true
        resolve(v)
      }
      try {
        const ps = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath(), '-Path', file],
          { windowsHide: true },
        )
        const timer = setTimeout(() => {
          ps.kill()
          finish(null)
        }, 30000)
        ps.stdout.setEncoding('utf8')
        ps.stdout.on('data', (d: string) => (out += d))
        ps.on('error', () => {
          // PowerShell hiç çalıştırılamıyorsa bir daha denemeyelim.
          this.broken = true
          clearTimeout(timer)
          finish(null)
        })
        ps.on('close', (code) => {
          clearTimeout(timer)
          const text = out.replace(/^﻿/, '').trim()
          finish(code === 0 && text ? text : null)
        })
      } catch {
        this.broken = true
        finish(null)
      }
    })
  }
}
