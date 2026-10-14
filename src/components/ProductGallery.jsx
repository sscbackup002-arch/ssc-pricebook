import Icon from './Icon'

export default function ProductGallery({ product }) {
  const images = Array.isArray(product.images) && product.images.length ? product.images : product.image ? [product.image] : [null]

  return (
    <div className="product-gallery">
      {images.map((src, idx) => (
        <span key={idx} className="gallery-thumb-frame">
          {src
            ? <img src={src} alt={`${product.name} ${idx + 1}`} className="gallery-thumb" width="96" height="96" loading="lazy" decoding="async" />
            : <span className="gallery-thumb gallery-thumb-empty" aria-label="ไม่มีรูปสินค้า"><Icon name="image" size={28} /></span>}
        </span>
      ))}
    </div>
  )
}
