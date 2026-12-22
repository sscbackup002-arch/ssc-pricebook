import { useEffect } from 'react'
import ProductDetailPanel from './ProductDetailPanel'
import Icon from './Icon'
import { getStockTotal, hasTrackedStock } from '../stock/stockModel'

export default function ProductDetailModal({ product, onClose, onEdit, onDelete, onDuplicate, onStockChange, onImagesChange, onAddToCart }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!product) return null

  const categories = [product.category, product.subCategory].filter(Boolean)
  const stockTotal = getStockTotal(product)
  const hasStock = hasTrackedStock(product)
  const lowStock =
    hasStock && product.lowStockThreshold !== null && product.lowStockThreshold !== undefined
      ? stockTotal <= Number(product.lowStockThreshold)
      : false
  const rawBaseUnit = product.levels?.at(-1)?.unitName?.trim() || ''
  const baseUnit = rawBaseUnit || 'ไม่ระบุหน่วย'
  const metaParts = [
    categories.length ? categories.join(' › ') : '',
    product.code ? `รหัส ${product.code}` : '',
    hasStock ? `คงเหลือ ${stockTotal} ${baseUnit}` : ''
  ].filter(Boolean)
  const metaLine = metaParts.join(' · ')

  return (
    <div className="modal-overlay pdm-overlay" onClick={onClose}>
      <div className="modal-panel pdm-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header pdm-header">
          <div className="pdm-title">
            <h3>{product.name}</h3>
            {metaLine && (
              <p className={`muted small product-meta ${lowStock ? 'pdm-meta--low' : ''}`} title={metaLine}>
                {metaParts.map((part, index) => (
                  <span key={`${part}-${index}`}>
                    {index > 0 && ' · '}
                    {hasStock && index === metaParts.length - 1
                      ? <span className={`pdm-meta-stock ${lowStock ? 'pdm-meta-stock--low' : ''} ${!rawBaseUnit ? 'pdm-unit-missing' : ''}`}>{part}</span>
                      : part}
                  </span>
                ))}
              </p>
            )}
          </div>
          <button type="button" className="icon-btn modal-close pdm-close" onClick={onClose} title="ปิด">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">
          <ProductDetailPanel
            layout="modal"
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
            onImagesChange={onImagesChange}
            onAddToCart={onAddToCart}
          />
        </div>
      </div>
    </div>
  )
}
