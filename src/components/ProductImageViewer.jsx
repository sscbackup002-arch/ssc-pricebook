import { useRef, useState } from 'react'
import Icon from './Icon'
import PopupLayer from './PopupLayer'

const clampScale = (scale) => Math.min(4, Math.max(1, scale))

export default function ProductImageViewer({ images, activeIndex, onIndexChange, onClose }) {
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const pointers = useRef(new Map())
  const gesture = useRef(null)
  const pinch = useRef(null)
  const activeImage = images[activeIndex]

  const resetZoom = () => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }

  const changeImage = (delta) => {
    if (images.length < 2) return
    onIndexChange((activeIndex + delta + images.length) % images.length)
    resetZoom()
  }

  const changeScale = (delta) => {
    setScale((current) => {
      const next = clampScale(current + delta)
      if (next === 1) setOffset({ x: 0, y: 0 })
      return next
    })
  }

  const onPointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 1) {
      gesture.current = { x: event.clientX, y: event.clientY, offset, scale }
    } else if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()]
      pinch.current = {
        distance: Math.hypot(first.x - second.x, first.y - second.y),
        scale
      }
    }
  }

  const onPointerMove = (event) => {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2 && pinch.current) {
      const [first, second] = [...pointers.current.values()]
      const distance = Math.hypot(first.x - second.x, first.y - second.y)
      const next = clampScale(pinch.current.scale * distance / Math.max(1, pinch.current.distance))
      setScale(next)
      if (next === 1) setOffset({ x: 0, y: 0 })
    } else if (pointers.current.size === 1 && gesture.current && scale > 1) {
      setOffset({
        x: gesture.current.offset.x + event.clientX - gesture.current.x,
        y: gesture.current.offset.y + event.clientY - gesture.current.y
      })
    }
  }

  const onPointerUp = (event) => {
    const start = gesture.current
    pointers.current.delete(event.pointerId)
    if (pointers.current.size === 0) {
      if (start?.scale === 1 && scale === 1 && Math.abs(event.clientX - start.x) > 56) {
        changeImage(event.clientX < start.x ? 1 : -1)
      }
      gesture.current = null
      pinch.current = null
      return
    }

    pinch.current = null
    const remaining = [...pointers.current.values()][0]
    gesture.current = { x: remaining.x, y: remaining.y, offset, scale }
  }

  return (
    <PopupLayer
      title="ดูรูปสินค้า"
      onClose={onClose}
      className="pdm-image-viewer-popup"
      footer={(
        <div className="pdm-image-viewer-controls">
          {images.length > 1 && (
            <button type="button" className="btn btn-secondary" onClick={() => changeImage(-1)} aria-label="รูปก่อนหน้า">
              <Icon name="chevron-left" />
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => changeScale(-0.5)} disabled={scale <= 1} aria-label="ซูมออก">
            <Icon name="zoom-out" />
          </button>
          <span className="pdm-image-viewer-status">
            {images.length > 1 ? `${activeIndex + 1} / ${images.length} · ` : ''}{Math.round(scale * 100)}%
          </span>
          <button type="button" className="btn btn-secondary" onClick={() => changeScale(0.5)} disabled={scale >= 4} aria-label="ซูมเข้า">
            <Icon name="zoom-in" />
          </button>
          {images.length > 1 && (
            <button type="button" className="btn btn-secondary" onClick={() => changeImage(1)} aria-label="รูปถัดไป">
              <Icon name="chevron-right" />
            </button>
          )}
        </div>
      )}
    >
      <div
        className="pdm-image-viewer-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => changeScale(scale > 1 ? 1 - scale : 1.5)}
      >
        <img
          src={activeImage}
          alt={`รูปสินค้า ${activeIndex + 1} จาก ${images.length}`}
          width="800"
          height="800"
          decoding="async"
          draggable="false"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
        />
        {images.length > 1 && <span className="pdm-image-viewer-hint">ปัดเพื่อเปลี่ยนรูป · ลากเพื่อเลื่อน · แตะสองครั้งเพื่อซูม</span>}
      </div>
    </PopupLayer>
  )
}
