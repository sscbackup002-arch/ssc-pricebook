import { useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { addDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { levelsEqual } from '../utils/format'
import { buildHeaderMap, hasRequiredColumns, rowFromRaw } from '../utils/importParser'
import { collectNewCategoryEntries, collectNewNames, unitsOf } from '../utils/productTaxonomy'
import ImportPreviewModal from './ImportPreviewModal'
import { smartParseFile } from '../utils/smartImporter'

function levelsToRowFields(levels, maxLevels) {
  const row = {}
  for (let i = 0; i < maxLevels; i++) {
    const lvl = levels?.[i]
    row[`หน่วย${i + 1}`] = lvl?.unitName || ''
    row[`ราคา${i + 1}`] = lvl ? lvl.price : ''
    row[`จำนวนต่อหน่วยถัดไป${i + 1}`] = lvl && lvl.qtyToNext ? lvl.qtyToNext : ''
  }
  return row
}

// รวมแถวที่มี "รหัสสินค้า" เดียวกันให้กลายเป็นสินค้าเดียวที่มีหลายเบอร์ (variants)
// ถ้าทุกเบอร์ในกลุ่มราคาเท่ากันหมด จะใช้ราคาหลักร่วมกัน (ไม่ต้องพกราคาซ้ำในแต่ละเบอร์)
// ถ้าราคาต่างกัน แต่ละเบอร์จะเก็บราคาของตัวเอง
function groupRows(rows) {
  const valid = rows.filter((r) => r.name && r.levels.length > 0)
  const byCode = new Map()
  const standalone = []

  valid.forEach((r) => {
    if (r.code) {
      if (!byCode.has(r.code)) byCode.set(r.code, [])
      byCode.get(r.code).push(r)
    } else {
      standalone.push(r)
    }
  })

  const products = []

  byCode.forEach((groupRows) => {
    if (groupRows.length === 1) {
      const r = groupRows[0]
      products.push({
        code: r.code,
        name: r.name,
        number: r.number,
        size: r.size,
        category: r.category,
        note: r.note,
        levels: r.levels,
        variants: []
      })
      return
    }
    const first = groupRows[0]
    const allSamePrice = groupRows.every((r) => levelsEqual(r.levels, first.levels))
    products.push({
      code: first.code,
      name: first.name,
      number: '',
      size: '',
      category: first.category,
      note: first.note,
      levels: allSamePrice ? first.levels : [],
      variants: groupRows.map((r) => ({
        id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        number: r.number,
        size: r.size,
        useOwnPrice: !allSamePrice,
        levels: allSamePrice ? null : r.levels
      }))
    })
  })

  standalone.forEach((r) => {
    products.push({
      code: r.code,
      name: r.name,
      number: r.number,
      size: r.size,
      category: r.category,
      note: r.note,
      levels: r.levels,
      variants: []
    })
  })

  return products
}

function productToRows(product, maxLevels) {
  const base = {
    รหัสสินค้า: product.code || '',
    ชื่อสินค้า: product.name || '',
    หมวดหมู่: product.category || '',
    หมายเหตุ: product.note || ''
  }
  if (product.variants?.length) {
    return product.variants.map((v) => ({
      ...base,
      เบอร์: v.number || '',
      ขนาด: v.size || '',
      ...levelsToRowFields(v.useOwnPrice ? v.levels : product.levels, maxLevels)
    }))
  }
  return [
    { ...base, เบอร์: product.number || '', ขนาด: product.size || '', ...levelsToRowFields(product.levels, maxLevels) }
  ]
}

// อ่านไฟล์ .xlsx / .xls / .csv ทั้งหมดด้วยไลบรารีเดียว (SheetJS) เพื่อรองรับไฟล์ Excel จริง ๆ
// ไม่ใช่แค่ CSV — เดิมระบบพังเพราะพยายามอ่านไฟล์ .xlsx เป็นข้อความ CSV ตรง ๆ ทำให้หัวคอลัมน์ไม่ตรงกันเลย
async function readRowsFromFile(file) {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false })
}

