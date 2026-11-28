// Küçük, sentezlenmiş sesler (dosya gerekmez).

let ctx: AudioContext | null = null
const audio = () => {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Mandal takılma sesi: kısa, tahta gibi bir "tık". */
export function playPin() {
  try {
    const a = audio()
    const t = a.currentTime
    const len = Math.floor(a.sampleRate * 0.05)
    const buf = a.createBuffer(1, len, a.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6)
    const noise = a.createBufferSource()
    noise.buffer = buf
    const band = a.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 2300
    band.Q.value = 3
    const g = a.createGain()
    g.gain.value = 0.35
    noise.connect(band).connect(g).connect(a.destination)
    noise.start(t)

    const osc = a.createOscillator()
    const og = a.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1250, t)
    osc.frequency.exponentialRampToValueAtTime(700, t + 0.07)
    og.gain.setValueAtTime(0.0001, t)
    og.gain.exponentialRampToValueAtTime(0.09, t + 0.005)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    osc.connect(og).connect(a.destination)
    osc.start(t)
    osc.stop(t + 0.1)
  } catch {
    /* ses yoksa sorun değil */
  }
}

/** Kopyalandı sesi: yumuşak iki notalı bir "bip". */
export function playCopy() {
  try {
    const a = audio()
    const t = a.currentTime
    for (const [i, f] of [880, 1320].entries()) {
      const osc = a.createOscillator()
      const g = a.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      const s = t + i * 0.07
      g.gain.setValueAtTime(0.0001, s)
      g.gain.exponentialRampToValueAtTime(0.06, s + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16)
      osc.connect(g).connect(a.destination)
      osc.start(s)
      osc.stop(s + 0.18)
    }
  } catch {
    /* yoksay */
  }
}
