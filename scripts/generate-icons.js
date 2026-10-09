import fs from 'fs'
import path from 'path'
import sharp from 'sharp'

async function generateIcons() {
  const publicDir = path.resolve('public')
  const logoSvgPath = path.join(publicDir, 'logo.svg')
  const rawSvg = fs.readFileSync(logoSvgPath, 'utf8')

  // مستطيل SVG يضم خلفية الماركة النبيذية الفخمة وشعار كفاف البيج بدقة متناهية
  const createBrandedSvg = (size, logoWidthPercent = 0.78) => {
    const logoW = Math.round(size * logoWidthPercent)
    const logoH = Math.round(logoW * (200 / 385)) // نسبة أبعاد شعار كفاف 385x200
    const x = Math.round((size - logoW) / 2)
    const y = Math.round((size - logoH) / 2) - Math.round(size * 0.02)
    const taglineY = y + logoH + Math.round(size * 0.05)
    const fontSize = Math.max(11, Math.round(size * 0.038))

    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="bgGrad" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stop-color="#832731" />
            <stop offset="60%" stop-color="#64161f" />
            <stop offset="100%" stop-color="#3f0a10" />
          </radialGradient>
          <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="${Math.round(size * 0.015)}" stdDeviation="${Math.round(size * 0.02)}" flood-color="#000" flood-opacity="0.45" />
          </filter>
        </defs>

        <!-- الخلفية المارونية الفخمة -->
        <rect width="${size}" height="${size}" rx="${Math.round(size * 0.22)}" fill="url(#bgGrad)" />
        
        <!-- إطار ذهبي داخلي رفيع وراقي -->
        <rect x="${Math.round(size * 0.04)}" y="${Math.round(size * 0.04)}" 
              width="${Math.round(size * 0.92)}" height="${Math.round(size * 0.92)}" 
              rx="${Math.round(size * 0.18)}" fill="none" 
              stroke="#eadbc8" stroke-opacity="0.25" stroke-width="${Math.max(1, Math.round(size * 0.005))}" />

        <!-- تضمين خطوط شعار كفاف بالضبط -->
        <g transform="translate(${x}, ${y}) scale(${logoW / 385})" filter="url(#shadow)">
          <svg viewBox="105 195 385 200" width="385" height="200">
            ${rawSvg.replace(/<\/?svg[^>]*>/g, '')}
          </svg>
        </g>

        <!-- نص mini cafe تحته بتنسيق فخم -->
        <text x="50%" y="${taglineY}" text-anchor="middle" 
              fill="#eadbc8" fill-opacity="0.9" 
              font-family="system-ui, -apple-system, sans-serif" 
              font-size="${fontSize}" font-weight="600" 
              letter-spacing="${Math.round(size * 0.018)}">✧ MINI CAFE ✧</text>
      </svg>
    `
  }

  // 1. توليد icon-512.png
  const svg512 = Buffer.from(createBrandedSvg(512))
  await sharp(svg512).resize(512, 512).png().toFile(path.join(publicDir, 'icon-512.png'))
  console.log('Generated icon-512.png')

  // 2. توليد icon-256.png (المقاس القياسي المفضل لـ OneSignal Web Push)
  const svg256 = Buffer.from(createBrandedSvg(256))
  await sharp(svg256).resize(256, 256).png().toFile(path.join(publicDir, 'icon-256.png'))
  console.log('Generated icon-256.png')

  // 3. توليد icon-192.png (المقاس القياسي لـ PWA و Android Web)
  const svg192 = Buffer.from(createBrandedSvg(192))
  await sharp(svg192).resize(192, 192).png().toFile(path.join(publicDir, 'icon-192.png'))
  console.log('Generated icon-192.png')

  // 4. توليد apple-touch-icon.png
  await sharp(svg192).resize(180, 180).png().toFile(path.join(publicDir, 'apple-touch-icon.png'))
  console.log('Generated apple-touch-icon.png')

  // 5. توليد badge.png (لشريط الإشعارات الصغير في أندرويد - أحادي اللون / شفاف)
  const badgeSvg = `
    <svg width="96" height="96" viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg">
      <circle cx="48" cy="48" r="44" fill="#6e1f27" />
      <g transform="translate(10, 18) scale(${76 / 385})">
        <svg viewBox="105 195 385 200" width="385" height="200">
          ${rawSvg.replace(/<\/?svg[^>]*>/g, '').replace(/#eadbc8/g, '#ffffff')}
        </svg>
      </g>
    </svg>
  `
  await sharp(Buffer.from(badgeSvg)).resize(96, 96).png().toFile(path.join(publicDir, 'badge-96.png'))
  console.log('Generated badge-96.png')

  // 6. استبدال favicon.svg الفعلي بشعار كفاف الراقي بدلاً من شعار Vite البنفسجي!
  const faviconSvg = createBrandedSvg(64, 0.85)
  fs.writeFileSync(path.join(publicDir, 'favicon.svg'), faviconSvg, 'utf8')
  console.log('Updated favicon.svg with Kifaf brand logo (Goodbye Vite purple!)')

  // 7. توليد favicon.png
  await sharp(Buffer.from(createBrandedSvg(64))).resize(64, 64).png().toFile(path.join(publicDir, 'favicon.png'))
  console.log('Generated favicon.png')

  console.log('All icons generated successfully!')
}

generateIcons().catch(console.error)