export default function CsvTools({ units, categories }) {
  const fileRef = useRef(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  const [stage, setStage] = useState('idle') // idle | preview
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState(null) // { products, totalRows, usableRows, unmatchedHeaders }
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importData, setImportData] = useState(null)

  const exportCsv = async () => {
    setBusy(true)
    setStatus('กำลังเตรียมไฟล์...')
    try {
      const snap = await getDocs(collection(db, 'products'))
      const products = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.deletedAt)
      const maxLevels = Math.max(
        4,
        ...products.flatMap((p) => [p.levels?.length || 0, ...(p.variants || []).map((v) => v.levels?.length || 0)])
      )
      const rows = products.flatMap((p) => productToRows(p, maxLevels))
      const csv = Papa.unparse(rows)
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `price-list-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      setStatus(`ส่งออกสำเร็จ ${rows.length} แถว`)
    } catch (e) {
      setStatus('เกิดข้อผิดพลาด: ' + e.message)
    }
    setBusy(false)
  }

  const resetImport = () => {
    setStage('idle')
    setPreview(null)
    setFileName('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStatus('')
    setBusy(true)
    try {
      // Fetch existing products to help detect updates
      const snap = await getDocs(collection(db, 'products'))
      const existingProducts = snap.docs.map((d) => ({ sku: d.data().sku }))

      const parsed = await smartParseFile(file, existingProducts)
      // parsed: { detectedColumns, products, categories, summary }
      setImportData(parsed)
      setFileName(file.name)
      setImportModalOpen(true)
    } catch (err) {
      setStatus('อ่านไฟล์ไม่สำเร็จ: ' + err.message)
    }
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  const confirmImport = async (data) => {
    const previewData = data || importData
    if (!previewData && !preview) return
    setBusy(true)
    setStatus('กำลังนำเข้า...')
    try {
      const products = (previewData && previewData.products) || (preview && preview.products)

      // Map products to shapes expected by productTaxonomy helpers
      const mappedForTax = products.map((p) => ({
        category: p.main_category || p.category,
        subCategory: p.sub_category || p.subCategory,
        units: p.units || p.levels || []
      }))

      const existingCategoryList = categories || []
      const existingUnitNames = units?.map((u) => u.name) || []

      const newCategoryEntries = collectNewCategoryEntries(mappedForTax, existingCategoryList)
      const newUnitNames = collectNewNames(mappedForTax, existingUnitNames, (p) => (p.units || []).map((u) => u.unit || u.unitName))

      for (const entry of newCategoryEntries) {
        await addDoc(collection(db, 'categories'), {
          name: entry.name,
          parentCategory: entry.parentCategory,
          createdAt: serverTimestamp()
        })
      }
      for (const name of newUnitNames) {
        await addDoc(collection(db, 'units'), { name, createdAt: serverTimestamp() })
      }

      let count = 0
      for (const product of products) {
        await addDoc(collection(db, 'products'), {
          ...product,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
        count++
      }

      const extras = []
      if (newCategoryEntries.length) extras.push(`เพิ่มหมวดหมู่ใหม่ ${newCategoryEntries.length} รายการ`)
      if (newUnitNames.length) extras.push(`เพิ่มหน่วยใหม่ ${newUnitNames.length} รายการ`)
      setStatus(`นำเข้าสำเร็จ ${count} รายการ${extras.length ? ' — ' + extras.join(', ') : ''}`)
      setImportModalOpen(false)
      setImportData(null)
      resetImport()
    } catch (e) {
      setStatus('เกิดข้อผิดพลาดตอนนำเข้า: ' + e.message)
    }
    setBusy(false)
  }

  if (stage === 'preview' && preview) {
    return (
      <div className="stack">
        <p className="muted small">ไฟล์: {fileName}</p>
        <p>
          พบ {preview.totalRows} แถวในไฟล์ — ใช้ได้ {preview.usableRows} แถว
          {preview.totalRows !== preview.usableRows && ` (ข้าม ${preview.totalRows - preview.usableRows} แถวที่ไม่มีชื่อหรือราคา)`}
        </p>
        <p>
          จะสร้างสินค้า <strong>{preview.products.length}</strong> รายการ
        </p>
        {preview.unmatchedHeaders.length > 0 && (
          <p className="muted small">คอลัมน์ที่ระบบไม่ได้ใช้: {preview.unmatchedHeaders.join(', ')}</p>
        )}

        <div className="csv-preview-list">
          {preview.products.slice(0, 5).map((p, i) => (
            <div key={i} className="csv-preview-row">
              <strong>{p.name}</strong>
              {p.code && ` (${p.code})`}
              {p.category && ` · ${p.category}`}
              {p.variants?.length
                ? ` — ${p.variants.length} เบอร์`
                : p.levels?.[0] && ` — ${p.levels[0].unitName} ฿${p.levels[0].price}`}
            </div>
          ))}
          {preview.products.length > 5 && (
            <p className="muted small">...และอีก {preview.products.length - 5} รายการ</p>
          )}
        </div>

        {status && <p className="muted small">{status}</p>}

        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={resetImport} disabled={busy}>
            ยกเลิก
          </button>
          <button type="button" className="btn btn-primary" onClick={confirmImport} disabled={busy}>
            {busy ? 'กำลังนำเข้า...' : `ยืนยันนำเข้า ${preview.products.length} รายการ`}
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="stack">
        <div className="form-actions csv-actions">
          <button className="btn btn-ghost" onClick={exportCsv} type="button" disabled={busy}>
            ⬇ ส่งออก CSV
          </button>
          <label className="btn btn-ghost csv-upload-label">
            ⬆ นำเข้าจาก Excel/CSV
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFile}
              style={{ display: 'none' }}
              disabled={busy}
            />
          </label>
        </div>
        {status && <p className="muted small">{status}</p>}
        <p className="hint small">
          รองรับไฟล์ .xlsx, .xls และ .csv — ระบบตรวจจับคอลัมน์ให้อัตโนมัติ ไม่ต้องตั้งชื่อหัวคอลัมน์ตรงเป๊ะ
          รู้จักทั้ง "รหัสสินค้า/รหัส/SKU", "ชื่อสินค้า/ชื่อ/Name", "หมวดหมู่/Category" ฯลฯ
          และคอลัมน์ราคาแบบ "หน่วย1, ราคา1, จำนวนต่อหน่วยถัดไป1, หน่วย2, ราคา2, ..." ไปได้ไม่จำกัดจำนวน Step
          <br />
          <strong>ถ้าสินค้าตัวเดียวกันมีหลายเบอร์:</strong> ใส่ "รหัสสินค้า" เดียวกันซ้ำหลายแถว
          แล้วเปลี่ยนแค่ "เบอร์"/"ขนาด"/ราคาในแต่ละแถว ระบบจะรวมเป็นสินค้าเดียวที่มีหลายเบอร์ให้อัตโนมัติ
          (ถ้าราคาทุกเบอร์เท่ากันหมด จะใช้ราคาร่วมกัน ไม่ซ้ำซ้อน)
          <br />
          <strong>หมวดหมู่/หน่วยใหม่ที่เจอในไฟล์</strong> จะถูกเพิ่มเข้ารายการที่ตั้งไว้ล่วงหน้าให้อัตโนมัติ —
          กดเลือกไฟล์แล้วระบบจะแสดงตัวอย่างให้ตรวจก่อนนำเข้าจริงเสมอ
        </p>
      </div>

      <ImportPreviewModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onConfirm={() => confirmImport(importData)}
        importData={importData}
      />
    </>
  )
}
