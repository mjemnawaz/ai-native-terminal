import type { AlertKind } from '@shared/alerts'

let ctx: AudioContext | null = null

/** Notes (Hz) per alert: rising "hey, over here" for waiting, a resolved two-note chime for done. */
const NOTES: Record<AlertKind, number[]> = {
  waiting: [659.25, 880], // E5 -> A5
  done: [783.99, 1046.5] // G5 -> C6
}

/** Play a short synthesized chime (no audio files to ship). `soft` is for when you're already looking. */
export function playChime(kind: AlertKind, volume: 'soft' | 'normal'): void {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const peak = volume === 'soft' ? 0.04 : 0.14
    const start = ctx.currentTime
    NOTES[kind].forEach((freq, i) => {
      const t = start + i * 0.13
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(t)
      osc.stop(t + 0.4)
    })
  } catch {
    // Audio is a nicety; never let it break the app.
  }
}
