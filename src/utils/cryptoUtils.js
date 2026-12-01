/**
 * Cryptographic helpers for password hashing and CSPRNG token generation using Web Crypto API.
 * Uses PBKDF2-HMAC-SHA256 (100,000 iterations) with a random 16-byte per-record salt,
 * retaining backwards compatibility for legacy v2 PBKDF2, single-round SHA-256, and plaintext records.
 */

const PBKDF2_ITERATIONS = 100000
const PBKDF2_PREFIX = 'pbkdf2:'
const STATIC_SALT_PREFIX = 'kifaf_pwd_salt_'

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex) {
  if (!hex || typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null
  }
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function timingSafeEqualStr(a, b) {
  const strA = String(a)
  const strB = String(b)
  const len = Math.max(strA.length, strB.length)
  let diff = strA.length ^ strB.length
  for (let i = 0; i < len; i++) {
    diff |= (strA.charCodeAt(i % strA.length) || 0) ^ (strB.charCodeAt(i % strB.length) || 0)
  }
  return diff === 0 && strA.length === strB.length
}

export function isCurrentPasswordHash(storedHash) {
  return String(storedHash || '').startsWith(PBKDF2_PREFIX)
}

export function isHashedPassword(storedHash) {
  const s = String(storedHash || '')
  return s.startsWith(PBKDF2_PREFIX) || s.startsWith('sha256:')
}

export function generateSecureId(length = 16) {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

export function generateSecurePin() {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return String(100000 + (buf[0] % 900000))
}

async function derivePbkdf2Hex(normalized, saltBytes) {
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(normalized),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  )
  return bytesToHex(new Uint8Array(derivedBits))
}

async function legacyPbkdf2Hash(normalized, userSalt = '') {
  const encoder = new TextEncoder()
  const saltBytes = encoder.encode(`${STATIC_SALT_PREFIX}v2:${String(userSalt).trim()}`)
  return 'sha256:' + (await derivePbkdf2Hex(normalized, saltBytes))
}

async function legacySha256Hash(normalized) {
  const encoder = new TextEncoder()
  const data = encoder.encode(`${STATIC_SALT_PREFIX}${normalized}`)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  return 'sha256:' + bytesToHex(new Uint8Array(hashBuffer))
}

export async function hashPassword(plainText, _userSalt = '') {
  if (!plainText) return ''
  const normalized = String(plainText).trim()
  if (!normalized) return ''
  const saltBytes = new Uint8Array(16)
  crypto.getRandomValues(saltBytes)
  const derivedHex = await derivePbkdf2Hex(normalized, saltBytes)
  return `${PBKDF2_PREFIX}${bytesToHex(saltBytes)}:${derivedHex}`
}

export async function verifyPassword(inputPassword, storedHashOrPlain, userSalt = '') {
  if (!inputPassword || !storedHashOrPlain) return false
  const normalizedInput = String(inputPassword).trim()
  const storedStr = String(storedHashOrPlain).trim()
  if (!normalizedInput || !storedStr) return false

  if (storedStr.startsWith(PBKDF2_PREFIX)) {
    const parts = storedStr.split(':')
    if (parts.length !== 3) return false
    const saltBytes = hexToBytes(parts[1])
    if (!saltBytes || saltBytes.length < 8 || !parts[2]) return false
    const candidateHex = await derivePbkdf2Hex(normalizedInput, saltBytes)
    return timingSafeEqualStr(candidateHex, parts[2])
  }

  if (!storedStr.startsWith('sha256:')) {
    // Backwards compatibility for legacy plaintext records before automatic upgrade on login
    return timingSafeEqualStr(normalizedInput, storedStr)
  }

  if (userSalt) {
    const saltedCandidate = await legacyPbkdf2Hash(normalizedInput, userSalt)
    if (timingSafeEqualStr(saltedCandidate, storedStr)) return true
  }

  const pbkdf2Candidate = await legacyPbkdf2Hash(normalizedInput, '')
  if (timingSafeEqualStr(pbkdf2Candidate, storedStr)) return true

  // Fallback for legacy single-round sha256: records so existing accounts can log in and upgrade
  const legacyCandidate = await legacySha256Hash(normalizedInput)
  return timingSafeEqualStr(legacyCandidate, storedStr)
}
