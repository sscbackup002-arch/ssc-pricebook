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
import { buildStockFields, getStockSplit, hasTrackedStock } from '../stock/stockModel'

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

function groupRows(rows) {
  return rows.filter((row) => row.name && row.levels.length > 0).map((row) => ({
    code: row.code,
    name: row.name,
    number: row.number,
    size: row.size,
    category: row.category,
    note: row.note,
    supplierName: row.supplierName,
    supplierCode: row.supplierCode,
    stockShelf: row.stockShelf,
    stockWarehouse: row.stockWarehouse,
    lowStockThreshold: row.lowStockThreshold,
    shelfThreshold: row.shelfThreshold,
    warehouseThreshold: row.warehouseThreshold,
    levels: row.levels,
    variants: []
  }))
}

function productToRows(product, maxLevels) {
  const base = {
    รหัสสินค้า: product.code || '',
    ชื่อสินค้า: product.name || '',
    หมวดหมู่: product.category || '',
    หมายเหตุ: product.note || '',
    ชื่อผู้จัดจำหน่าย: product.supplierName || '',
    รหัสผู้จัดจำหน่าย: product.supplierCode || '',
    สต็อกหน้าชั้น: product.stockShelf ?? '',
    สต็อกโกดัง: product.stockWarehouse ?? '',
    เกณฑ์สต็อกขั้นต่ำ: product.lowStockThreshold ?? '',
    เกณฑ์หน้าชั้น: product.shelfThreshold ?? '',
    เกณฑ์โกดัง: product.warehouseThreshold ?? ''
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
  const importAbortRef = useRef(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)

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

  const cancelImport = () => {
    importAbortRef.current?.abort()
    setStatus('หยุดการนำเข้าแล้ว')
    setBusy(false)
    setImporting(false)
    setImportModalOpen(false)
    setImportData(null)
    resetImport()
  }

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStatus('')
    setBusy(true)
    setImporting(true)
    const controller = new AbortController()
    importAbortRef.current = controller
    try {
      // Fetch existing products to help detect updates
      const snap = await getDocs(collection(db, 'products'))
      if (controller.signal.aborted) return
      const existingProducts = snap.docs.map((d) => ({ sku: d.data().sku }))

      const parsed = await smartParseFile(file, existingProducts, controller.signal)
      // parsed: { detectedColumns, products, categories, summary }
      setImportData(parsed)
      setFileName(file.name)
      setImportModalOpen(true)
    } catch (err) {
      if (err.name !== 'AbortError') setStatus('อ่านไฟล์ไม่สำเร็จ: ' + err.message)
    }
    setBusy(false)
    setImporting(false)
    importAbortRef.current = null
    if (fileRef.current) fileRef.current.value = ''
  }

  const confirmImport = async (data) => {
    const previewData = data || importData
    if (!previewData && !preview) return
    setBusy(true)
    setImporting(true)
    const controller = new AbortController()
    importAbortRef.current = controller
    setStatus('กำลังนำเข้า...')
    try {
      const products = (previewData && previewData.products) || (preview && preview.products)
      if (controller.signal.aborted) return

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
        if (controller.signal.aborted) return
        await addDoc(collection(db, 'categories'), {
          name: entry.name,
          parentCategory: entry.parentCategory,
          createdAt: serverTimestamp()
        })
      }
      for (const name of newUnitNames) {
        if (controller.signal.aborted) return
        await addDoc(collection(db, 'units'), { name, createdAt: serverTimestamp() })
      }

      let count = 0
      for (const product of products) {
        if (controller.signal.aborted) return
        const split = getStockSplit(product)
        const stockFields = hasTrackedStock(product)
          ? buildStockFields(split.stockShelf, split.stockWarehouse)
          : { stock: null, stockShelf: null, stockWarehouse: null, shelfStock: null, warehouseStock: null }
        await addDoc(collection(db, 'products'), {
          ...product,
          ...stockFields,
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
      if (e.name !== 'AbortError') setStatus('เกิดข้อผิดพลาดตอนนำเข้า: ' + e.message)
    }
    setBusy(false)
    setImporting(false)
    importAbortRef.current = null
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
          {importing && (
            <button className="btn btn-danger" onClick={cancelImport} type="button">
              หยุดการนำเข้า
            </button>
          )}
        </div>
        {status && <p className="muted small">{status}</p>}
      </div>

      <ImportPreviewModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onCancel={cancelImport}
        importing={importing}
        onConfirm={() => confirmImport(importData)}
        importData={importData}
      />
    </>
  )
}
