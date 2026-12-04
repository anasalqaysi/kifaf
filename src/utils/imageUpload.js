/**
 * أدوات ضغط ورفع وتوحيد صور المنتجات (صورة أو عدة صور مع التوافق مع الحقل القديم img)
 */

/**
 * توحيد قائمة صور المنتج وضمان أن img دائماً يساوي الصورة الرئيسية الأولى
 */
export function normalizeProductImages(product = {}) {
  const rawList = Array.isArray(product?.images) ? product.images : []
  const cleaned = []
  const seen = new Set()

  for (const entry of rawList) {
    if (typeof entry !== 'string') continue
    const val = entry.trim()
    if (!val || seen.has(val)) continue
    seen.add(val)
    cleaned.push(val)
  }

  if (cleaned.length === 0 && typeof product?.img === 'string' && product.img.trim()) {
    cleaned.push(product.img.trim())
  }

  return {
    images: cleaned,
    img: cleaned[0] || '',
  }
}

/**
 * ضغط وتحجيم ملف صورة داخل المتصفح قبل الرفع (حد أقصى maxDim للضلع الأطول)
 */
export async function compressImageFile(file, { maxDim = 900, quality = 0.82 } = {}) {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error('الملف المختار ليس صورة صالحة')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('تعذر قراءة الصورة'))
      el.src = objectUrl
    })

    const w = img.naturalWidth || img.width || maxDim
    const h = img.naturalHeight || img.height || maxDim
    const scale = Math.min(1, maxDim / Math.max(w, h))
    const targetW = Math.max(1, Math.round(w * scale))
    const targetH = Math.max(1, Math.round(h * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, targetW, targetH)

    const blob = await new Promise((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) return resolve(b)
          canvas.toBlob((jpg) => resolve(jpg), 'image/jpeg', quality)
        },
        'image/webp',
        quality
      )
    })

    if (!blob) {
      throw new Error('تعذر ضغط الصورة')
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('تعذر تحويل الصورة'))
      reader.readAsDataURL(blob)
    })

    return { blob, dataUrl }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * رفع صورة منتج إلى Supabase Storage (bucket: product-images) مع احتياط dataUrl المضغوط
 */
export async function uploadProductImage(file, { supabase = null, isSupabaseConfigured = false } = {}) {
  const { blob, dataUrl } = await compressImageFile(file)

  if (isSupabaseConfigured && supabase?.storage) {
    try {
      const ext = blob.type === 'image/webp' ? 'webp' : 'jpg'
      const rand = Math.random().toString(36).slice(2, 8)
      const path = `products/${Date.now()}-${rand}.${ext}`
      const { error } = await supabase.storage
        .from('product-images')
        .upload(path, blob, { contentType: blob.type, upsert: false })

      if (!error) {
        const { data } = supabase.storage.from('product-images').getPublicUrl(path)
        if (data?.publicUrl) return data.publicUrl
      }
    } catch {
      // احتياط تلقائي إلى dataUrl المضغوط في حال عدم تهيئة الـ bucket بعد
    }
  }

  return dataUrl
}
