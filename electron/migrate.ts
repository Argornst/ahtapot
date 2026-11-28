import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

/** Uygulamanın eski adları, en yeniden eskiye */
const OLD_NAMES = ['Hezarfen', 'Mandal']
const NEW_NAME = 'Ahtapot'

/**
 * Uygulamanın adı önce "Mandal", sonra "Hezarfen" idi. İlk açılışta eski ayarları, ipteki öğeleri,
 * geçmişi, Belgeler'deki klasörü ve indirilmiş FFmpeg'i yeni ada taşır. Bir kez çalışır.
 * Dönüş: taşınan eski ad (taşıma yapılmadıysa null).
 */
export function migrateFromOldNames(): string | null {
  try {
    const newDir = app.getPath('userData')
    if (fs.existsSync(path.join(newDir, 'settings.json'))) return null
    const oldName = OLD_NAMES.find((n) => fs.existsSync(path.join(app.getPath('appData'), n, 'settings.json')))
    if (!oldName) return null
    const oldDir = path.join(app.getPath('appData'), oldName)
    if (path.resolve(newDir).toLowerCase() === path.resolve(oldDir).toLowerCase()) return null

    fs.mkdirSync(newDir, { recursive: true })
    const settings = JSON.parse(fs.readFileSync(path.join(oldDir, 'settings.json'), 'utf8')) as Record<string, unknown>
    const replacements: [string, string][] = []

    // İpteki öğeler (küçük resimler, panodan gelen görseller, kayıt dosyası)
    const oldIp = path.join(oldDir, 'ip')
    const newIp = path.join(newDir, 'ip')
    if (fs.existsSync(oldIp) && !fs.existsSync(newIp)) {
      moveDir(oldIp, newIp)
      replacements.push([oldIp, newIp])
    }
    // Geçmiş
    const oldHistory = path.join(oldDir, 'history.json')
    if (fs.existsSync(oldHistory)) fs.copyFileSync(oldHistory, path.join(newDir, 'history.json'))

    // Belgeler\<eski ad> → Belgeler\Ahtapot (ekran görüntüleri ve araç çıktıları)
    const docs = app.getPath('documents')
    const newDocs = path.join(docs, NEW_NAME)
    for (const n of OLD_NAMES) {
      const oldDocs = path.join(docs, n)
      if (!fs.existsSync(oldDocs) || fs.existsSync(newDocs)) continue
      moveDir(oldDocs, newDocs)
      replacements.push([oldDocs, newDocs])
      break
    }
    // Ayarlarda eski klasör açıkça yazılıysa onu da yeni yere çevir
    for (const key of ['captureFolder', 'toolsOutputFolder']) {
      const v = settings[key]
      if (typeof v !== 'string') continue
      for (const [from, to] of replacements) if (v.toLowerCase().startsWith(from.toLowerCase())) settings[key] = to + v.slice(from.length)
    }

    // items.json içindeki dosya yollarını güncelle
    const index = path.join(newIp, 'items.json')
    if (replacements.length && fs.existsSync(index)) {
      const items = JSON.parse(fs.readFileSync(index, 'utf8')) as Record<string, unknown>[]
      for (const it of items) {
        for (const key of ['file', 'thumb']) {
          const v = it[key]
          if (typeof v !== 'string') continue
          for (const [from, to] of replacements) {
            if (v.toLowerCase().startsWith(from.toLowerCase())) {
              it[key] = to + v.slice(from.length)
              break
            }
          }
        }
      }
      fs.writeFileSync(index, JSON.stringify(items))
    }

    // İndirilmiş FFmpeg (%LOCALAPPDATA%\<eski ad>\tools) yeniden indirilmesin
    const local = process.env.LOCALAPPDATA
    if (local) {
      const oldTools = path.join(local, oldName, 'tools')
      const newTools = path.join(local, NEW_NAME, 'tools')
      if (fs.existsSync(oldTools) && !fs.existsSync(newTools)) {
        fs.mkdirSync(path.dirname(newTools), { recursive: true })
        moveDir(oldTools, newTools)
      }
    }

    fs.writeFileSync(path.join(newDir, 'settings.json'), JSON.stringify(settings, null, 2))
    return oldName
  } catch (err) {
    console.warn('Eski veriler taşınamadı', err)
    return null
  }
}

/** Aynı diskteyse taşır, değilse kopyalayıp eskisini bırakır. */
function moveDir(from: string, to: string) {
  try {
    fs.renameSync(from, to)
  } catch {
    fs.cpSync(from, to, { recursive: true })
  }
}

/** Eski sürüm Windows açılışında başlıyorsa yenisi de başlasın. */
export function oldLoginItemWasOn(): boolean {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return false
  const candidates = OLD_NAMES.flatMap((n) => [
    path.join(process.env.LOCALAPPDATA!, 'Programs', n.toLowerCase(), `${n}.exe`),
    path.join(process.env.LOCALAPPDATA!, 'Programs', n, `${n}.exe`),
  ])
  return candidates.some((p) => {
    try {
      return app.getLoginItemSettings({ path: p, args: ['--hidden'] }).openAtLogin || app.getLoginItemSettings({ path: p }).openAtLogin
    } catch {
      return false
    }
  })
}
