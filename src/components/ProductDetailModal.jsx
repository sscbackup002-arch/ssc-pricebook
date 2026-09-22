import { useEffect } from 'react'
import ProductDetailPanel from './ProductDetailPanel'

export default function ProductDetailModal({ product, onClose, onEdit, onDelete, onDuplicate, onStockChange, onAddToCart }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!product) return null

  const metaLine = [product.code].filter(Boolean).join(' · ')

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>{product.name}</h3>
            {metaLine && <p className="muted small product-meta">{metaLine}</p>}
          </div>
          <button type="button" className="icon-btn modal-close" onClick={onClose} title="ปิด">
            ✕
          </button>
        </div>
        <div className="modal-body">
          <ProductDetailPanel
            product={product}
            onEdit={(p) => {
              onClose()
              onEdit(p)
            }}
            onDelete={(p) => {
              onClose()
              onDelete(p)
            }}
            onDuplicate={(p) => {
              onClose()
              onDuplicate(p)
            }}
            onStockChange={onStockChange}
            onAddToCart={onAddToCart}
          />
        </div>
      </div>
    </div>
  )
}
