import { useEffect, useMemo, useState } from 'react'
import PriceHistory from './PriceHistory'
import BestPriceCalculator from './BestPriceCalculator'
import CostMargin from './CostMargin'
import PdmTierPicker from './PdmTierPicker'
import PopupLayer from './PopupLayer'
import DiscountPopup from './DiscountPopup'
import CostMarginPopup from './CostMarginPopup'
import ProductGallery from './ProductGallery'
import { useAuth } from '../context/AuthContext'
import { sellableTiers } from '../utils/cart'
import { baseUnitNameForTier, levelsForTier, round2, shortUnitLabel, tierPricing } from '../utils/tierPricing'
import { formatBaht } from '../utils/format'

export default function ProductDetailPanel({ product, onEdit, onDelete, onDuplicate, onStockChange, onAddToCart, layout = 'default' }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [showHistory, setShowHistory] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  const [showCost, setShowCost] = useState(false)
  const [addQty, setAddQty] = useState(1)
  const [selectedTierKey, setSelectedTierKey] = useState(null)
  const [addToast, setAddToast] = useState(false)
  const [popup, setPopup] = useState(null)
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

  if (layout === 'modal') {
    const cover = product.images?.[0] || product.image
    const pricing = selectedTier ? tierPricing(selectedTier) : null
    const baseNameOf = (tier) => baseUnitNameForTier(product, tier)
    const tierBaseName = shortUnitLabel(selectedTier ? baseNameOf(selectedTier) : baseUnitName)
    const tierLevels = levelsForTier(product, selectedTier)
    const tierUnitName = shortUnitLabel(selectedTier?.unitName || 'หน่วย')
    const lineTotal = pricing ? round2(pricing.total * addQty) : 0
    const qtySummary = pricing
      ? pricing.isBaseUnit
        ? `${addQty} ${tierUnitName} = ฿${formatBaht(lineTotal)}`
        : `${addQty} ${tierUnitName} = ${addQty * pricing.baseUnitsPerUnit} ${tierBaseName} = ฿${formatBaht(lineTotal)}`
      : ''
    const closePopup = () => setPopup(null)

    return (
      <div className="pdm">
        <div className="pdm-top">
          <div className="pdm-image">
            {cover ? (
              <img src={cover} alt={product.name} />
            ) : (
              <span className="pdm-image-empty" aria-hidden="true">🖼️</span>
            )}
          </div>

          <div className="pdm-price-slot">
            <PdmTierPicker
              tiers={tiers}
              selectedTier={selectedTier}
              baseNameOf={baseNameOf}
              onSelect={setSelectedTierKey}
            />
          </div>

          {onAddToCart && (
            <div className="pdm-cart">
              <div className="pdm-cart-row">
                <div className="pdm-qty">
                  <span className="pdm-qty-label">จำนวน ({tierUnitName})</span>
                  <div className="pdm-qty-controls">
                    <button type="button" className="pdm-qty-btn" aria-label="ลดจำนวน" onClick={() => setAddQty((q) => Math.max(1, q - 1))}>−</button>
                    <input
                      className="pdm-qty-input"
                      type="number"
                      min="1"
                      inputMode="numeric"
                      value={addQty}
                      onChange={(event) => setAddQty(Math.max(1, Number(event.target.value) || 1))}
                      aria-label="จำนวนที่เพิ่ม"
                    />
                    <button type="button" className="pdm-qty-btn" aria-label="เพิ่มจำนวน" onClick={() => setAddQty((q) => q + 1)}>+</button>
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-primary add-cart-btn pdm-add ${addToast ? 'add-cart-btn--success' : ''}`}
                  onClick={() => {
                    onAddToCart(product, selectedTier, addQty)
                    setAddToast(true)
                  }}
                  aria-live="polite"
                >
                  {addToast ? '✓ เพิ่มลงตะกร้าแล้ว' : '+ เพิ่มลงตะกร้า'}
                </button>
              </div>
            </div>
          )}
        </div>

        {qtySummary && <p className="pdm-qty-summary" title={qtySummary} aria-live="polite">{qtySummary}</p>}

        {(product.note || hasStock) && (
          <div className="pdm-info">
          {product.note && <p className="note" title={product.note}>📝 {product.note}</p>}
          {hasStock && (
            <div className={`stock-row ${lowStock ? 'low' : ''}`}>
              <span>
                {lowStock && '⚠️ '}สต็อกคงเหลือ: {product.stock} {product.levels?.at(-1)?.unitName}
              </span>
              {canEdit && (
                <div className="stock-buttons">
                  <button type="button" className="icon-btn" onClick={() => adjustStock(-1)}>−</button>
                  <button type="button" className="icon-btn" onClick={() => adjustStock(1)}>+</button>
                </div>
              )}
            </div>
          )}
          </div>
        )}

        <div className="pdm-tools">
          <button type="button" className="btn btn-ghost pdm-tool" aria-haspopup="dialog" onClick={() => setPopup('history')}>
            <span className="pdm-tool-ico" aria-hidden="true">🕘</span>
            <span className="pdm-tool-txt">ดูประวัติราคา</span>
          </button>
          {canEdit && (
            <button type="button" className="btn btn-ghost pdm-tool" aria-haspopup="dialog" onClick={() => setPopup('cost')}>
            <span className="pdm-tool-ico" aria-hidden="true">💰</span>
            <span className="pdm-tool-txt">ต้นทุน/กำไร</span>
          </button>
          )}
          <button type="button" className="btn btn-ghost pdm-tool" aria-haspopup="dialog" disabled={!pricing} onClick={() => setPopup('discount')}>
            <span className="pdm-tool-ico" aria-hidden="true">🏷️</span>
            <span className="pdm-tool-txt">คำนวณส่วนลด</span>
          </button>
          <button type="button" className="btn btn-ghost pdm-tool" aria-haspopup="dialog" onClick={() => setPopup('best')}>
            <span className="pdm-tool-ico" aria-hidden="true">🧮</span>
            <span className="pdm-tool-txt">คำนวณราคาคุ้มสุด</span>
          </button>
        </div>

        {popup === 'history' && (
          <PopupLayer title="ประวัติราคา" onClose={closePopup}>
            <PriceHistory productId={product.id} />
          </PopupLayer>
        )}
        {popup === 'best' && (
          <PopupLayer title="คำนวณราคาคุ้มสุด" onClose={closePopup}>
            <BestPriceCalculator levels={tierLevels} />
          </PopupLayer>
        )}
        {popup === 'discount' && pricing && (
          <DiscountPopup
            defaultBase={lineTotal}
            unitName={tierUnitName}
            baseUnitsPerUnit={pricing.baseUnitsPerUnit}
            qty={addQty}
            baseUnitName={tierBaseName}
            onClose={closePopup}
          />
        )}
        {popup === 'cost' && canEdit && pricing && (
          <CostMarginPopup
            productId={product.id}
            levels={tierLevels}
            pricing={pricing}
            unitName={tierUnitName}
            baseUnitName={tierBaseName}
            onClose={closePopup}
          />
        )}

        {canEdit && (
          <div className="pdm-actions">
            <button type="button" className="btn btn-ghost" onClick={() => onDuplicate(product)}>ทำสำเนา</button>
            <button type="button" className="btn btn-ghost" onClick={() => onEdit(product)}>แก้ไข</button>
            <button type="button" className="btn btn-danger-soft" onClick={() => onDelete(product)}>ย้ายไปถังขยะ</button>
          </div>
        )}
      </div>
    )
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