import { useState } from 'react'
import ProductDetailPanel from './ProductDetailPanel'
import { productPriceStatus } from '../utils/productPrice'

export default function ProductCard({
  product,
  onEdit,
  onDelete,
  onDuplicate,
  onStockChange,
  selectable,
  selected,
  onToggleSelect
}) {
  const [open, setOpen] = useState(false)
  const { pending, priceText } = productPriceStatus(product)

  const metaLine = [product.code, product.number, product.size].filter(Boolean).join(' · ')

  return (
    <div className={`product-card ${pending ? 'pending' : ''}`}>
      <div className="product-card-head">
        {selectable && (
          <input
            type="checkbox"
            className="select-checkbox"
            checked={!!selected}
            onChange={onToggleSelect}
            onClick={(e) => e.stopPropagation()}
          />
        )}
        <button className="product-card-head-btn" onClick={() => setOpen((o) => !o)}>
          <div className="product-head-left">
            {(product.images?.[0] || product.image) && (
              <img src={product.images?.[0] || product.image} alt={product.name} className="product-thumb" />
            )}
            <div>
              <h3>{product.name}</h3>
              {metaLine && <p className="muted small product-meta">{metaLine}</p>}
              <div className="tag-row">
                {product.category && <span className="tag">{product.category}</span>}
                {product.subCategory && <span className="tag">{product.subCategory}</span>}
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
        />
      )}
    </div>
  )
}
