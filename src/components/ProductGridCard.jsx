import { productPriceStatus } from '../utils/productPrice'
import Icon from './Icon'

export default function ProductGridCard({ product, onOpen, selectable, selected, onToggleSelect }) {
  const { pending, priceText } = productPriceStatus(product)
  const cover = product.images?.[0] || product.image

  return (
    <div className={`grid-tile ${pending ? 'pending' : ''} ${selectable && selected ? 'selected' : ''}`}>
      <button type="button" className="grid-tile-btn" onClick={() => selectable ? onToggleSelect() : onOpen(product)} aria-pressed={selectable ? selected : undefined}>
        <span className="grid-tile-image-frame">
          {cover ? (
            <img src={cover} alt={product.name} className="grid-tile-image" width="400" height="400" loading="lazy" decoding="async" />
          ) : (
            <span className="grid-tile-image grid-tile-image-empty" aria-hidden="true">
              <Icon name="image" size={32} />
            </span>
          )}
        </span>
        {selectable && selected && <span className="selection-check" aria-label="เลือกแล้ว">✓</span>}
        <div className="grid-tile-overlay">
          <h3 className="grid-tile-name">{product.name}</h3>
          {product.code && <p className="grid-tile-code">{product.code}</p>}
          {(product.category || product.subCategory) && (
            <div className="grid-tile-tags">
              {product.category && <span className="tag tag-category-main">หมวดหลัก: {product.category}</span>}
              {product.subCategory && <span className="tag tag-category-sub">หมวดย่อย: {product.subCategory}</span>}
            </div>
          )}
          <span className={`grid-tile-price ${pending ? 'pending' : ''}`}>{priceText}</span>
        </div>
      </button>
    </div>
  )
}
