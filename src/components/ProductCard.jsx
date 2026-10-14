import { useState } from 'react'
import ProductDetailPanel from './ProductDetailPanel'
import { productPriceStatus } from '../utils/productPrice'
import Icon from './Icon'

export default function ProductCard({
  product,
  onEdit,
  onDelete,
  onDuplicate,
  onStockChange,
  onAddToCart,
  selectable,
  selected,
  onToggleSelect
}) {
  const [open, setOpen] = useState(false)
  const { pending, priceText } = productPriceStatus(product)

  const metaLine = [product.code, product.number, product.size].filter(Boolean).join(' · ')

  return (
    <div className={`product-card ${pending ? 'pending' : ''} ${selectable && selected ? 'selected' : ''}`}>
      <div className="product-card-head">
        {selectable && selected && <span className="selection-check" aria-label="เลือกแล้ว">✓</span>}
        <button className={`product-card-head-btn ${selectable && selected ? 'selected' : ''}`} onClick={() => selectable ? onToggleSelect() : setOpen((o) => !o)} aria-pressed={selectable ? selected : undefined}>
          <div className="product-head-left">
            {product.images?.[0] || product.image
              ? <img src={product.images?.[0] || product.image} alt={product.name} className="product-thumb" width="44" height="44" loading="lazy" decoding="async" />
              : <span className="product-thumb product-thumb-empty" aria-hidden="true"><Icon name="image" size={20} /></span>}
            <div>
              <h3>{product.name}</h3>
              {metaLine && <p className="muted small product-meta">{metaLine}</p>}
              <div className="tag-row">
                {product.category && <span className="tag tag-category-main">หมวดหลัก: {product.category}</span>}
                {product.subCategory && <span className="tag tag-category-sub">หมวดย่อย: {product.subCategory}</span>}
                {product.shareEnabled && <span className="tag tag-share">แชร์อยู่</span>}
              </div>
            </div>
          </div>
          <div className="head-right">
            <span className={`status-pill ${pending ? 'pending' : 'ready'}`}>{priceText}</span>
            <span className={`chevron ${open ? 'open' : ''}`}>▾</span>
          </div>
        </button>
      </div>

      {open && (
        <ProductDetailPanel
          product={product}
          onEdit={onEdit}
          onDelete={onDelete}
          onDuplicate={onDuplicate}
          onStockChange={onStockChange}
          onAddToCart={onAddToCart}
        />
      )}
    </div>
  )
}
