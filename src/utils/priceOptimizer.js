// หา "บันไดราคาที่คุ้มสุด" สำหรับจำนวนที่ต้องการ (นับเป็นหน่วยฐาน)
// ใช้หลักการ DP แบบ "unbounded knapsack แบบซื้อเกินได้" — บางทีซื้อแพ็คใหญ่เกินจำนวนที่ขอ
// นิดหน่อยกลับถูกกว่าซื้อของเล็กให้พอดีเป๊ะ ฟังก์ชันนี้จะหาทางที่ถูกที่สุดให้จริง ๆ


import { baseUnitsPerLevel, round2, tierPricing } from './tierPricing'

export { baseUnitsPerLevel }

// Upper bound on the requested quantity so the DP table stays small
export const MAX_COMBO_QTY = 5000

// levels[i].price is the price PER BASE UNIT at that step; one unit of step i costs perBase x sizes[i]
export function cheapestCombo(levels, targetBaseQty) {
  const target = Math.max(0, Math.floor(Number(targetBaseQty) || 0))
  if (!levels?.length || target <= 0 || target > MAX_COMBO_QTY) return null

  const sizes = baseUnitsPerLevel(levels)
  const pricing = levels.map((l) => tierPricing(l, levels))
  const unitCosts = pricing.map((p) => p.total)
  // skip steps without a usable price
  const usable = unitCosts.map((c) => c > 0)
  if (!usable.some(Boolean)) return null

  // dp[q] = lowest cost to buy AT LEAST q base units
  const dp = new Array(target + 1).fill(Infinity)
  const choice = new Array(target + 1).fill(-1)
  dp[0] = 0

  for (let q = 1; q <= target; q++) {
    for (let i = 0; i < levels.length; i++) {
      if (!usable[i]) continue
      const remain = Math.max(0, q - sizes[i])
      const cost = round2(dp[remain] + unitCosts[i])
      if (cost < dp[q]) {
        dp[q] = cost
        choice[q] = i
      }
    }
  }

  if (!Number.isFinite(dp[target])) return null

  const counts = new Array(levels.length).fill(0)
  let q = target
  while (q > 0) {
    const i = choice[q]
    if (i === -1) break
    counts[i] += 1
    q = Math.max(0, q - sizes[i])
  }

  const items = levels
    .map((l, i) => ({ unitName: l.unitName, price: unitCosts[i], count: counts[i], baseUnits: sizes[i] * counts[i] }))
    .filter((it) => it.count > 0)

  const totalPrice = round2(items.reduce((sum, it) => sum + it.price * it.count, 0))
  const totalBaseUnits = items.reduce((sum, it) => sum + it.baseUnits, 0)
  const baseLevel = levels[levels.length - 1]
  // buying every piece at the base-unit step
  const naivePrice = round2(target * pricing[levels.length - 1].perBase)

  return {
    items,
    totalPrice,
    totalBaseUnits,
    extraBaseUnits: totalBaseUnits - target,
    baseUnitName: baseLevel.unitName,
    naivePrice,
    savings: round2(naivePrice - totalPrice)
  }
}