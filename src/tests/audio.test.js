import test from 'node:test'
import assert from 'node:assert/strict'
import { getOrderChime, setOrderChime, playOrderChime, playCustomerChime } from '../utils/audio.js'

function stubGlobal(t, key, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key])
}

test('chime preference persists and falls back safely when storage is unavailable', (t) => {
  const storage = new Map()
  stubGlobal(t, 'localStorage', { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) })
  assert.equal(getOrderChime(), 'bell')
  setOrderChime('double')
  assert.equal(storage.get('kifaf.order_chime'), 'double')
  assert.equal(getOrderChime(), 'double')
  setOrderChime('missing')
  assert.equal(getOrderChime(), 'bell')
  globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  setOrderChime('soft')
  assert.equal(getOrderChime(), 'soft')
  setOrderChime('bell')
})

test('alerts use the selected tone, honor mute, and suppress duplicate arrival sounds', (t) => {
  const storage = new Map([['kifaf.order_chime', 'double']])
  stubGlobal(t, 'localStorage', { getItem: (key) => storage.get(key) })
  const oscillators = []
  const parameter = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })
  const ctx = {
    currentTime: 10, state: 'running', destination: {},
    createOscillator() {
      const osc = { frequency: { setValueAtTime(value) { osc.freq = value } }, connect() {}, disconnect() {}, start(value) { osc.startTime = value }, stop(value) { osc.stopTime = value } }
      oscillators.push(osc)
      return osc
    },
    createGain() { return { gain: parameter(), connect() {}, disconnect() {} } },
  }
  stubGlobal(t, 'window', { AudioContext: class { constructor() { return ctx } } })
  assert.equal(playOrderChime(), true)
  assert.deepEqual(oscillators.filter((osc) => osc.freq === 880).map((osc) => osc.startTime), [10, 10.38])
  const firstCount = oscillators.length
  assert.equal(playOrderChime(), false)
  assert.equal(oscillators.length, firstCount)
  ctx.currentTime += 2
  storage.set('kifaf.admin_sound', 'false')
  assert.equal(playOrderChime(), false)
  assert.equal(oscillators.length, firstCount)
  assert.equal(playOrderChime('soft', { preview: true }), true, 'explicit preview still works while arrival alerts are muted')
  assert.equal(oscillators.at(-1).freq, 523.25)
  assert.equal(playCustomerChime(), true, 'customer status sounds remain separate from admin muting')
  storage.set('kifaf.admin_sound', 'true')
  assert.equal(playOrderChime('bell'), true, 'a preview does not suppress the next real arrival')
  assert.equal(oscillators.at(-3).freq, 1046.5)
  assert.ok(oscillators.every((osc) => osc.stopTime > osc.startTime))
})
