import { useState } from 'react'
import PriceLadder from './PriceLadder'
import PriceHistory from './PriceHistory'
import BestPriceCalculator from './BestPriceCalculator'
import CostMargin from './CostMargin'
import VariantList from './VariantList'
import ProductGallery from './ProductGallery'
import { useAuth } from '../context/AuthContext'

export default function ProductDetailPanel({ product, onEdit, onDelete, onDuplicate, onStockChange }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [showHistory, setShowHistory] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  const [showCost, setShowCost] = useState(false)

  const hasVariants = product.variants?.length > 0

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

      {hasVariants ? <VariantList product={product} /> : <PriceLadder levels={product.levels} />}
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
  )
}
