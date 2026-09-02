import { useState } from 'react'
import PriceLadder from './PriceLadder'
import PriceHistory from './PriceHistory'
import BestPriceCalculator from './BestPriceCalculator'
import CostMargin from './CostMargin'
import { useAuth } from '../context/AuthContext'

export default function ProductCard({ product, onEdit, onDelete, onDuplicate, onStockChange }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [open, setOpen] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  const [showCost, setShowCost] = useState(false)
  const cheapest = product.levels?.[product.levels.length - 1]
  const hasPrice = product.levels?.some((l) => Number(l.price) > 0)

  const hasStock = product.stock !== null && product.stock !== undefined
  const lowStock =
    hasStock && product.lowStockThreshold !== null && product.lowStockThreshold !== undefined
      ? Number(product.stock) <= Number(product.lowStockThreshold)
      : false

  const adjustStock = (delta) => {
    const next = Math.max(0, Number(product.stock || 0) + delta)
    onStockChange(product, next)
  }

  return (
    <div className={`product-card ${hasPrice ? '' : 'pending'}`}>
      <button className="product-card-head" onClick={() => setOpen((o) => !o)}>
        <div className="product-head-left">
          {product.image && <img src={product.image} alt={product.name} className="product-thumb" />}
          <div>
            <h3>{product.name}</h3>
            <div className="tag-row">
              {product.category && <span className="tag">{product.category}</span>}
              {product.shareEnabled && <span className="tag tag-share">แชร์อยู่</span>}
            </div>
          </div>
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
          {product.image && <img src={product.image} alt={product.name} className="product-image-full" />}
          <PriceLadder levels={product.levels} />
          {product.note && <p className="note">📝 {product.note}</p>}

          {hasStock && (
            <div className={`stock-row ${lowStock ? 'low' : ''}`}>
              <span>
                {lowStock && '⚠️ '}สต็อกคงเหลือ: {product.stock} {product.levels?.at(-1)?.unitName}
              </span>
              {canEdit && (
                <div className="stock-buttons">
                  <button type="button" className="icon-btn" onClick={() => adjustStock(-1)}>
                    −
                  </button>
                  <button type="button" className="icon-btn" onClick={() => adjustStock(1)}>
                    +
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="card-tool-buttons">
            <button type="button" className="btn btn-ghost" onClick={() => setShowCalc((s) => !s)}>
              {showCalc ? 'ซ่อนตัวคำนวณ' : '🧮 คำนวณราคาคุ้มสุด'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setShowHistory((s) => !s)}>
              {showHistory ? 'ซ่อนประวัติราคา' : 'ดูประวัติราคา'}
            </button>
            {canEdit && (
              <button type="button" className="btn btn-ghost" onClick={() => setShowCost((s) => !s)}>
                {showCost ? 'ซ่อนต้นทุน/กำไร' : '💰 ต้นทุน/กำไร'}
              </button>
            )}
          </div>

          {showCalc && <BestPriceCalculator levels={product.levels} />}
          {showHistory && <PriceHistory productId={product.id} />}
          {showCost && canEdit && <CostMargin productId={product.id} levels={product.levels} />}

          {canEdit && (
            <div className="form-actions">
              <button className="btn btn-ghost" onClick={() => onDuplicate(product)}>
                ทำสำเนา
              </button>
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
