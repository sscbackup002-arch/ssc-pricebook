export function formatBaht(value) {
  const n = Number(value)
  if (Number.isNaN(n)) return '-'
  return n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

// คำนวณราคาต่อหน่วยฐาน (หน่วยเล็กสุด) จาก levels เพื่อโชว์เปรียบเทียบความคุ้มค่า
export function pricePerBaseUnit(level, levels) {
  const idx = levels.findIndex((l) => l.id === level.id)
  let unitsInBase = 1
  for (let i = idx; i < levels.length - 1; i++) {
    unitsInBase *= Number(levels[i].qtyToNext) || 1
  }
  const price = Number(level.price) || 0
  if (unitsInBase <= 0) return null
  return price / unitsInBase
}
