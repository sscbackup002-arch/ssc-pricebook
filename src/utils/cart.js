import { baseUnitsPerLevel } from './priceOptimizer'
import { getStockTotal, hasTrackedStock } from '../stock/stockModel'

export function sellableTiers(product) {
  const productId = product?.id || 'unknown-product'
  if (product.variants?.length) {
    return product.variants.flatMap((variant) => {
      const levels = variant.useOwnPrice ? variant.levels : product.levels
      const sizes = baseUnitsPerLevel(levels || [])
      const label = [variant.number, variant.size].filter(Boolean).join(' ') || 'ไม่ระบุเบอร์'
      return (levels || []).map((level, index) => ({
        unitName: level.unitName,
        price: level.price,
        variantLabel: label,
        id: level.id ? `${productId}-${level.id}` : `${productId}-${label}-${level.unitName || 'หน่วย'}-${index}`,
        productId: product.id,
        baseUnitsPerUnit: sizes[index] || 1,
        tracksStock: hasTrackedStock(product)
      }))
    })
  }
  const sizes = baseUnitsPerLevel(product.levels || [])
  return (product.levels || []).map((level, index) => ({
    unitName: level.unitName,
    price: level.price,
    variantLabel: null,
    id: level.id ? `${productId}-${level.id}` : `${productId}-${level.unitName || 'หน่วย'}-${index}`,
    productId: product.id,
    baseUnitsPerUnit: sizes[index] || 1,
    tracksStock: hasTrackedStock(product)
  }))
}

export function addProductToCart(currentCart, product, tier = sellableTiers(product)[0], quantity = 1) {
  if (!tier) return { cart: currentCart, error: `สินค้านี้ยังไม่มีหน่วยหรือราคา: ${product.name}` }
  const baseUnitPrice = Number(tier.price)
  if (!Number.isFinite(baseUnitPrice) || baseUnitPrice <= 0) {
    return { cart: currentCart, error: `ยังไม่ได้ตั้งราคาสินค้า: ${product.name}`, errorCode: 'price-not-set' }
  }
  const qtyToAdd = Math.max(1, Number(quantity) || 1)
  const baseUnitsPerUnit = Number(tier.baseUnitsPerUnit || 1)
  const effectiveUnitPrice = baseUnitPrice * baseUnitsPerUnit

  const availableStock = getStockTotal(product)
  if (tier.tracksStock && availableStock < Number(baseUnitsPerUnit * qtyToAdd)) {
    return { cart: currentCart, error: `สต็อกสินค้าไม่พอ: ${product.name}` }
  }
  const key = `${product.id}-${tier.variantLabel || ''}-${tier.unitName}`
  const existing = currentCart.find((item) => item.key === key)
  if (existing) {
    const max = existing.tracksStock ? Math.floor(existing.availableStock / (existing.baseUnitsPerUnit || 1)) : Infinity
    const nextQty = Math.min(existing.qty + qtyToAdd, max)
    return { cart: currentCart.map((item) => item.key === key ? { ...item, qty: nextQty } : item), error: '' }
  }
  return {
    cart: [...currentCart, {
      key,
      productId: tier.productId,
      productName: product.name,
      tiers: sellableTiers(product),
      tierKey: tier.id,
      baseUnitPrice,
      baseUnitsPerUnit,
      baseUnitName: product.levels?.at(-1)?.unitName || 'ชิ้น',
      unitPrice: effectiveUnitPrice,
      availableStock: tier.tracksStock ? availableStock : null,
      tracksStock: tier.tracksStock,
      name: tier.variantLabel ? `${product.name} (${tier.variantLabel})` : product.name,
      unitName: tier.unitName,
      price: effectiveUnitPrice,
      qty: qtyToAdd
    }],
    error: ''
  }
}