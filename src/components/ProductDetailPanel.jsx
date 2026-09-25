import { useEffect, useMemo, useState } from 'react'
import PriceHistory from './PriceHistory'
import BestPriceCalculator from './BestPriceCalculator'
import CostMargin from './CostMargin'
import ProductGallery from './ProductGallery'
import { useAuth } from '../context/AuthContext'
import { sellableTiers } from '../utils/cart'

export default function ProductDetailPanel({ product, onEdit, onDelete, onDuplicate, onStockChange, onAddToCart }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [showHistory, setShowHistory] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  const [showCost, setShowCost] = useState(false)
  const [addQty, setAddQty] = useState(1)
  const [selectedTierKey, setSelectedTierKey] = useState(null)
  const [addToast, setAddToast] = useState(false)
  const tiers = useMemo(() => sellableTiers(product), [product])
  const selectedTier = tiers.find((tier) => tier.id === selectedTierKey) || tiers[0]
  const baseUnitName = product?.levels?.at(-1)?.unitName || 'ชิ้น'

  useEffect(() => {
    if (!tiers.length) {
      setSelectedTierKey(null)
      return
    }

    setSelectedTierKey((current) => {
      if (!current || !tiers.some((tier) => tier.id === current)) {
        return tiers[0].id
      }
      return current
    })
  }, [product?.id, product?.name, tiers])

  useEffect(() => {
    if (!addToast) return
    const timeout = window.setTimeout(() => setAddToast(false), 900)
    return () => window.clearTimeout(timeout)
  }, [addToast])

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
    <div className="product-card-body">
      <ProductGallery product={product} />

      {tiers.length > 1 && (
        <div className="tier-selector">
          {tiers.map((tier) => {
            const isActive = selectedTier?.id === tier.id
            const qtyLabel = tier.baseUnitsPerUnit > 1
              ? `${tier.baseUnitsPerUnit} ${baseUnitName}`
              : `1 ${baseUnitName}`
            return (
              <button
                key={tier.id || `${tier.unitName}-${tier.price}`}
                type="button"
                className={`tier-select-btn ${isActive ? 'active' : ''}`}
                onClick={() => setSelectedTierKey(tier.id || `${tier.unitName}-${tier.price}`)}
              >
                <span className="tier-select-main">
                  <strong>{tier.unitName || 'หน่วย'}</strong>
                  <span>฿{tier.price}</span>
                </span>
                <small>{qtyLabel} / หน่วยที่ใช้</small>
              </button>
            )
          })}
        </div>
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
        {onAddToCart && <>
          <input className="small-number-input" type="number" min="1" value={addQty} onChange={(event) => setAddQty(Math.max(1, Number(event.target.value) || 1))} aria-label="จำนวนที่เพิ่ม" />
          <button
            type="button"
            className={`btn btn-primary add-cart-btn ${addToast ? 'add-cart-btn--success' : ''}`}
            onClick={() => {
              onAddToCart(product, selectedTier, addQty)
              setAddToast(true)
            }}
            aria-live="polite"
          >
            {addToast ? '✓ เพิ่มลงตะกร้าแล้ว' : '+ เพิ่มลงตะกร้า'}
          </button>
        </>}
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
            ย้ายไปถังขยะ
          </button>
        </div>
      )}
    </div>
  )
}
