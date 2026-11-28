// QR okuma (jsQR, Apache-2.0). Hem ipte hem araçlar sayfasında kullanılır.
import jsQR from 'jsqr'

/** Görseldeki QR kodu okur; büyük görsellerde küçültülmüş hâlini de dener. */
export async function decodeQr(src: string): Promise<string | null> {
  const img = new Image()
  // mandal:// başka köken sayılır; CORS ile yüklenmezse tuval "kirlenir" ve okunamaz.
  img.crossOrigin = 'anonymous'
  img.src = src
  await img.decode()
  for (const max of [Infinity, 1600, 900, 500]) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    if (max !== Infinity && s === 1) continue
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * s)
    c.height = Math.round(img.naturalHeight * s)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const data = ctx.getImageData(0, 0, c.width, c.height)
    const r = jsQR(data.data, c.width, c.height, { inversionAttempts: 'attemptBoth' })
    if (r?.data) return r.data
  }
  return null
}
