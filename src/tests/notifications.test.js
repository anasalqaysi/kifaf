import test from 'node:test'
import assert from 'node:assert/strict'
import { safeInternalUrl } from '../utils/notifications.js'

test('safeInternalUrl only allows same-site paths for notification links', () => {
  assert.equal(safeInternalUrl('/order/abc123'), '/order/abc123')
  assert.equal(safeInternalUrl('/account#orders'), '/account#orders')
  assert.equal(safeInternalUrl('https://evil.example'), '/')
  assert.equal(safeInternalUrl('//evil.example'), '/')
  assert.equal(safeInternalUrl('javascript:alert(1)'), '/')
  assert.equal(safeInternalUrl('/\\evil.example'), '/')
  assert.equal(safeInternalUrl(undefined), '/')
})
