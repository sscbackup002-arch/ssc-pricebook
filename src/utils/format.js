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

// เทียบว่าบันไดราคาสองชุดเหมือนกันหรือไม่ (ไม่สนใจ id ที่สุ่มมา) — ใช้ตอนนำเข้า CSV
// เพื่อตรวจว่าเบอร์ต่าง ๆ ของสินค้าเดียวกันราคาเท่ากันหมดหรือเปล่า
export function levelsEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false
  return a.every(
    (l, i) => l.unitName === b[i].unitName && Number(l.price) === Number(b[i].price) && (l.qtyToNext || null) === (b[i].qtyToNext || null)
  )
}
