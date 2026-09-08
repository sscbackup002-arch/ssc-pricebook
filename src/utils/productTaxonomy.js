// ดึงรายชื่อหน่วย/หมวดหมู่ที่สินค้าชิ้นหนึ่งใช้อยู่ (รวมเบอร์ที่ตั้งราคาแยกด้วย)
// ใช้ทั้งตอนนำเข้าไฟล์ Excel/CSV และตอนเพิ่ม/แก้ไขสินค้าด้วยมือในฟอร์ม เพื่อให้พฤติกรรมตรงกัน

export function unitsOf(product) {
  const names = (product.levels || []).map((l) => l.unitName)
  ;(product.variants || []).forEach((v) => {
    if (v.useOwnPrice) (v.levels || []).forEach((l) => names.push(l.unitName))
  })
  return names
}

export function categoriesOf(product) {
  return [product.category]
}

// เทียบชื่อที่พบในสินค้ากับรายชื่อที่มีอยู่แล้ว คืนเฉพาะชื่อใหม่ที่ยังไม่มี (ไม่ซ้ำกันเอง)
export function collectNewNames(products, existingNames, pick) {
  const existing = new Set((existingNames || []).map((n) => n.trim()))
  const found = new Set()
  products.forEach((p) => {
    pick(p).forEach((name) => {
      const trimmed = (name || '').trim()
      if (trimmed && !existing.has(trimmed)) found.add(trimmed)
    })
  })
  return [...found]
}
