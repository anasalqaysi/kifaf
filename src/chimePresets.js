export const ORDER_CHIMES = [
  { id: 'bell', label: 'جرس قصير', notes: [
    { freq: 1046.5, time: 0, duration: 0.9, gain: 0.24, type: 'sine', partials: [[2.76, 0.16], [5.4, 0.05]] },
  ] },
  { id: 'double', label: 'تنبيه مزدوج', notes: [
    { freq: 880, time: 0, duration: 0.48, gain: 0.24, type: 'sine', partials: [[2.76, 0.12]] },
    { freq: 880, time: 0.38, duration: 0.65, gain: 0.24, type: 'sine', partials: [[2.76, 0.12]] },
  ] },
  { id: 'soft', label: 'جرس هادئ', notes: [
    { freq: 659.25, time: 0, duration: 0.55, gain: 0.19, type: 'sine' },
    { freq: 523.25, time: 0.2, duration: 0.75, gain: 0.21, type: 'sine' },
  ] },
  { id: 'original', label: 'النغمة السابقة', notes: [
    { freq: 659.25, time: 0, duration: 0.35, gain: 0.28, type: 'triangle' },
    { freq: 830.61, time: 0.12, duration: 0.4, gain: 0.3, type: 'triangle' },
    { freq: 1046.5, time: 0.24, duration: 0.5, gain: 0.32, type: 'triangle' },
    { freq: 1318.5, time: 0.36, duration: 0.85, gain: 0.35, type: 'triangle' },
  ] },
]

export const DEFAULT_ORDER_CHIME = 'bell'
export const getChimePreset = (id) => ORDER_CHIMES.find((chime) => chime.id === id) || ORDER_CHIMES[0]
