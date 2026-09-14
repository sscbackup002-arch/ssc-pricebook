import { useState } from 'react'
import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'
import { uniqueByName } from '../utils/productTaxonomy'

export default function BulkPriceTool({ categories }) {
  const { profile } = useAuth()
  const [category, setCategory] = useState('')
  const [mode, setMode] = useState('percent') // percent | fixed
  const [direction, setDirection] = useState('increase') // increase | decrease
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const apply = async (e) => {
    e.preventDefault()
    const val = Number(amount)
    if (!val || val <= 0) {
      setStatus('กรุณาใส่จำนวนที่ถูกต้อง')
      return
    }
    const sign = direction === 'increase' ? 1 : -1
    const label = category || 'ทุกหมวดหมู่'
    if (!confirm(`ยืนยันปรับราคาสินค้าใน "${label}" ${direction === 'increase' ? 'เพิ่ม' : 'ลด'} ${val}${mode === 'percent' ? '%' : ' บาท'} ทุกรายการ?`)) {
      return
    }

    setBusy(true)
    setStatus('กำลังปรับราคา...')
    try {
      const q = category
        ? query(collection(db, 'products'), where('category', '==', category))
        : query(collection(db, 'products'))
      const snap = await getDocs(q)

      const batch = writeBatch(db)
      let count = 0
      snap.docs.forEach((d) => {
        const product = d.data()
        if (product.deletedAt) return
        if (!product.levels?.length) return
        const newLevels = product.levels.map((l) => {
          const price = Number(l.price) || 0
          const delta = mode === 'percent' ? price * (val / 100) : val
          const newPrice = Math.max(0, price + sign * delta)
          return { ...l, price: Math.round(newPrice * 100) / 100 }
        })
        batch.update(doc(db, 'products', d.id), { levels: newLevels, updatedAt: serverTimestamp() })
        count++
      })
      await batch.commit()
      await logActivity({
        action: 'bulk_price',
        entityType: 'product',
        entityName: `${count} รายการ (${label})`,
        profile,
        details: `${direction === 'increase' ? 'เพิ่ม' : 'ลด'} ${val}${mode === 'percent' ? '%' : ' บาท'}`
      })
      setStatus(`ปรับราคาสำเร็จ ${count} รายการ`)
      setAmount('')
    } catch (e) {
      setStatus('เกิดข้อผิดพลาด: ' + e.message)
    }
    setBusy(false)
  }

  return (
    <form onSubmit={apply} className="stack">
      <p className="muted small">
        ปรับราคาทุก Step ของสินค้าที่ตรงเงื่อนไขในครั้งเดียว — การปรับแบบนี้จะไม่ถูกบันทึกลงประวัติราคารายสินค้า
      </p>
      <label className="field">
        <span>หมวดหมู่ที่จะปรับ</span>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">ทุกหมวดหมู่ (สินค้าทั้งหมด)</option>
          {uniqueByName(categories).map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="field-row">
        <label className="field">
          <span>รูปแบบ</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="percent">เปอร์เซ็นต์ (%)</option>
            <option value="fixed">บาท (คงที่)</option>
          </select>
        </label>
        <label className="field">
          <span>ทิศทาง</span>
          <select value={direction} onChange={(e) => setDirection(e.target.value)}>
            <option value="increase">เพิ่มราคา</option>
            <option value="decrease">ลดราคา</option>
          </select>
        </label>
      </div>
      <label className="field">
        <span>จำนวน</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={mode === 'percent' ? 'เช่น 5 (=5%)' : 'เช่น 2 (=2 บาท)'}
        />
      </label>
      {status && <p className="muted small">{status}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'กำลังดำเนินการ...' : 'ปรับราคา'}
      </button>
    </form>
  )
}
