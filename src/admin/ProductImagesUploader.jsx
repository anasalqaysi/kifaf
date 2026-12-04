import { useRef, useState } from 'react'
import { supabase, isSupabaseConfigured } from '../supabase.js'
import { uploadProductImage } from '../utils/imageUpload.js'
import { useStore } from '../store.jsx'

/**
 * مكوّن رفع وإدارة عدة صور للمنتج (سحب وإفلات أو اختيار من الجهاز + تعيين الصورة الرئيسية)
 */
export function ProductImagesUploader({ images = [], onChange }) {
  const { notify } = useStore()
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type?.startsWith('image/'))
    if (files.length === 0) {
      if (fileList?.length) notify('يرجى اختيار ملفات صور صالحة فقط')
      return
    }

    setUploading(true)
    try {
      const next = [...images]
      for (const file of files) {
        const url = await uploadProductImage(file, { supabase, isSupabaseConfigured })
        if (url && !next.includes(url)) {
          next.push(url)
        }
      }
      onChange(next)
    } catch (err) {
      notify(err?.message || 'تعذر رفع الصورة، حاول مجدداً')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const makePrimary = (idx) => {
    if (idx <= 0 || idx >= images.length) return
    const next = [images[idx], ...images.filter((_, i) => i !== idx)]
    onChange(next)
  }

  const removeAt = (idx) => {
    onChange(images.filter((_, i) => i !== idx))
  }

  return (
    <div className="field">
      <label>صور المنتج (يمكنك رفع صورة أو أكثر)</label>

      <div
        className={`img-uploader-zone${dragging ? ' dragging' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => !uploading && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
            e.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          handleFiles(e.dataTransfer?.files)
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="img-uploader-prompt">
          <strong>{uploading ? 'جاري ضغط ورفع الصور...' : 'اضغط لاختيار صور من جهازك أو اسحبها هنا'}</strong>
          <span>يدعم رفع عدة صور معاً (PNG, JPG, WEBP) · الأولى تكون الصورة الرئيسية</span>
        </div>
      </div>

      {images.length > 0 && (
        <div className="img-uploader-grid">
          {images.map((src, idx) => (
            <div className="img-uploader-tile" key={`${idx}-${src.slice(0, 40)}`}>
              <img src={src} alt={`صورة المنتج ${idx + 1}`} />
              {idx === 0 && <span className="img-uploader-badge">رئيسية</span>}
              <div className="img-uploader-actions">
                {idx > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => makePrimary(idx)}
                  >
                    تعيين كرئيسية
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  aria-label="حذف الصورة"
                  onClick={() => removeAt(idx)}
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
