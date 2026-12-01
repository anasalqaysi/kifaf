import test from 'node:test'
import assert from 'node:assert/strict'
import {
  hashPassword,
  verifyPassword,
  isCurrentPasswordHash,
  isHashedPassword,
  generateSecurePin,
  generateSecureId,
} from '../utils/cryptoUtils.js'
import { computeSessionProof, maskEmail } from '../store/helpers.js'

test('hashPassword produces a random-salted pbkdf2 hash on every call', async () => {
  const hash1 = await hashPassword('kifafPass123')
  const hash2 = await hashPassword('kifafPass123')
  const diffHash = await hashPassword('otherPass')

  assert.ok(hash1.startsWith('pbkdf2:'))
  assert.equal(hash1.split(':').length, 3)
  assert.notEqual(hash1, hash2)
  assert.notEqual(hash1, diffHash)
  assert.equal(isCurrentPasswordHash(hash1), true)
  assert.equal(isHashedPassword(hash1), true)
})

test('verifyPassword verifies random-salted pbkdf2 hashes correctly', async () => {
  const hash = await hashPassword('mySecretPass')
  const valid = await verifyPassword('mySecretPass', hash)
  const invalid = await verifyPassword('wrongPass', hash)

  assert.equal(valid, true)
  assert.equal(invalid, false)
})

test('verifyPassword maintains backwards compatibility with legacy single-round sha256 and plaintext', async () => {
  const encoder = new TextEncoder()
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode('kifaf_pwd_salt_legacyShaPass'))
  const legacySingleRound = 'sha256:' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')

  assert.equal(await verifyPassword('legacyShaPass', legacySingleRound), true)
  assert.equal(await verifyPassword('wrong', legacySingleRound), false)
  assert.equal(isCurrentPasswordHash(legacySingleRound), false)
  assert.equal(isHashedPassword(legacySingleRound), true)

  const validPlain = await verifyPassword('legacy123', 'legacy123')
  const invalidPlain = await verifyPassword('wrong', 'legacy123')
  assert.equal(validPlain, true)
  assert.equal(invalidPlain, false)
})

test('computeSessionProof supports pbkdf2 and legacy sha256 hashes and changes when password changes', async () => {
  const hash1 = await hashPassword('firstPass')
  const hash2 = await hashPassword('secondPass')
  const proof1 = computeSessionProof({ id: 'u1', pass: hash1 })
  const proof2 = computeSessionProof({ id: 'u1', pass: hash2 })
  const legacyProof = computeSessionProof({ id: 'u1', pass: 'sha256:' + 'a'.repeat(64) })

  assert.ok(proof1.startsWith('u1:'))
  assert.notEqual(proof1, proof2)
  assert.equal(legacyProof, `u1:${'a'.repeat(32)}`)
  assert.equal(computeSessionProof({ id: 'u1', pass: '' }), '')
  assert.equal(computeSessionProof({ id: 'u1', pass: '', userId: 'auth-uuid-1' }), 'u1:auth:auth-uuid-1')
})

test('maskEmail hides local part without exposing full email address', () => {
  assert.equal(maskEmail('anas@example.com'), 'an***@example.com')
  assert.equal(maskEmail('a@example.com'), 'a***@example.com')
  assert.equal(maskEmail('not-an-email'), '***')
})

test('generateSecurePin and generateSecureId produce CSPRNG values of expected format', () => {
  const pin = generateSecurePin()
  assert.match(pin, /^\d{6}$/)
  const id = generateSecureId(12)
  assert.match(id, /^[0-9a-z]{12}$/)
})

