// Web Audio API chime synthesizer - 100% offline, zero external dependencies
let audioCtx = null

function getAudioContext() {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (AudioContextClass) {
      audioCtx = new AudioContextClass()
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

/**
 * تشغيل جرس تنبيه راقي ومميز (أربع نغمات متناغمة E5 -> G#5 -> C6 -> E6)
 * صوت واضح وجذاب للمقهى يلفت انتباه الباريستا والكاشير فوراً
 */
export function playOrderChime() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return false

    const now = ctx.currentTime

    // نغمات جرس واضحة وفاخرة
    const notes = [
      { freq: 659.25, time: 0.00, duration: 0.35, gain: 0.28 }, // E5
      { freq: 830.61, time: 0.12, duration: 0.40, gain: 0.30 }, // G#5
      { freq: 1046.5, time: 0.24, duration: 0.50, gain: 0.32 }, // C6
      { freq: 1318.5, time: 0.36, duration: 0.85, gain: 0.35 }, // E6
    ]

    notes.forEach(({ freq, time, duration, gain: peakGain }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'triangle' // نغمة رنانة ودافئة تشبه جرس الاستقبال الفاخر
      osc.frequency.setValueAtTime(freq, now + time)

      // هجوم سريع مع رنين تدريجي (Natural exponential decay)
      gain.gain.setValueAtTime(0.0001, now + time)
      gain.gain.linearRampToValueAtTime(peakGain, now + time + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + time + duration)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + time)
      osc.stop(now + time + duration + 0.05)
    })

    return true
  } catch (err) {
    console.warn('Audio playback error:', err)
    return false
  }
}

/**
 * نغمة تنبيه لطيفة ومريحة للعميل عند تحديث حالة طلبه (C5 -> E5 -> G5)
 */
export function playCustomerChime() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return false

    const now = ctx.currentTime
    const notes = [
      { freq: 523.25, time: 0.00, duration: 0.28, gain: 0.16 }, // C5
      { freq: 659.25, time: 0.11, duration: 0.35, gain: 0.18 }, // E5
      { freq: 783.99, time: 0.22, duration: 0.55, gain: 0.20 }, // G5
    ]

    notes.forEach(({ freq, time, duration, gain: peakGain }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine' // نغمة ناعمة ودافئة تناسب العميل
      osc.frequency.setValueAtTime(freq, now + time)

      gain.gain.setValueAtTime(0.0001, now + time)
      gain.gain.linearRampToValueAtTime(peakGain, now + time + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + time + duration)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + time)
      osc.stop(now + time + duration + 0.05)
    })

    return true
  } catch {
    return false
  }
}

/**
 * فك حظر الصوت في المتصفح عند أي تفاعل من المستخدم
 */
export function unlockAudio() {
  try {
    const ctx = getAudioContext()
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
  } catch {}
}
