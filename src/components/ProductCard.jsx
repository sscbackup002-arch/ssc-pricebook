import { useState } from 'react'
import PriceLadder from './PriceLadder'
import PriceHistory from './PriceHistory'
import BestPriceCalculator from './BestPriceCalculator'
import CostMargin from './CostMargin'
import VariantList from './VariantList'
import ProductGallery from './ProductGallery'
import { formatBaht } from '../utils/format'
import { useAuth } from '../context/AuthContext'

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
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [open, setOpen] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  const [showCost, setShowCost] = useState(false)

  const hasVariants = product.variants?.length > 0
  const hasSharedPrice = product.levels?.some((l) => Number(l.price) > 0)
  const cheapest = product.levels?.[product.levels.length - 1]

  let headerPill = null
  if (hasSharedPrice) {
    headerPill = (
      <span className="status-pill ready">
        ฿{formatBaht(cheapest.price)} / {cheapest.unitName}
      </span>
    )
  } else if (hasVariants) {
    const prices = product.variants
      .map((v) => (v.useOwnPrice ? v.levels : product.levels)?.at(-1)?.price)
      .map(Number)
      .filter((p) => p > 0)
    headerPill =
      prices.length > 0 ? (
        <span className="status-pill ready">เริ่มต้น ฿{formatBaht(Math.min(...prices))}</span>
      ) : (
        <span className="status-pill pending">ยังไม่ตั้งราคา</span>
      )
  } else {
    headerPill = <span className="status-pill pending">ยังไม่ตั้งราคา</span>
  }

  const hasStock = product.stock !== null && product.stock !== undefined
  const lowStock =
    hasStock && product.lowStockThreshold !== null && product.lowStockThreshold !== undefined
      ? Number(product.stock) <= Number(product.lowStockThreshold)
      : false

  const adjustStock = (delta) => {
    const next = Math.max(0, Number(product.stock || 0) + delta)
    onStockChange(product, next)
  }

  const metaLine = [product.code, product.number, product.size].filter(Boolean).join(' · ')

  return (
    <div className={`product-card ${hasSharedPrice || hasVariants ? '' : 'pending'}`}>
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
                {product.shareEnabled && <span className="tag tag-share">แชร์อยู่</span>}
              </div>
            </div>
          </div>
          <div className="head-right">
            {headerPill}
            <span className={`chevron ${open ? 'open' : ''}`}>▾</span>
          </div>
        </button>
      </div>

      {open && (
        <div className="product-card-body">
          <ProductGallery product={product} />

          {hasVariants ? (
            <VariantList product={product} />
          ) : (
            <PriceLadder levels={product.levels} />
          )}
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
            {!hasVariants && (
              <button type="button" className="btn btn-ghost" onClick={() => setShowCalc((s) => !s)}>
                {showCalc ? 'ซ่อนตัวคำนวณ' : '🧮 คำนวณราคาคุ้มสุด'}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setShowHistory((s) => !s)}>
              {showHistory ? 'ซ่อนประวัติราคา' : 'ดูประวัติราคา'}
            </button>
            {canEdit && (
              <button type="button" className="btn btn-ghost" onClick={() => setShowCost((s) => !s)}>
                {showCost ? 'ซ่อนต้นทุน/กำไร' : '💰 ต้นทุน/กำไร'}
              </button>
            )}
          </div>

          {showCalc && !hasVariants && <BestPriceCalculator levels={product.levels} />}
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
                ย้ายไปถังขยะ
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
