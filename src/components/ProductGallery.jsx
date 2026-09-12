export default function ProductGallery({ product }) {
  const images = product.images?.length ? product.images : product.image ? [product.image] : []
  if (images.length === 0) return null

  return (
    <div className="product-gallery">
      {images.map((src, idx) => (
        <img key={idx} src={src} alt={`${product.name} ${idx + 1}`} className="gallery-thumb" />
      ))}
    </div>
  )
}
