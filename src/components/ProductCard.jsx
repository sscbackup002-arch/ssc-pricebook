import { useState } from 'react'
import PriceLadder from './PriceLadder'
import PriceHistory from './PriceHistory'
import { useAuth } from '../context/AuthContext'

export default function ProductCard({ product, onEdit, onDelete }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [open, setOpen] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const cheapest = product.levels?.[product.levels.length - 1]
  const hasPrice = product.levels?.some((l) => Number(l.price) > 0)

  return (
    <div className={`product-card ${hasPrice ? '' : 'pending'}`}>
      <button className="product-card-head" onClick={() => setOpen((o) => !o)}>
        <div>
          <h3>{product.name}</h3>
          {product.category && <span className="tag">{product.category}</span>}
        </div>
        <div className="head-right">
          {hasPrice ? (
            <span className="status-pill ready">
              ฿{Number(cheapest.price).toLocaleString('th-TH')} / {cheapest.unitName}
            </span>
          ) : (
            <span className="status-pill pending">ยังไม่ตั้งราคา</span>
          )}
          <span className={`chevron ${open ? 'open' : ''}`}>▾</span>
        </div>
      </button>

      {open && (
        <div className="product-card-body">
          <PriceLadder levels={product.levels} />
          {product.note && <p className="note">📝 {product.note}</p>}

          <button
            type="button"
            className="btn btn-ghost history-toggle"
            onClick={() => setShowHistory((s) => !s)}
          >
            {showHistory ? 'ซ่อนประวัติราคา' : 'ดูประวัติราคา'}
          </button>
          {showHistory && <PriceHistory productId={product.id} />}

          {canEdit && (
            <div className="form-actions">
              <button className="btn btn-ghost" onClick={() => onEdit(product)}>
                แก้ไข
              </button>
              <button className="btn btn-danger" onClick={() => onDelete(product)}>
                ลบ
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
