// ตรวจจับอัตโนมัติว่าคอลัมน์ไหนในไฟล์ตรงกับข้อมูลอะไร (รหัสสินค้า/ชื่อ/หมวดหมู่/หน่วย/ราคา ฯลฯ)
// ไม่ต้องพิมพ์หัวคอลัมน์ให้ตรงเป๊ะ ๆ กับที่ระบบกำหนดไว้ — รองรับชื่อคอลัมน์ใกล้เคียงหลายแบบ ทั้งไทย/อังกฤษ

const SINGLE_FIELD_ALIASES = {
  code: ['รหัสสินค้า', 'รหัส', 'sku', 'code', 'productcode', 'itemcode'],
  name: ['ชื่อสินค้า', 'ชื่อ', 'name', 'productname', 'item', 'title', 'สินค้า'],
  number: ['เบอร์', 'เบอร์สินค้า', 'รุ่น', 'model'],
  size: ['ขนาด', 'size', 'ไซส์', 'ไซซ์'],
  category: ['หมวดหมู่', 'หมวด', 'category', 'cat', 'ประเภท'],
  note: ['หมายเหตุ', 'โน้ต', 'note', 'remark', 'comment', 'รายละเอียด'],
  supplierId: ['รหัสผู้จัดจำหน่าย id', 'supplierid', 'supplier_id'],
  supplierName: ['ชื่อผู้จัดจำหน่าย', 'ชื่อบริษัทผู้จำหน่าย', 'supplier', 'suppliername', 'supplier_name', 'บริษัท'],
  supplierCode: ['รหัสผู้จัดจำหน่าย', 'รหัสบริษัท', 'suppliercode', 'supplier_code'],
  stockShelf: ['สต็อกหน้าชั้น', 'stockShelf', 'shelfstock', 'stock_shelf'],
  stockWarehouse: ['สต็อกโกดัง', 'stockWarehouse', 'warehousestock', 'stock_warehouse'],
  lowStockThreshold: ['เกณฑ์สต็อกขั้นต่ำ', 'เกณฑ์แจ้งเตือน', 'lowstockthreshold', 'low_stock_threshold'],
  shelfThreshold: ['เกณฑ์หน้าชั้น', 'shelfthreshold', 'shelf_threshold'],
  warehouseThreshold: ['เกณฑ์โกดัง', 'warehousethreshold', 'warehouse_threshold']
}

// คอลัมน์ที่มีเลขต่อท้าย (หน่วย1, ราคา1, ...) — จับคู่จากส่วนที่เหลือหลังตัดเลขออก ไม่จำกัดว่าไปได้กี่ Step
const LEVEL_FIELD_ALIASES = {
  unit: ['หน่วยนับ', 'หน่วย', 'unit'],
  price: ['ราคา', 'price'],
  qtyToNext: ['จำนวนต่อหน่วยถัดไป', 'จำนวนต่อหน่วย', 'จำนวน', 'qtytonext', 'qty', 'conversion']
}

function normalize(s) {
  return (s ?? '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[\s_\-.]+/g, '')
}

function matchSingleField(normHeader) {
  for (const [field, aliases] of Object.entries(SINGLE_FIELD_ALIASES)) {
    if (aliases.some((a) => normalize(a) === normHeader)) return field
  }
  return null
}

function matchLevelField(normHeader) {
  const m = normHeader.match(/^(.*?)(\d+)$/)
  if (!m) return null
  const [, base, levelStr] = m
  const level = parseInt(levelStr, 10)
  for (const [field, aliases] of Object.entries(LEVEL_FIELD_ALIASES)) {
    if (aliases.some((a) => normalize(a) === base)) return { field, level }
  }
  return null
}

// Also accept headers like "หน่วยนับ" (no trailing number) as level-1 fields
function matchLevelFieldNoNumber(normHeader) {
  for (const [field, aliases] of Object.entries(LEVEL_FIELD_ALIASES)) {
    if (aliases.some((a) => normalize(a) === normHeader)) return { field, level: 1 }
  }
  return null
}

// วิเคราะห์หัวคอลัมน์ในไฟล์ทั้งหมด คืนค่า map (หัวคอลัมน์เดิม -> ความหมาย) และรายชื่อคอลัมน์ที่จับคู่ไม่ได้
export function buildHeaderMap(headers) {
  const map = {}
  const unmatched = []
  headers.forEach((h) => {
    const n = normalize(h)
    if (!n) return
    const single = matchSingleField(n)
    if (single) {
      map[h] = { type: 'single', field: single }
      return
    }
    let lvl = matchLevelField(n)
    if (!lvl) lvl = matchLevelFieldNoNumber(n)
    if (lvl) {
      map[h] = { type: 'level', field: lvl.field, level: lvl.level }
      return
    }
    unmatched.push(h)
  })
  return { map, unmatched }
}

// แปลงแถวดิบ (key = หัวคอลัมน์เดิมในไฟล์) ให้เป็นรูปแบบสินค้ามาตรฐาน โดยใช้ผลจาก buildHeaderMap
export function rowFromRaw(raw, headerMap) {
  const out = { code: '', name: '', number: '', size: '', category: '', note: '' }
  const levelsByIndex = {}

  Object.entries(headerMap).forEach(([header, info]) => {
    const value = raw[header]
    if (info.type === 'single') {
      out[info.field] = (value ?? '').toString().trim()
    } else {
      if (!levelsByIndex[info.level]) levelsByIndex[info.level] = {}
      levelsByIndex[info.level][info.field] = value
    }
  })

  const levels = Object.keys(levelsByIndex)
    .map(Number)
    .sort((a, b) => a - b)
    .map((idx) => {
      const lvl = levelsByIndex[idx]
      const unitName = (lvl.unit ?? '').toString().trim()
      if (!unitName) return null
      return {
        id: `lvl-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        unitName,
        price: Number(lvl.price) || 0,
        qtyToNext: Number(lvl.qtyToNext) || null
      }
    })
    .filter(Boolean)

  if (levels.length) levels[levels.length - 1].qtyToNext = null

  ;['stockShelf', 'stockWarehouse', 'lowStockThreshold', 'shelfThreshold', 'warehouseThreshold'].forEach((field) => {
    if (out[field] !== undefined && out[field] !== '') out[field] = Number(out[field]) || 0
  })
  if (out.stockShelf !== undefined || out.stockWarehouse !== undefined) {
    out.stock = (Number(out.stockShelf) || 0) + (Number(out.stockWarehouse) || 0)
  }

  return { ...out, levels }
}

export function hasRequiredColumns(headerMap) {
  const values = Object.values(headerMap)
  const hasName = values.some((m) => m.type === 'single' && m.field === 'name')
  const hasUnit = values.some((m) => m.type === 'level' && m.field === 'unit')
  return { hasName, hasUnit, ok: hasName && hasUnit }
}
