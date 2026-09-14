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

// ใช้สำหรับตัวเลือกใน UI เท่านั้น ไม่ลบเอกสารซ้ำใน Firestore
export function uniqueByName(entries) {
  const seen = new Set()
  return (entries || []).filter((entry) => {
    const name = typeof entry === 'string' ? entry : entry?.name
    const key = (name || '').trim()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// เหมือน categoriesOf แต่รู้จักหมวดหมู่หลัก/รอง — คืนเป็น {name, parentCategory} เพื่อให้สร้างหมวดหมู่รอง
// ใหม่ผูกกับหมวดหมู่หลักที่ถูกต้องได้ (parentCategory: null = หมวดหมู่หลัก)
export function categoryEntriesOf(product) {
  const entries = []
  if (product.category) entries.push({ name: product.category, parentCategory: null })
  if (product.subCategory) entries.push({ name: product.subCategory, parentCategory: product.category || null })
  return entries
}

// เทียบ (ชื่อ + หมวดหมู่หลัก) กับหมวดหมู่ที่มีอยู่แล้ว คืนเฉพาะคู่ใหม่ที่ยังไม่มี — ใช้แทน collectNewNames
// สำหรับหมวดหมู่โดยเฉพาะ เพราะต้องรู้ parentCategory ด้วย ไม่ใช่แค่ชื่ออย่างเดียวแบบหน่วย
export function collectNewCategoryEntries(products, existingCategories) {
  const key = (name, parent) => `${name.trim()}|${(parent || '').trim()}`
  const existing = new Set((existingCategories || []).map((c) => key(c.name, c.parentCategory)))
  const found = new Map()
  products.forEach((p) => {
    categoryEntriesOf(p).forEach((entry) => {
      const name = (entry.name || '').trim()
      if (!name) return
      const k = key(name, entry.parentCategory)
      if (!existing.has(k) && !found.has(k)) {
        found.set(k, { name, parentCategory: entry.parentCategory || null })
      }
    })
  })
  return [...found.values()]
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
