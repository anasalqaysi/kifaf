// Web Audio API chime synthesizer - 100% offline, zero external dependencies
import { DEFAULT_ORDER_CHIME, getChimePreset } from './chimePresets.js'

let audioCtx = null
let selectedChime = DEFAULT_ORDER_CHIME
let lastOrderChimeTime = -Infinity

export function getOrderChime() {
  try { return getChimePreset(localStorage.getItem('kifaf.order_chime') || selectedChime).id } catch { return selectedChime }
}

export function setOrderChime(id) {
  selectedChime = getChimePreset(id).id
  try { localStorage.setItem('kifaf.order_chime', selectedChime) } catch {}
  return selectedChime
}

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

function playTone(ctx, { freq, time, duration, gain: peakGain, type = 'sine' }, now) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const start = now + time
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(peakGain, start + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(start)
  osc.stop(start + duration + 0.05)
  osc.onended = () => { osc.disconnect(); gain.disconnect() }
}

export function playOrderChime(id = getOrderChime(), { preview = false } = {}) {
  try {
    let muted = false
    try { muted = localStorage.getItem('kifaf.admin_sound') === 'false' } catch {}
    if (!preview && muted) return false
    const ctx = getAudioContext()
    if (!ctx) return false
    const now = ctx.currentTime
    // Realtime and polling can report the same arrival together.
    if (!preview && now - lastOrderChimeTime < 1.3) return false
    if (!preview) lastOrderChimeTime = now
    getChimePreset(id).notes.forEach((note) => {
      playTone(ctx, note, now)
      note.partials?.forEach(([ratio, volume]) => playTone(ctx, {
        ...note, freq: note.freq * ratio, gain: note.gain * volume, duration: note.duration * 0.65,
      }, now))
    })
    return true
  } catch (err) {
    try {
      if (import.meta?.env?.DEV) console.warn('Audio playback error:', err)
    } catch {}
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

    notes.forEach((note) => playTone(ctx, note, now))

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
