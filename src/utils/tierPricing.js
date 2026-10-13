import { formatBaht } from './format'

// Price rule: a level's stored price is the price PER BASE UNIT when buying at that step.
// Total for one bigger unit = perBase x base units in that unit.

export const round2 = (value) => Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100

// How many base units one unit of each level contains (last level = base unit)
export function baseUnitsPerLevel(levels) {
  const sizes = new Array(levels.length)
  if (!levels.length) return sizes
  sizes[levels.length - 1] = 1
  for (let i = levels.length - 2; i >= 0; i--) {
    sizes[i] = (Number(levels[i].qtyToNext) || 1) * sizes[i + 1]
  }
  return sizes
}

// Single source of truth for step pricing.
// Pass a sellable tier ({ price, baseUnitsPerUnit }) or a level plus its full levels array.
export function tierPricing(levelOrTier, levels) {
  let units = Number(levelOrTier?.baseUnitsPerUnit)
  if (Array.isArray(levels) && levels.length) {
    let idx = levels.findIndex((l) => l === levelOrTier)
    if (idx < 0 && levelOrTier?.id != null) idx = levels.findIndex((l) => l.id === levelOrTier.id)
    if (idx >= 0) units = baseUnitsPerLevel(levels)[idx]
  }
  if (!Number.isFinite(units) || units < 1) units = 1
  const perBase = round2(levelOrTier?.price)
  return {
    perBase,
    baseUnitsPerUnit: units,
    total: round2(perBase * units),
    isBaseUnit: units <= 1
  }
}

// Levels that belong to the variant a tier came from (falls back to the product levels)
export function levelsForTier(product, tier) {
  if (tier?.variantLabel && product?.variants?.length) {
    const variant = product.variants.find(
      (v) => ([v.number, v.size].filter(Boolean).join(' ') || 'ไม่ระบุเบอร์') === tier.variantLabel
    )
    if (variant) return (variant.useOwnPrice ? variant.levels : product.levels) || []
  }
  return product?.levels || []
}

export function baseUnitNameForTier(product, tier) {
  return levelsForTier(product, tier).at(-1)?.unitName || 'ชิ้น'
}

// Stored unit names may embed a count ("12 กป/กล่อง"); keep only the part after the last "/" for sentences
export function shortUnitLabel(unitName) {
  const name = String(unitName ?? '').trim()
  if (!name.includes('/')) return name
  return name.slice(name.lastIndexOf('/') + 1).trim() || name
}

// "฿335 / กป."
export function perBaseText(pricing, baseUnitName) {
  return `฿${formatBaht(pricing.perBase)} / ${shortUnitLabel(baseUnitName)}`
}

// "12 กป. × ฿335 = ฿4,020 / กล่อง" (null for the base unit). full:true keeps the stored unit name.
export function bundleText(pricing, baseUnitName, unitName, { full = false } = {}) {
  if (pricing.isBaseUnit) return null
  const unit = unitName || 'หน่วย'
  return `${pricing.baseUnitsPerUnit} ${shortUnitLabel(baseUnitName)} × ฿${formatBaht(pricing.perBase)} = ฿${formatBaht(pricing.total)} / ${full ? unit : shortUnitLabel(unit)}`
}
