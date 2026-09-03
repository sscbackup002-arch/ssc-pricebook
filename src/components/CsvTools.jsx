import { useRef, useState } from 'react'
import Papa from 'papaparse'
import { addDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { levelsEqual } from '../utils/format'

const MAX_LEVELS = 4

function levelsFromRow(row, suffix = '') {
  const levels = []
  for (let i = 1; i <= MAX_LEVELS; i++) {
    const unitName = (row[`หน่วย${i}${suffix}`] ?? row[`หน่วย${i}`] ?? '').toString().trim()
    if (!unitName) continue
    levels.push({
      id: `lvl-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      unitName,
      price: Number(row[`ราคา${i}${suffix}`] ?? row[`ราคา${i}`]) || 0,
      qtyToNext: Number(row[`จำนวนต่อหน่วยถัดไป${i}${suffix}`] ?? row[`จำนวนต่อหน่วยถัดไป${i}`]) || null
    })
  }
  if (levels.length) levels[levels.length - 1].qtyToNext = null
  return levels
}

function levelsToRowFields(levels, suffix = '') {
  const row = {}
  for (let i = 0; i < MAX_LEVELS; i++) {
    const lvl = levels?.[i]
    row[`หน่วย${i + 1}${suffix}`] = lvl?.unitName || ''
    row[`ราคา${i + 1}${suffix}`] = lvl ? lvl.price : ''
    row[`จำนวนต่อหน่วยถัดไป${i + 1}${suffix}`] = lvl && lvl.qtyToNext ? lvl.qtyToNext : ''
  }
  return row
}

function parseRow(row) {
  return {
    code: (row['รหัสสินค้า'] || '').toString().trim(),
    name: (row['ชื่อสินค้า'] || '').toString().trim(),
    number: (row['เบอร์'] || '').toString().trim(),
    size: (row['ขนาด'] || '').toString().trim(),
    category: (row['หมวดหมู่'] || '').toString().trim(),
    note: (row['หมายเหตุ'] || '').toString().trim(),
    levels: levelsFromRow(row)
  }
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

function productToRows(product) {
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
      ...levelsToRowFields(v.useOwnPrice ? v.levels : product.levels)
    }))
  }
  return [{ ...base, เบอร์: product.number || '', ขนาด: product.size || '', ...levelsToRowFields(product.levels) }]
}

export default function CsvTools() {
  const fileRef = useRef(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  const exportCsv = async () => {
    setBusy(true)
    setStatus('กำลังเตรียมไฟล์...')
    try {
      const snap = await getDocs(collection(db, 'products'))
      const rows = snap.docs.flatMap((d) => productToRows({ id: d.id, ...d.data() }))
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

  const handleFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true)
    setStatus('กำลังนำเข้า...')
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const products = groupRows(results.data.map(parseRow))
        let count = 0
        for (const product of products) {
          await addDoc(collection(db, 'products'), {
            ...product,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          })
          count++
        }
        setStatus(`นำเข้าสำเร็จ ${count} รายการ`)
        setBusy(false)
        if (fileRef.current) fileRef.current.value = ''
      },
      error: (err) => {
        setStatus('เกิดข้อผิดพลาด: ' + err.message)
        setBusy(false)
      }
    })
  }

  return (
    <div className="stack">
      <div className="form-actions csv-actions">
        <button className="btn btn-ghost" onClick={exportCsv} type="button" disabled={busy}>
          ⬇ ส่งออก CSV
        </button>
        <label className="btn btn-ghost csv-upload-label">
          ⬆ นำเข้าจาก CSV
          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            onChange={handleFile}
            style={{ display: 'none' }}
            disabled={busy}
          />
        </label>
      </div>
      {status && <p className="muted small">{status}</p>}
      <p className="hint small">
        คอลัมน์ในไฟล์: รหัสสินค้า, ชื่อสินค้า, เบอร์, ขนาด, หมวดหมู่, หมายเหตุ, หน่วย1, ราคา1,
        จำนวนต่อหน่วยถัดไป1, หน่วย2, ราคา2, ... (รองรับสูงสุด {MAX_LEVELS} Step ต่อเบอร์)
        <br />
        <strong>ถ้าสินค้าตัวเดียวกันมีหลายเบอร์:</strong> ใส่ "รหัสสินค้า" เดียวกันซ้ำหลายแถว
        แล้วเปลี่ยนแค่ "เบอร์"/"ขนาด"/ราคาในแต่ละแถว ระบบจะรวมเป็นสินค้าเดียวที่มีหลายเบอร์ให้อัตโนมัติ
        (ถ้าราคาทุกเบอร์เท่ากันหมด จะใช้ราคาร่วมกัน ไม่ซ้ำซ้อน) แนะนำกด "ส่งออก CSV" ก่อนเพื่อดูตัวอย่างไฟล์
      </p>
    </div>
  )
}
