import { useRef, useState } from 'react'
import { compressImageFile } from '../utils/image'

const MAX_IMAGES = 4

export default function ImageGallery({ images, onChange }) {
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handlePick = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    if (images.length >= MAX_IMAGES) {
      setError(`เพิ่มได้สูงสุด ${MAX_IMAGES} รูปต่อสินค้า`)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setBusy(true)
    try {
      const dataUrl = await compressImageFile(file)
      onChange([...images, dataUrl])
    } catch (err) {
      setError(err.message || 'อัปโหลดรูปไม่สำเร็จ')
    }
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  const removeAt = (idx) => onChange(images.filter((_, i) => i !== idx))
  const makeCover = (idx) => {
    if (idx === 0) return
    const next = [...images]
    const [picked] = next.splice(idx, 1)
    next.unshift(picked)
    onChange(next)
  }

  return (
    <div className="stack">
      <div className="gallery-editor">
        {images.map((src, idx) => (
          <div key={idx} className="gallery-editor-thumb">
            <img src={src} alt={`รูปสินค้า ${idx + 1}`} />
            {idx === 0 && <span className="gallery-cover-badge">ภาพหลัก</span>}
            <div className="gallery-editor-actions">
              {idx !== 0 && (
                <button type="button" className="icon-btn" onClick={() => makeCover(idx)} title="ตั้งเป็นภาพหลัก">
                  ★
                </button>
              )}
              <button type="button" className="icon-btn danger" onClick={() => removeAt(idx)} title="ลบรูปนี้">
                ✕
              </button>
            </div>
          </div>
        ))}

        {images.length < MAX_IMAGES && (
          <label className="gallery-add-btn">
            {busy ? '...' : '📷 +'}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handlePick}
              style={{ display: 'none' }}
              disabled={busy}
            />
          </label>
        )}
      </div>
      {error && <p className="error-text">{error}</p>}
      <p className="hint small">
        เพิ่มได้สูงสุด {MAX_IMAGES} รูป รูปแรก (มีป้าย "ภาพหลัก") จะใช้เป็นรูปย่อในรายการสินค้า — กด ★
        ที่รูปอื่นเพื่อตั้งเป็นภาพหลักแทน รูปจะถูกย่อ/บีบอัดอัตโนมัติ
      </p>
    </div>
  )
}
