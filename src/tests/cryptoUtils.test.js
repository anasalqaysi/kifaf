import test from 'node:test'
import assert from 'node:assert/strict'
import { hashPassword, verifyPassword, generateSecurePin, generateSecureId } from '../utils/cryptoUtils.js'

test('hashPassword produces a sha256-prefixed deterministic hash', async () => {
  const hash1 = await hashPassword('kifafPass123')
  const hash2 = await hashPassword('kifafPass123')
  const diffHash = await hashPassword('otherPass')

  assert.ok(hash1.startsWith('sha256:'))
  assert.equal(hash1, hash2)
  assert.notEqual(hash1, diffHash)
})

test('verifyPassword verifies hashed passwords correctly', async () => {
  const hash = await hashPassword('mySecretPass')
  const valid = await verifyPassword('mySecretPass', hash)
  const invalid = await verifyPassword('wrongPass', hash)

  assert.equal(valid, true)
  assert.equal(invalid, false)
})

test('verifyPassword maintains backwards compatibility with legacy plaintext', async () => {
  const valid = await verifyPassword('legacy123', 'legacy123')
  const invalid = await verifyPassword('wrong', 'legacy123')

  assert.equal(valid, true)
  assert.equal(invalid, false)
})

test('generateSecurePin and generateSecureId produce CSPRNG values of expected format', () => {
  const pin = generateSecurePin()
  assert.match(pin, /^\d{6}$/)
  const id = generateSecureId(12)
  assert.match(id, /^[0-9a-z]{12}$/)
})

