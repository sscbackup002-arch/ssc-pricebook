export default function BrandMark({ size = 36 }) {
  const isLarge = size >= 56
  const src = isLarge ? '/brand/app-logo-header-256.png' : '/brand/app-logo-header-128.png'
  const srcSet = '/brand/app-logo-header-128.png 1x, /brand/app-logo-header-256.png 2x'

  return (
    <img
      className="brand-logo"
      src={src}
      srcSet={srcSet}
      width={size}
      height={size}
      alt="SSC"
      decoding="async"
      draggable={false}
      style={{
        objectFit: 'contain',
        borderRadius: '22%'
      }}
    />
  )
}

