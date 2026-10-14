import { useEffect, useState } from 'react'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase'
import BrandMark from './BrandMark'
import PriceLadder from './PriceLadder'
import VariantList from './VariantList'
import ProductGallery from './ProductGallery'
import Icon from './Icon'

export default function PublicPriceList() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    const q = query(collection(db, 'public_products'), orderBy('name'))
    const unsub = onSnapshot(
      q,
      (snap) => {
        setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoading(false)
      },
      () => setLoading(false)
    )
    return unsub
  }, [])

  const filtered = products.filter((p) => p.name?.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <div className="app-shell public-shell">
      <div className="app-content">
        <header className="app-header">
          <div className="brand">
            <BrandMark />
            <div>
              <h1>ราคาสินค้า</h1>
              <p className="subtitle">รายการราคาสำหรับลูกค้า</p>
            </div>
          </div>
        </header>

        <main className="app-main">
          <div className="page">
            <input
              className="search-input"
              placeholder="ค้นหาสินค้า..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {loading && <p className="muted">กำลังโหลด...</p>}
            {!loading && filtered.length === 0 && (
              <div className="empty-state">
                <p>ยังไม่มีสินค้าที่เปิดให้ดูในลิงก์นี้</p>
              </div>
            )}

            <div className="product-list">
              {filtered.map((p) => {
                const metaLine = [p.code, p.number, p.size].filter(Boolean).join(' · ')
                return (
                  <div key={p.id} className="product-card">
                    <div className="product-card-head" style={{ cursor: 'default' }}>
                      <div className="product-head-left">
                        {p.images?.[0] || p.image
                          ? <img src={p.images?.[0] || p.image} alt={p.name} className="product-thumb" width="44" height="44" loading="lazy" decoding="async" />
                          : <span className="product-thumb product-thumb-empty" aria-hidden="true"><Icon name="image" size={20} /></span>}
                        <div>
                          <h3>{p.name}</h3>
                          {metaLine && <p className="muted small product-meta">{metaLine}</p>}
                          {p.category && <span className="tag">{p.category}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="product-card-body" style={{ borderTop: 'none' }}>
                      <ProductGallery product={p} />
                      {p.variants?.length ? <VariantList product={p} /> : <PriceLadder levels={p.levels} />}
                      {p.note && <p className="note">📝 {p.note}</p>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
