import fs from 'fs'
import path from 'path'
import sharp from 'sharp'

async function makeIco() {
  const publicDir = path.resolve('public')
  const iconPng32 = await sharp(path.join(publicDir, 'favicon.png')).resize(32, 32).png().toBuffer()
  const iconPng48 = await sharp(path.join(publicDir, 'favicon.png')).resize(48, 48).png().toBuffer()

  const images = [
    { width: 32, height: 32, buffer: iconPng32 },
    { width: 48, height: 48, buffer: iconPng48 },
  ]

  const count = images.length
  // Header: 6 bytes
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // Reserved
  header.writeUInt16LE(1, 2) // Type: ICO
  header.writeUInt16LE(count, 4) // Count

  let offset = 6 + (16 * count)
  const entries = []

  for (const img of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(img.width, 0)
    entry.writeUInt8(img.height, 1)
    entry.writeUInt8(0, 2) // Palette
    entry.writeUInt8(0, 3) // Reserved
    entry.writeUInt16LE(1, 4) // Planes
    entry.writeUInt16LE(32, 6) // Bits per pixel
    entry.writeUInt32LE(img.buffer.length, 8) // Size
    entry.writeUInt32LE(offset, 12) // Offset
    entries.push(entry)
    offset += img.buffer.length
  }

  const icoBuffer = Buffer.concat([header, ...entries, ...images.map(img => img.buffer)])
  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), icoBuffer)
  console.log('Successfully created public/favicon.ico!')
}

makeIco().catch(console.error)
