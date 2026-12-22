import { useEffect, useMemo, useState } from 'react'
import PriceHistory from './PriceHistory'
import BestPriceCalculator from './BestPriceCalculator'
import CostMargin from './CostMargin'
import PdmTierPicker from './PdmTierPicker'
import PopupLayer from './PopupLayer'
import DiscountPopup from './DiscountPopup'
import CostMarginPopup from './CostMarginPopup'
import ProductGallery from './ProductGallery'
import ProductImageViewer from './ProductImageViewer'
import Icon from './Icon'
import ImageCropEditor from './ImageCropEditor'
import { useAuth } from '../context/AuthContext'
import { sellableTiers } from '../utils/cart'
import { levelsForTier, round2, shortUnitLabel, tierPricing } from '../utils/tierPricing'
import { formatBaht } from '../utils/format'
import { canvasToProductDataUrl, imageDocumentSize } from '../utils/image'
import { getStockTotal, hasTrackedStock } from '../stock/stockModel'

export default function ProductDetailPanel({ product, onEdit, onDelete, onDuplicate, onStockChange, onImagesChange, onAddToCart, layout = 'default' }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [showHistory, setShowHistory] = useState(false)
  const [showCalc, setShowCalc] = useState(false)
  const [showCost, setShowCost] = useState(false)
  const [addQty, setAddQty] = useState(1)
  const [selectedTierKey, setSelectedTierKey] = useState(null)
  const [addToast, setAddToast] = useState(false)
  const [popup, setPopup] = useState(null)
  const [activeImageIndex, setActiveImageIndex] = useState(0)
  const [showImageViewer, setShowImageViewer] = useState(false)
  const [editingImage, setEditingImage] = useState(null)
  const [imageUndo, setImageUndo] = useState(null)
  const [imageMessage, setImageMessage] = useState('')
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

  useEffect(() => {
    setActiveImageIndex(0)
    setShowImageViewer(false)
    setEditingImage(null)
    setImageUndo(null)
    setImageMessage('')
  }, [product?.id])

  useEffect(() => {
    if (!imageUndo) return undefined
    const timeout = window.setTimeout(() => setImageUndo(null), 8000)
    return () => window.clearTimeout(timeout)
  }, [imageUndo])

  const stockTotal = getStockTotal(product)
  const hasStock = hasTrackedStock(product)
  const lowStock =
    hasStock && product.lowStockThreshold !== null && product.lowStockThreshold !== undefined
      ? stockTotal <= Number(product.lowStockThreshold)
      : false

  const adjustStock = (delta) => {
    onStockChange(product, delta)
  }

  if (layout === 'modal') {
    const images = (Array.isArray(product.images) ? product.images.filter(Boolean) : [])
    if (!images.length && product.image) images.push(product.image)
    const cover = images[activeImageIndex]
    const hasPrice = tiers.some((tier) => Number.isFinite(Number(tier.price)) && Number(tier.price) > 0)
    const selectedTierHasPrice = Number.isFinite(Number(selectedTier?.price)) && Number(selectedTier.price) > 0
    const pricing = selectedTierHasPrice ? tierPricing(selectedTier) : null
    const tierLevels = levelsForTier(product, selectedTier)
    const tierUnitMissing = !String(selectedTier?.unitName || '').trim()
    const baseUnitMissing = !String(tierLevels.at(-1)?.unitName || '').trim()
    const baseNameOf = (tier) => levelsForTier(product, tier).at(-1)?.unitName || 'ไม่ระบุหน่วย'
    const tierBaseName = shortUnitLabel(selectedTier ? baseNameOf(selectedTier) : baseUnitName) || 'ไม่ระบุหน่วย'
    const tierUnitName = shortUnitLabel(selectedTier?.unitName) || 'ไม่ระบุหน่วย'
    const lineTotal = pricing ? round2(pricing.total * addQty) : 0
    const qtySummary = pricing
      ? pricing.isBaseUnit
        ? `${addQty} ${tierUnitName} = ฿${formatBaht(lineTotal)}`
        : `${addQty} ${tierUnitName} = ${addQty * pricing.baseUnitsPerUnit} ${tierBaseName} = ฿${formatBaht(lineTotal)}`
      : ''
    const closePopup = () => setPopup(null)
    const priceTooltip = 'ต้องตั้งราคาก่อน'

    return (
      <div className="pdm">
        <div className="pdm-top">
          <div className={`pdm-image ${cover ? '' : 'pdm-image--empty'}`}>
            {cover ? (
              <>
                <button
                  type="button"
                  className="pdm-image-open"
                  onClick={() => setShowImageViewer(true)}
                  aria-label="เปิดดูรูปสินค้าเต็มจอ"
                >
                  <img src={cover} alt={product.name} width="400" height="400" loading="lazy" decoding="async" />
                </button>
                {canEdit && onImagesChange && (
                  <button
                    type="button"
                    className="icon-btn pdm-image-adjust"
                    onClick={() => setEditingImage({ index: activeImageIndex, source: cover })}
                    aria-label="ปรับภาพสินค้า"
                    title="ปรับภาพ"
                  >
                    <Icon name="edit" size={17} />
                  </button>
                )}
              </>
            ) : (
              <span className="pdm-image-empty" aria-hidden="true"><Icon name="image" size={32} /></span>
            )}
            {images.length > 1 && (
              <div className="pdm-image-dots" role="group" aria-label="เลือกรูปสินค้า">
                {images.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    className={`pdm-image-dot ${index === activeImageIndex ? 'is-active' : ''}`}
                    onClick={() => setActiveImageIndex(index)}
                    aria-label={`รูปที่ ${index + 1} จาก ${images.length}`}
                    aria-current={index === activeImageIndex ? 'true' : undefined}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="pdm-right">
            <div className="pdm-price-slot">
              {hasPrice ? (
                <PdmTierPicker
                  tiers={tiers}
                  selectedTier={selectedTier}
                  baseNameOf={baseNameOf}
                  onSelect={setSelectedTierKey}
                  missingUnit={tierUnitMissing || baseUnitMissing}
                />
              ) : (
                <div className="pdm-price pdm-price--empty">
                  <span className="pdm-price-sub">ยังไม่ตั้งราคา</span>
                </div>
              )}
            </div>

            {onAddToCart && (
              <div className="pdm-cart">
                <div className="pdm-cart-row">
                  <div className="pdm-qty">
                    <span className={`pdm-qty-label ${tierUnitMissing ? 'pdm-unit-missing' : ''}`}>จำนวน ({tierUnitName})</span>
                    <div className="pdm-qty-controls">
                      <button type="button" className="pdm-qty-btn" aria-label="ลดจำนวน" onClick={() => setAddQty((q) => Math.max(1, q - 1))} disabled={!pricing}>−</button>
                      <input
                        className="pdm-qty-input"
                        type="number"
                        min="1"
                        inputMode="numeric"
                        value={addQty}
                        onChange={(event) => setAddQty(Math.max(1, Number(event.target.value) || 1))}
                        aria-label="จำนวนที่เพิ่ม"
                        disabled={!pricing}
                      />
                      <button type="button" className="pdm-qty-btn" aria-label="เพิ่มจำนวน" onClick={() => setAddQty((q) => q + 1)} disabled={!pricing}>+</button>
                    </div>
                  </div>
                  <div className="pdm-cart-actions">
                    <button
                      type="button"
                      className={`pdm-add ${addToast ? 'is-success' : ''}`}
                      onClick={() => {
                        onAddToCart(product, selectedTier, addQty)
                        setAddToast(true)
                      }}
                      disabled={!pricing}
                      title={!pricing ? priceTooltip : undefined}
                      aria-label={addToast ? 'เพิ่มลงตะกร้าแล้ว' : 'เพิ่มลงตะกร้า'}
                      aria-live="polite"
                    >
                      {addToast
                        ? <Icon name="check" size={20} />
                        : <span className="pdm-add-cart-icon"><Icon name="shopping-cart" size={20} /><Icon name="plus" size={10} /></span>}
                    </button>
                  </div>
                </div>
                {!pricing && canEdit && (
                  <button type="button" className="btn btn-primary pdm-set-price" onClick={() => onEdit(product)}>
                    ตั้งราคา
                  </button>
                )}
                {!pricing && <p className="pdm-cart-reason">{priceTooltip}จึงเพิ่มลงตะกร้าได้</p>}
              </div>
            )}

            {qtySummary && <p className={`pdm-qty-summary ${tierUnitMissing || baseUnitMissing ? 'pdm-unit-missing' : ''}`} title={qtySummary} aria-live="polite">{qtySummary}</p>}
          </div>
        </div>

        {(product.note || (hasStock && canEdit)) && (
          <div className="pdm-info">
            {product.note && <p className="note" title={product.note}>{product.note}</p>}
            {hasStock && canEdit && (
              <div className="pdm-stock-actions" aria-label="ปรับสต็อก">
                <span>ปรับสต็อก</span>
                <button type="button" className="icon-btn" aria-label="ลดสต็อก" onClick={() => adjustStock(-1)}>−</button>
                <button type="button" className="icon-btn" aria-label="เพิ่มสต็อก" onClick={() => adjustStock(1)}>+</button>
              </div>
            )}
          </div>
        )}

        {showImageViewer && images.length > 0 && (
          <ProductImageViewer
            images={images}
            activeIndex={activeImageIndex}
            onIndexChange={setActiveImageIndex}
            onClose={() => setShowImageViewer(false)}
          />
        )}
        {imageUndo && (
          <button type="button" className="image-edit-undo" onClick={async () => {
            try {
              await onImagesChange(product, imageUndo.images)
              setImageUndo(null)
              setImageMessage('เลิกทำแล้ว')
            } catch (error) {
              setImageMessage(`เลิกทำไม่สำเร็จ: ${error.message}`)
            }
          }}>
            ปรับภาพแล้ว · เลิกทำ
          </button>
        )}
        {imageMessage && <p className="muted small" role="status">{imageMessage}</p>}

        <div className="pdm-tools">
          <button type="button" className="btn btn-secondary pdm-tool" aria-haspopup="dialog" onClick={() => setPopup('history')} title="ดูประวัติราคา">
            <Icon name="history" size={17} className="pdm-tool-ico" />
            <span className="pdm-tool-txt">ดูประวัติราคา</span>
          </button>
          {canEdit && (
            <span className="pdm-tool-wrap" title={!pricing ? priceTooltip : undefined}>
              <button type="button" className="btn btn-secondary pdm-tool" aria-haspopup="dialog" onClick={() => setPopup('cost')} disabled={!pricing} aria-label={`ต้นทุน/กำไร${!pricing ? `: ${priceTooltip}` : ''}`}>
                <Icon name="coins" size={17} className="pdm-tool-ico" />
                <span className="pdm-tool-txt">ต้นทุน/กำไร</span>
              </button>
            </span>
          )}
          <span className="pdm-tool-wrap" title={!pricing ? priceTooltip : undefined}>
            <button type="button" className="btn btn-secondary pdm-tool" aria-haspopup="dialog" disabled={!pricing} onClick={() => setPopup('discount')} aria-label={`คำนวณส่วนลด${!pricing ? `: ${priceTooltip}` : ''}`}>
              <Icon name="tag" size={17} className="pdm-tool-ico" />
              <span className="pdm-tool-txt">คำนวณส่วนลด</span>
            </button>
          </span>
          <span className="pdm-tool-wrap" title={!pricing ? priceTooltip : undefined}>
            <button type="button" className="btn btn-secondary pdm-tool" aria-haspopup="dialog" disabled={!pricing} onClick={() => setPopup('best')} aria-label={`คำนวณราคาคุ้มสุด${!pricing ? `: ${priceTooltip}` : ''}`}>
              <Icon name="calculator" size={17} className="pdm-tool-ico" />
              <span className="pdm-tool-txt">คำนวณราคาคุ้มสุด</span>
            </button>
          </span>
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
            <button type="button" className="btn btn-secondary" onClick={() => onDuplicate(product)}>ทำสำเนา</button>
            <button type="button" className="btn btn-secondary" onClick={() => onEdit(product)}>แก้ไข</button>
            <button type="button" className="btn btn-danger-soft" onClick={() => onDelete(product)}>ย้ายไปถังขยะ</button>
          </div>
        )}
        {editingImage && (
          <ImageCropEditor
            file={editingImage.source}
            initialMode="auto"
            isCover={editingImage.index === 0}
            onSetCover={editingImage.index === 0 ? undefined : async (canvas) => {
              const adjusted = images.map((image, index) => index === editingImage.index ? canvasToProductDataUrl(canvas) : image)
              const nextImages = [...adjusted]
              const [main] = nextImages.splice(editingImage.index, 1)
              nextImages.unshift(main)
              if (imageDocumentSize({ ...product, images: nextImages, image: nextImages[0] || null }) > 900 * 1024) {
                throw new Error('ขนาดข้อมูลสินค้ารวมรูปเกิน 900 KB')
              }
              await onImagesChange(product, nextImages)
              setActiveImageIndex(0)
              setEditingImage(null)
            }}
            onCancel={() => setEditingImage(null)}
            onConfirm={async (canvas) => {
              const nextImages = images.map((image, index) => index === editingImage.index ? canvasToProductDataUrl(canvas) : image)
              const nextProduct = { ...product, images: nextImages, image: nextImages[0] || null }
              if (imageDocumentSize(nextProduct) > 900 * 1024) throw new Error('ขนาดข้อมูลสินค้ารวมรูปเกิน 900 KB')
              await onImagesChange(product, nextImages)
              setImageUndo({ images: [...images] })
              setImageMessage('')
              setEditingImage(null)
            }}
          />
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
            {lowStock && '⚠️ '}สต็อกคงเหลือ: {stockTotal} {product.levels?.at(-1)?.unitName}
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