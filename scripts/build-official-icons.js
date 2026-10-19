import fs from 'fs'
import path from 'path'
import sharp from 'sharp'

async function buildIconsFromOfficialAsset() {
  const rootDir = path.resolve('.')
  const publicDir = path.resolve('public')
  const officialSvgPath = fs.existsSync(path.join(publicDir, 'favicon.svg'))
    ? path.join(publicDir, 'favicon.svg')
    : path.join(rootDir, 'Coffee Cup Template Frame.svg')

  if (!fs.existsSync(officialSvgPath)) {
    throw new Error('Official SVG file not found!')
  }

  // 1. اعتماد الملف الرسمي كـ favicon.svg
  const targetFavicon = path.join(publicDir, 'favicon.svg')
  if (path.resolve(officialSvgPath) !== path.resolve(targetFavicon)) {
    fs.copyFileSync(officialSvgPath, targetFavicon)
    console.log('Copied official SVG to public/favicon.svg')
  }

  // 2. توليد المقاسات الرسمية مباشرة من ملف الشعار بدقة متناهية
  const sizes = [
    { name: 'icon-512.png', size: 512 },
    { name: 'icon-256.png', size: 256 },
    { name: 'icon-192.png', size: 192 },
    { name: 'apple-touch-icon.png', size: 180 },
    { name: 'favicon.png', size: 64 },
  ]

  for (const item of sizes) {
    await sharp(officialSvgPath)
      .resize(item.size, item.size)
      .png()
      .toFile(path.join(publicDir, item.name))
    console.log(`Generated public/${item.name} (${item.size}x${item.size})`)
  }

  // 3. بناء favicon.ico بمقاسات 32x32 و 48x48 مباشرة من الشعار الرسمي
  const icoPng32 = await sharp(officialSvgPath).resize(32, 32).png().toBuffer()
  const icoPng48 = await sharp(officialSvgPath).resize(48, 48).png().toBuffer()

  const images = [
    { width: 32, height: 32, buffer: icoPng32 },
    { width: 48, height: 48, buffer: icoPng48 },
  ]

  const count = images.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(count, 4)

  let offset = 6 + (16 * count)
  const entries = []

  for (const img of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(img.width, 0)
    entry.writeUInt8(img.height, 1)
    entry.writeUInt8(0, 2)
    entry.writeUInt8(0, 3)
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(img.buffer.length, 8)
    entry.writeUInt32LE(offset, 12)
    entries.push(entry)
    offset += img.buffer.length
  }

  const icoBuffer = Buffer.concat([header, ...entries, ...images.map((img) => img.buffer)])
  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), icoBuffer)
  console.log('Generated public/favicon.ico from official asset')

  // حذف الملفات المؤقتة غير اللازمة
  const tempFiles = [
    path.join(publicDir, 'render-icon.html'),
  ]
  for (const f of tempFiles) {
    if (fs.existsSync(f)) {
      fs.unlinkSync(f)
      console.log(`Removed temp file: ${path.basename(f)}`)
    }
  }

  console.log('All icons built strictly from Coffee Cup Template Frame.svg successfully!')
}

buildIconsFromOfficialAsset().catch(console.error)
