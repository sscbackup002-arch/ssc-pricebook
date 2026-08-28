import { useRef, useState } from 'react'
import Papa from 'papaparse'
import { addDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'

const MAX_LEVELS = 4

function levelsToRow(product) {
  const row = { ชื่อสินค้า: product.name || '', หมวดหมู่: product.category || '', หมายเหตุ: product.note || '' }
  const levels = product.levels || []
  for (let i = 0; i < MAX_LEVELS; i++) {
    const lvl = levels[i]
    row[`หน่วย${i + 1}`] = lvl?.unitName || ''
    row[`ราคา${i + 1}`] = lvl ? lvl.price : ''
    row[`จำนวนต่อหน่วยถัดไป${i + 1}`] = lvl && lvl.qtyToNext ? lvl.qtyToNext : ''
  }
  return row
}

function rowToProduct(row) {
  const levels = []
  for (let i = 1; i <= MAX_LEVELS; i++) {
    const unitName = (row[`หน่วย${i}`] || '').toString().trim()
    if (!unitName) continue
    levels.push({
      id: `lvl-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      unitName,
      price: Number(row[`ราคา${i}`]) || 0,
      qtyToNext: Number(row[`จำนวนต่อหน่วยถัดไป${i}`]) || null
    })
  }
  if (levels.length) levels[levels.length - 1].qtyToNext = null
  return {
    name: (row['ชื่อสินค้า'] || '').toString().trim(),
    category: (row['หมวดหมู่'] || '').toString().trim(),
    note: (row['หมายเหตุ'] || '').toString().trim(),
    levels
  }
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
      const rows = snap.docs.map((d) => levelsToRow({ id: d.id, ...d.data() }))
      const csv = Papa.unparse(rows)
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `price-list-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      setStatus(`ส่งออกสำเร็จ ${rows.length} รายการ`)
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
        let count = 0
        for (const row of results.data) {
          const product = rowToProduct(row)
          if (!product.name || product.levels.length === 0) continue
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
        คอลัมน์ในไฟล์: ชื่อสินค้า, หมวดหมู่, หมายเหตุ, หน่วย1, ราคา1, จำนวนต่อหน่วยถัดไป1, หน่วย2, ราคา2, ...
        (รองรับสูงสุด {MAX_LEVELS} Step ต่อสินค้า) แนะนำกด "ส่งออก CSV" ก่อนเพื่อดูตัวอย่างรูปแบบไฟล์ที่ถูกต้อง
      </p>
    </div>
  )
}
