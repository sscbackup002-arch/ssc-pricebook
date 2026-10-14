import { useEffect, useRef, useState } from 'react'
import ImageCropEditor from './ImageCropEditor'
import { canvasToProductDataUrl } from '../utils/image'
import Icon from './Icon'

const MAX_IMAGES = 4

export default function ImageGallery({ images, onChange }) {
  const fileRef = useRef(null)
  const cameraRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selectedImage, setSelectedImage] = useState(null)
  const [undoImages, setUndoImages] = useState(null)

  useEffect(() => {
    if (!undoImages) return undefined
    const timeout = window.setTimeout(() => setUndoImages(null), 8000)
    return () => window.clearTimeout(timeout)
  }, [undoImages])

  const handlePick = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    if (images.length >= MAX_IMAGES) {
      setError(`เพิ่มได้สูงสุด ${MAX_IMAGES} รูปต่อสินค้า`)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setSelectedImage({ source: file, index: null })
    if (fileRef.current) fileRef.current.value = ''
    if (cameraRef.current) cameraRef.current.value = ''
  }

  const confirmImage = (canvas) => {
    setBusy(true)
    try {
      const dataUrl = canvasToProductDataUrl(canvas)
      if (selectedImage.index === null) onChange([...images, dataUrl])
      else {
        onChange(images.map((image, index) => index === selectedImage.index ? dataUrl : image))
        setUndoImages([...images])
      }
      setSelectedImage(null)
    } catch (err) {
      setError(err.message || 'อัปโหลดรูปไม่สำเร็จ')
      throw err
    } finally {
      setBusy(false)
    }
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
            <img src={src} alt={`รูปสินค้า ${idx + 1}`} width="96" height="96" loading="lazy" decoding="async" />
            {idx === 0 && <span className="gallery-cover-badge">ภาพหลัก</span>}
            <div className="gallery-editor-actions">
              <button type="button" className="icon-btn" onClick={() => setSelectedImage({ source: src, index: idx })} title="ปรับภาพ" aria-label={`ปรับภาพสินค้า ${idx + 1}`}>
                <Icon name="edit" size={15} />
              </button>
              {idx !== 0 && (
                <button type="button" className="icon-btn" onClick={() => makeCover(idx)} title="ตั้งเป็นภาพหลัก" aria-label={`ตั้งภาพที่ ${idx + 1} เป็นภาพหลัก`}>
                  <Icon name="star" size={15} />
                </button>
              )}
              <button type="button" className="icon-btn danger" onClick={() => removeAt(idx)} title="ลบรูปนี้">
                ✕
              </button>
            </div>
          </div>
        ))}

        {images.length < MAX_IMAGES && (
          <>
            <button
              type="button"
              className="gallery-add-btn"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              aria-label="เลือกภาพสินค้า"
            >
              {busy ? '...' : <><Icon name="image" size={17} /> เลือกรูป</>}
            </button>
            <button type="button" className="gallery-add-btn" onClick={() => cameraRef.current?.click()} disabled={busy} aria-label="ถ่ายภาพสินค้า">
              <Icon name="camera" size={17} /> ถ่ายรูป
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handlePick}
              style={{ display: 'none' }}
              disabled={busy}
            />
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePick}
              style={{ display: 'none' }}
              disabled={busy}
            />
          </>
        )}
      </div>
      {error && <p className="error-text">{error}</p>}
      {undoImages && (
        <button type="button" className="image-edit-undo" onClick={() => {
          onChange(undoImages)
          setUndoImages(null)
        }}>
          ปรับภาพแล้ว · เลิกทำ
        </button>
      )}
      <p className="hint small">เพิ่มได้สูงสุด {MAX_IMAGES} รูป รูปแรกเป็นภาพหลัก — กด ★ ที่รูปอื่นเพื่อตั้งเป็นภาพหลักแทน</p>
      {selectedImage && (
        <ImageCropEditor
          file={selectedImage.source}
          initialMode="auto"
          isCover={selectedImage.index === 0}
          onSetCover={(canvas) => {
            const dataUrl = canvasToProductDataUrl(canvas)
            const next = selectedImage.index === null
              ? [dataUrl, ...images]
              : images.map((image, index) => index === selectedImage.index ? dataUrl : image)
            if (selectedImage.index !== null) {
              setUndoImages([...images])
              const [main] = next.splice(selectedImage.index, 1)
              next.unshift(main)
            }
            onChange(next)
            setSelectedImage(null)
          }}
          onCancel={() => setSelectedImage(null)}
          onConfirm={confirmImage}
        />
      )}
    </div>
  )
}
