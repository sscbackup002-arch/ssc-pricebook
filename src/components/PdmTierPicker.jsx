import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import PopupLayer from './PopupLayer'
import { tierPricing, perBaseText, bundleText, shortUnitLabel } from '../utils/tierPricing'

const SEARCH_THRESHOLD = 8
const tierKey = (tier) => tier.id || `${tier.unitName}-${tier.price}`

function TierList({ tiers, selectedId, baseNameOf, onPick }) {
  const [query, setQuery] = useState('')
  const listRef = useRef(null)
  const showSearch = tiers.length > SEARCH_THRESHOLD
  const hasVariants = tiers.some((t) => t.variantLabel)

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return tiers
    return tiers.filter((t) => `${t.unitName || ''} ${t.variantLabel || ''}`.toLowerCase().includes(q))
  }, [tiers, query])

  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, tiers.findIndex((t) => t.id === selectedId)))

  useEffect(() => {
    setActiveIndex((i) => Math.min(Math.max(0, i), Math.max(0, visible.length - 1)))
  }, [visible.length])

  // Open scrolled to the current selection
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' })
  }, [])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const onKeyDown = (e) => {
    if (!visible.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => (i + 1) % visible.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => (i - 1 + visible.length) % visible.length)
    } else if (e.key === 'Home' && !showSearch) {
      e.preventDefault()
      setActiveIndex(0)
    } else if (e.key === 'End' && !showSearch) {
      e.preventDefault()
      setActiveIndex(visible.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      onPick(visible[activeIndex])
    }
  }

  const activeId = visible[activeIndex] ? `pdm-opt-${visible[activeIndex].id}` : undefined
  let lastGroup = null

  return (
    <div onKeyDown={onKeyDown}>
      {showSearch && (
        <input
          type="search"
          className="pdm-tier-search"
          placeholder="ค้นหาหน่วย"
          aria-label="ค้นหาหน่วย"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-controls="pdm-tier-listbox"
          aria-activedescendant={activeId}
          data-autofocus
        />
      )}
      <div
        id="pdm-tier-listbox"
        ref={listRef}
        className="pdm-tier-list"
        role="listbox"
        aria-label="ระดับราคา"
        tabIndex={showSearch ? -1 : 0}
        aria-activedescendant={showSearch ? undefined : activeId}
        data-autofocus={showSearch ? undefined : true}
      >
        {visible.length === 0 && <p className="muted small">ไม่พบหน่วยที่ค้นหา</p>}
        {visible.map((tier, index) => {
          const pricing = tierPricing(tier)
          const baseName = baseNameOf(tier)
          const unitName = shortUnitLabel(tier.unitName) || 'ไม่ระบุหน่วย'
          const selected = tier.id === selectedId
          const showGroup = hasVariants && tier.variantLabel !== lastGroup
          lastGroup = tier.variantLabel
          return (
            <Fragment key={tierKey(tier)}>
              {showGroup && (
                <div role="presentation" className="pdm-tier-group">
                  {tier.variantLabel || 'ไม่ระบุเบอร์'}
                </div>
              )}
              <div
                id={`pdm-opt-${tier.id}`}
                role="option"
                aria-selected={selected}
                data-active={index === activeIndex}
                className={`pdm-tier-option ${selected ? 'selected' : ''} ${index === activeIndex ? 'active' : ''}`}
                onClick={() => onPick(tier)}
                onMouseMove={() => index !== activeIndex && setActiveIndex(index)}
              >
                <span className="pdm-tier-option-top">
                  <span className="pdm-tier-option-unit">{unitName}</span>
                  <strong className="pdm-tier-option-price">{perBaseText(pricing, baseName)}</strong>
                  {selected && <span className="pdm-tier-check" aria-hidden="true">✓</span>}
                </span>
                {!pricing.isBaseUnit && <small>{bundleText(pricing, baseName, unitName, { full: true })}</small>}
              </div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

// Dark price box; opens a popup to pick another price step
export default function PdmTierPicker({ tiers, selectedTier, baseNameOf, onSelect, missingUnit = false }) {
  const [open, setOpen] = useState(false)
  const multiple = tiers.length > 1

  if (!selectedTier) {
    return (
      <div className="pdm-price pdm-price--empty">
        <span className="pdm-price-sub">ยังไม่ตั้งราคา</span>
      </div>
    )
  }

  const pricing = tierPricing(selectedTier)
  const baseName = baseNameOf(selectedTier)
  const hasPrice = Number.isFinite(Number(selectedTier.price)) && Number(selectedTier.price) > 0
  const unitName = shortUnitLabel(selectedTier.unitName) || 'ไม่ระบุหน่วย'
  const bundle = hasPrice ? bundleText(pricing, baseName, unitName) : ''

  return (
    <>
      <button
        type="button"
        className={`pdm-price ${multiple ? 'pdm-price--clickable' : ''} ${!hasPrice ? 'pdm-price--empty' : ''} ${missingUnit ? 'pdm-price--unit-missing' : ''}`}
        aria-haspopup={multiple ? 'dialog' : undefined}
        aria-expanded={multiple ? open : undefined}
        onClick={() => multiple && setOpen(true)}
      >
        <span className="pdm-price-main">
          {selectedTier.variantLabel && <span className="pdm-price-variant">{selectedTier.variantLabel}</span>}
          {hasPrice
            ? <strong className="pdm-price-amount">{perBaseText(pricing, baseName)}</strong>
            : <span className="pdm-price-sub">ยังไม่ตั้งราคา</span>}
          {bundle && <span className="pdm-price-sub">{bundle}</span>}
        </span>
        {multiple && <span className="pdm-price-arrow" aria-hidden="true">▾</span>}
      </button>

      {multiple && open && (
        <PopupLayer title="เลือกระดับราคา" onClose={() => setOpen(false)}>
          <TierList
            tiers={tiers}
            selectedId={selectedTier.id}
            baseNameOf={baseNameOf}
            onPick={(tier) => {
              onSelect(tierKey(tier))
              setOpen(false)
            }}
          />
        </PopupLayer>
      )}
    </>
  )
}
