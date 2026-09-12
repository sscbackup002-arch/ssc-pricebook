import { formatBaht } from './format'

// หาสถานะ/ข้อความราคาที่ควรโชว์แทนสินค้าหนึ่งชิ้น รองรับทั้งสินค้าปกติและสินค้าที่มีหลายเบอร์
export function productPriceStatus(product) {
  const hasSharedPrice = product.levels?.some((l) => Number(l.price) > 0)
  const hasVariants = product.variants?.length > 0
  const cheapest = product.levels?.[product.levels.length - 1]

  const pending = !(hasSharedPrice || hasVariants)

  if (hasSharedPrice) {
    return { pending, hasPrice: true, priceText: `฿${formatBaht(cheapest.price)} / ${cheapest.unitName}` }
  }

  if (hasVariants) {
    const prices = product.variants
      .map((v) => (v.useOwnPrice ? v.levels : product.levels)?.at(-1)?.price)
      .map(Number)
      .filter((p) => p > 0)
    if (prices.length > 0) {
      return { pending, hasPrice: true, priceText: `เริ่มต้น ฿${formatBaht(Math.min(...prices))}` }
    }
  }

  return { pending, hasPrice: false, priceText: 'ยังไม่ตั้งราคา' }
}
