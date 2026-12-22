import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  getDocs,
  runTransaction,
  serverTimestamp,
  doc
} from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { buildMigrationPreview, buildStockFields } from './stockModel'

export default function StockMigration() {
  const { profile } = useAuth()
  const [products, setProducts] = useState([])
  const [destination, setDestination] = useState('shelf')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = async () => {
    setLoading(true)
    setMessage('')
    try {
      const snapshot = await getDocs(collection(db, 'products'))
      setProducts(snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .filter((item) => !item.deletedAt))
    } catch (error) {
      setMessage(`โหลดสินค้าสำหรับตรวจสอบ Migration ไม่สำเร็จ: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const preview = useMemo(
    () => buildMigrationPreview(products, destination),
    [destination, products]
  )

  const runMigration = async () => {
    if (!preview.pending.length) {
      setMessage('ไม่มีสินค้าที่ต้องย้ายข้อมูล')
      return
    }
    if (!window.confirm(`ยืนยัน Migration สต็อกเดิม ${preview.pending.length} รายการ ไปยัง${destination === 'shelf' ? 'หน้าชั้นเรียง' : 'โกดัง'} หรือไม่?`)) return
    setBusy(true)
    setMessage('')
    try {
      let migrated = 0
      for (let index = 0; index < preview.pending.length; index += 10) {
        const results = await Promise.all(preview.pending.slice(index, index + 10).map((product) =>
          runTransaction(db, async (transaction) => {
            const productRef = doc(db, 'products', product.id)
            const snapshot = await transaction.get(productRef)
            if (!snapshot.exists()) return false
            const current = snapshot.data()
            if (current.stockShelf !== undefined || current.stockWarehouse !== undefined) return false
            const legacy = Number(current.stock ?? 0) || 0
            transaction.update(productRef, {
              ...buildStockFields(destination === 'shelf' ? legacy : 0, destination === 'warehouse' ? legacy : 0),
              stockMigratedAt: serverTimestamp(),
              stockMigratedByName: profile?.name || '',
              updatedAt: serverTimestamp()
            })
            return true
          })
        ))
        migrated += results.filter(Boolean).length
      }
      await load()
      setMessage(`Migration สำเร็จ ${migrated} รายการ${migrated < preview.pending.length ? ` (ข้าม ${preview.pending.length - migrated} รายการที่มีการอัปเดตแล้ว)` : ''}`)
    } catch (error) {
      setMessage(`Migration ไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section">
      <h3>Migration สต็อกเดิมแยกสองตำแหน่ง</h3>
      {loading ? <p className="muted small">กำลังตรวจสอบ...</p> : (
        <>
          <p className="muted small">พบสินค้าที่ยังไม่มี `stockShelf` และ `stockWarehouse` จำนวน <strong>{preview.pending.length}</strong> รายการ</p>
          <label className="field">
            <span>เลือกตำแหน่งของยอดสต็อกเดิมก่อนยืนยัน</span>
            <select value={destination} onChange={(event) => setDestination(event.target.value)}>
              <option value="shelf">หน้าชั้นเรียงทั้งหมด</option>
              <option value="warehouse">โกดังทั้งหมด</option>
            </select>
          </label>
          <div className="stock-table-wrap">
            <table className="stock-table">
              <thead><tr><th>สินค้า</th><th>ยอดเดิม</th><th>หน้าชั้นเรียง</th><th>โกดัง</th></tr></thead>
              <tbody>
                {preview.sample.map((row) => (
                  <tr key={row.id}><td>{row.name}</td><td>{row.legacy}</td><td>{row.stockShelf}</td><td>{row.stockWarehouse}</td></tr>
                ))}
                {!preview.sample.length && <tr><td colSpan="4" className="stock-empty">ไม่มีสินค้าที่รอ Migration</td></tr>}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-primary" disabled={busy || !preview.pending.length} onClick={runMigration}>
            {busy ? 'กำลัง Migration...' : 'ยืนยัน Migration'}
          </button>
        </>
      )}
      {message && <p className={message.includes('ไม่สำเร็จ') ? 'error-text' : 'muted small'}>{message}</p>}
    </section>
  )
}
