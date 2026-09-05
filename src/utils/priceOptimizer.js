// หา "บันไดราคาที่คุ้มสุด" สำหรับจำนวนที่ต้องการ (นับเป็นหน่วยฐาน)
// ใช้หลักการ DP แบบ "unbounded knapsack แบบซื้อเกินได้" — บางทีซื้อแพ็คใหญ่เกินจำนวนที่ขอ
// นิดหน่อยกลับถูกกว่าซื้อของเล็กให้พอดีเป๊ะ ฟังก์ชันนี้จะหาทางที่ถูกที่สุดให้จริง ๆ

// คำนวณว่า 1 หน่วยของแต่ละ level เท่ากับกี่หน่วยฐาน (level สุดท้าย = หน่วยฐาน เสมอ)
export function baseUnitsPerLevel(levels) {
  const sizes = new Array(levels.length)
  sizes[levels.length - 1] = 1
  for (let i = levels.length - 2; i >= 0; i--) {
    sizes[i] = (Number(levels[i].qtyToNext) || 1) * sizes[i + 1]
  }
  return sizes
}

export function cheapestCombo(levels, targetBaseQty) {
  const target = Math.max(0, Math.floor(Number(targetBaseQty) || 0))
  if (!levels?.length || target <= 0) return null

  const sizes = baseUnitsPerLevel(levels)
  const prices = levels.map((l) => Number(l.price) || 0)

  // dp[q] = ต้นทุนต่ำสุดในการซื้อให้ได้ "อย่างน้อย" q หน่วยฐาน
  const dp = new Array(target + 1).fill(Infinity)
  const choice = new Array(target + 1).fill(-1)
  dp[0] = 0

  for (let q = 1; q <= target; q++) {
    for (let i = 0; i < levels.length; i++) {
      const remain = Math.max(0, q - sizes[i])
      const cost = dp[remain] + prices[i]
      if (cost < dp[q]) {
        dp[q] = cost
        choice[q] = i
      }
    }
  }

  if (!Number.isFinite(dp[target])) return null

  // ย้อนรอยเพื่อนับจำนวนที่ต้องซื้อแต่ละ level
  const counts = new Array(levels.length).fill(0)
  let q = target
  while (q > 0) {
    const i = choice[q]
    if (i === -1) break
    counts[i] += 1
    q = Math.max(0, q - sizes[i])
  }

  const items = levels
    .map((l, i) => ({ unitName: l.unitName, price: prices[i], count: counts[i], baseUnits: sizes[i] * counts[i] }))
    .filter((it) => it.count > 0)

  const totalPrice = items.reduce((sum, it) => sum + it.price * it.count, 0)
  const totalBaseUnits = items.reduce((sum, it) => sum + it.baseUnits, 0)
  const baseLevel = levels[levels.length - 1]
  const naivePrice = target * (Number(baseLevel.price) || 0)

  return {
    items,
    totalPrice,
    totalBaseUnits,
    extraBaseUnits: totalBaseUnits - target,
    baseUnitName: baseLevel.unitName,
    naivePrice,
    savings: naivePrice - totalPrice
  }
}
