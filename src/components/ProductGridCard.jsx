import { productPriceStatus } from '../utils/productPrice'

export default function ProductGridCard({ product, onOpen, selectable, selected, onToggleSelect }) {
  const { pending, priceText } = productPriceStatus(product)
  const cover = product.images?.[0] || product.image

  return (
    <div className={`grid-tile ${pending ? 'pending' : ''}`}>
      {selectable && (
        <input
          type="checkbox"
          className="select-checkbox grid-tile-checkbox"
          checked={!!selected}
          onChange={onToggleSelect}
          onClick={(e) => e.stopPropagation()}
        />
      )}
      <button type="button" className="grid-tile-btn" onClick={() => onOpen(product)}>
        {cover ? (
          <img src={cover} alt={product.name} className="grid-tile-image" />
        ) : (
          <div className="grid-tile-image grid-tile-image-empty" aria-hidden="true">
            <span className="grid-tile-placeholder">🏷️</span>
          </div>
        )}
        <div className="grid-tile-overlay">
          <h3 className="grid-tile-name">{product.name}</h3>
          {product.code && <p className="grid-tile-code">{product.code}</p>}
          <span className={`grid-tile-price ${pending ? 'pending' : ''}`}>{priceText}</span>
        </div>
      </button>
    </div>
  )
}
