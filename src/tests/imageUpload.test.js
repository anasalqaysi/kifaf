import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeProductImages } from '../utils/imageUpload.js'

test('normalizeProductImages deduplicates images and sets primary img to first entry', () => {
  const res = normalizeProductImages({
    images: [' https://a.com/1.webp ', 'https://a.com/2.webp', 'https://a.com/1.webp', '', null],
    img: 'https://a.com/old.webp',
  })
  assert.deepEqual(res.images, ['https://a.com/1.webp', 'https://a.com/2.webp'])
  assert.equal(res.img, 'https://a.com/1.webp')
})

test('normalizeProductImages falls back to legacy img when images array is empty', () => {
  const res = normalizeProductImages({ img: 'https://a.com/legacy.jpg', images: [] })
  assert.deepEqual(res.images, ['https://a.com/legacy.jpg'])
  assert.equal(res.img, 'https://a.com/legacy.jpg')
})

test('normalizeProductImages returns empty array and empty string when no images exist', () => {
  const res = normalizeProductImages({})
  assert.deepEqual(res.images, [])
  assert.equal(res.img, '')
})
