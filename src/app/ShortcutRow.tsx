import { useCallback, useEffect, useState } from 'react'
import type { ShortcutKind } from '../../shared/types'
import { formatShortcut, shortcutFromEvent } from '../../shared/shortcuts'

export const DEFAULT_SHORTCUTS: Record<ShortcutKind, string> = {
  line: 'Control+Alt+Space',
  capture: 'Control+Alt+S',
}

function modsPreview(e: KeyboardEvent) {
  const m: string[] = []
  if (e.ctrlKey) m.push('Ctrl')
  if (e.altKey) m.push('Alt')
  if (e.shiftKey) m.push('Shift')
  if (e.metaKey) m.push('Win')
  return m.length ? `${m.join(' + ')} + …` : ''
}

/** Bir genel kısayolu gösterir; "Değiştir"e basınca yeni tuş kombinasyonunu dinler ve kaydeder. */
export function ShortcutRow({ kind, title, desc, accel, ok }: { kind: ShortcutKind; title: string; desc: string; accel: string; ok: boolean }) {
  const api = window.mandal
  const [recording, setRecording] = useState(false)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const stop = useCallback(() => {
    setRecording(false)
    setPreview('')
    api.setRecording(false)
  }, [api])

  const apply = useCallback(
    async (value: string) => {
      const res = await api.setShortcut(kind, value)
      if (res.ok) {
        setError(null)
        setSaved(true)
        setTimeout(() => setSaved(false), 1800)
        return true
      }
      setError(res.error ?? 'Kaydedilemedi.')
      return false
    },
    [api, kind],
  )

  useEffect(() => {
    if (!recording) return
    const handle = async (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.type === 'keydown' && e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        stop()
        return
      }
      // PrtSc tuşu çoğu zaman yalnızca bırakılınca haber verir.
      if (e.type === 'keyup' && e.code !== 'PrintScreen') {
        setPreview(modsPreview(e))
        return
      }
      const r = shortcutFromEvent(e)
      if ('pending' in r) return setPreview(modsPreview(e))
      if ('error' in r) return setError(r.error)
      setPreview(formatShortcut(r.accel))
      if (await apply(r.accel)) stop()
    }
    const onBlur = () => stop()
    window.addEventListener('keydown', handle, true)
    window.addEventListener('keyup', handle, true)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', handle, true)
      window.removeEventListener('keyup', handle, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [recording, apply, stop])

  const problem = error ?? (!ok && accel ? 'Bu kısayol şu an çalışmıyor: başka bir uygulama kullanıyor. Başka bir kombinasyon seç.' : null)

  return (
    <div className="row">
      <div className="row-text">
        <div className="row-title">{title}</div>
        <div className="row-desc">{desc}</div>
        {problem && <div className="sc-error">{problem}</div>}
        {saved && !problem && <div className="sc-saved">Kaydedildi</div>}
      </div>
      <div className="row-actions">
        <div className={`sc-field grid place-items-center ${recording ? 'rec' : accel ? '' : 'off'}`} aria-live="polite">
          {recording ? preview || 'Tuşlara bas…' : accel ? formatShortcut(accel) : 'Kapalı'}
        </div>
        {recording ? (
          <button className="btn" onClick={stop}>
            Vazgeç
          </button>
        ) : (
          <>
            <button
              className="btn"
              onClick={() => {
                setError(null)
                setRecording(true)
                api.setRecording(true)
              }}
            >
              Değiştir
            </button>
            {accel !== DEFAULT_SHORTCUTS[kind] ? (
              <button className="btn quiet" onClick={() => void apply(DEFAULT_SHORTCUTS[kind])} title={`Varsayılan: ${formatShortcut(DEFAULT_SHORTCUTS[kind])}`}>
                Varsayılan
              </button>
            ) : accel ? (
              <button className="btn quiet" onClick={() => void apply('')}>
                Kapat
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
