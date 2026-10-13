export default function BrandMark({ size = 36 }) {
  return (
    <img
      className="brand-logo"
      src="/brand/ssc-logo-128.png"
      srcSet="/brand/ssc-logo-128.png 128w, /brand/ssc-logo-256.png 256w"
      sizes={`${size}px`}
      width={size}
      height={size}
      alt="SSC"
      decoding="async"
      draggable={false}
      style={{
        objectFit: 'contain',
        border: '1px solid rgba(0,0,0,.06)',
        borderRadius: '22%'
      }}
    />
  )
}
