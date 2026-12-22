import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import StockExportDialog from './StockExportDialog'
import { buildStockFields, getStockSplit } from './stockModel'

export default function TransferPage() {
  const { profile } = useAuth()
  const [products, setProducts] = useState([])
  const [staff, setStaff] = useState([])
  const [movements, setMovements] = useState([])
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [performerPin, setPerformerPin] = useState(profile?.pin || '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => onSnapshot(
    query(collection(db, 'products'), orderBy('name')),
    (snapshot) => setProducts(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => !item.deletedAt)),
    (error) => setMessage(`โหลดสินค้าไม่สำเร็จ: ${error.message}`)
  ), [])

  useEffect(() => onSnapshot(
    query(collection(db, 'stock_movements'), orderBy('createdAt', 'desc')),
    (snapshot) => setMovements(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).slice(0, 100)),
    (error) => setMessage(`โหลดประวัติการย้ายไม่สำเร็จ: ${error.message}`)
  ), [])

  useEffect(() => {
    if (profile?.canProxy !== true) return
    getDocs(query(collection(db, 'staff'), orderBy('name'))).then((snapshot) => {
      setStaff(snapshot.docs.map((item) => ({ pin: item.id, ...item.data() })).filter((item) => item.active !== false))
    }).catch((error) => setMessage(`โหลดรายชื่อพนักงานไม่สำเร็จ: ${error.message}`))
  }, [profile?.canProxy])

  useEffect(() => {
    if (!profile?.pin) return
    setPerformerPin(profile.pin)
  }, [profile?.pin])

  const product = products.find((item) => item.id === productId)
  const stock = product ? getStockSplit(product) : { stockShelf: 0, stockWarehouse: 0 }
  const performer = staff.find((item) => item.pin === performerPin) || { pin: profile?.pin || '', name: profile?.name || '' }

  const submit = async (event) => {
    event.preventDefault()
    if (!product || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) return
    const qty = Number(quantity)
    const approvedWarehouseCount = stock.stockWarehouse < qty ? stock.stockWarehouse : null
    if (approvedWarehouseCount !== null && !window.confirm(`โกดังเหลือ ${approvedWarehouseCount} แต่ต้องเบิก ${qty} จะยืนยันให้ติดลบหรือไม่?`)) return
    setBusy(true)
    setMessage('')
    try {
      const operationId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
      const movementRef = doc(db, 'stock_movements', operationId)
      let recorded = false
      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(movementRef)
        if (existing.exists()) {
          recorded = true
          return
        }
        const productRef = doc(db, 'products', product.id)
        const snapshot = await transaction.get(productRef)
        if (!snapshot.exists()) throw new Error('ไม่พบสินค้า')
        const data = snapshot.data()
        const split = getStockSplit(data)
        if (split.stockWarehouse < qty && split.stockWarehouse !== approvedWarehouseCount) {
          throw new Error(`ยอดโกดังเปลี่ยนเป็น ${split.stockWarehouse} ระหว่างทำรายการ กรุณาตรวจสอบและยืนยันใหม่`)
        }
        const nextShelf = split.stockShelf + qty
        const nextWarehouse = split.stockWarehouse - qty
        transaction.update(productRef, {
          ...buildStockFields(nextShelf, nextWarehouse),
          updatedAt: serverTimestamp()
        })
        transaction.set(movementRef, {
          operationId,
          productId: product.id,
          productName: product.name || '',
          productCode: product.code || '',
          quantity: qty,
          note: note.trim(),
          performedByPin: performer.pin,
          performedByName: performer.name,
          proxy: performer.pin !== profile?.pin,
          createdByPin: profile?.pin || '',
          createdByName: profile?.name || '',
          createdAt: serverTimestamp()
        })
        const workLogRef = doc(db, 'work_logs', `shelf_restock-${operationId}`)
        transaction.set(workLogRef, {
          type: 'shelf_restock',
          staffPin: performer.pin,
          staffName: performer.name,
          recordedByPin: profile?.pin || '',
          recordedByName: profile?.name || '',
          proxy: performer.pin !== profile?.pin,
          items: [{
            productId: product.id,
            name: product.name || '',
            quantity: qty,
            unit: product.levels?.at?.(-1)?.unitName || 'หน่วย',
            value: 0
          }],
          totalValue: 0,
          supplierId: product.supplierId || '',
          supplierName: product.supplierName || '',
          supplierCode: product.supplierCode || '',
          docNo: operationId,
          status: 'confirmed',
          createdAt: serverTimestamp()
        })
      })
      if (recorded) setMessage('รายการนี้ถูกบันทึกไปแล้ว')
      else setMessage('ยืนยันการเบิกขึ้นชั้นสำเร็จ')
      setQuantity('')
      setNote('')
    } catch (error) {
      setMessage(`บันทึกการเบิกไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section stock-transfer-section">
      <h3>เบิกของจากโกดังขึ้นหน้าชั้น</h3>
      <form className="stock-operation-form stock-transfer-form" onSubmit={submit}>
        <div className="stock-transfer-fields">
          {profile?.canProxy && (
            <label className="field stock-transfer-performer"><span>ผู้ทำงาน (สิทธิ์ทำแทน)</span>
              <select value={performerPin} onChange={(event) => setPerformerPin(event.target.value)}>
                {staff.map((item) => <option key={item.pin} value={item.pin}>{item.name || item.pin}</option>)}
              </select>
            </label>
          )}
          <label className="field"><span>สินค้า *</span>
            <select required value={productId} onChange={(event) => setProductId(event.target.value)}>
              <option value="">เลือกสินค้า</option>
              {products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            {product && <small className="muted small">หน้าชั้น {stock.stockShelf} · โกดัง {stock.stockWarehouse}</small>}
          </label>
          <label className="field"><span>จำนวน *</span><input required type="number" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="field"><span>หมายเหตุ</span><input value={note} onChange={(event) => setNote(event.target.value)} /></label>
        </div>
        <button type="submit" className="btn btn-primary stock-transfer-submit" disabled={busy || !productId}>{busy ? 'กำลังบันทึก...' : 'ยืนยันการเบิก'}</button>
      </form>
      {message && <p className="muted small" role="status">{message}</p>}
      <button type="button" className="btn btn-secondary" onClick={() => setExportOpen(true)}>ส่งออกใบเบิก A4</button>
      <div className="stock-table-wrap stock-transfer-history-wrap">
        <table className="stock-table stock-transfer-history-table">
          <thead><tr><th>สินค้า</th><th>จำนวน</th><th>ผู้ทำจริง</th><th>ผู้บันทึก</th><th>วันที่</th></tr></thead>
          <tbody>
            {movements.map((item) => (
              <tr key={item.id}>
                <td data-label="สินค้า">{item.productName || '-'}</td>
                <td data-label="จำนวน">{item.quantity}</td>
                <td data-label="ผู้ทำจริง">{item.performedByName || '-'}</td>
                <td data-label="ผู้บันทึก">{item.createdByName || '-'}</td>
                <td data-label="วันที่">{item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString('th-TH') : '-'}</td>
              </tr>
            ))}
            {!movements.length && <tr className="stock-transfer-empty-row"><td colSpan="5" className="stock-empty">ยังไม่มีประวัติการเบิกสินค้า</td></tr>}
          </tbody>
        </table>
      </div>
      <StockExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="ใบเบิกสินค้าจากโกดังขึ้นหน้าชั้น"
        headers={['สินค้า', 'รหัสสินค้า', 'จำนวน', 'ผู้ทำจริง', 'ผู้บันทึก', 'หมายเหตุ', 'วันที่']}
        rows={movements.map((item) => [
          item.productName || '-', item.productCode || '-', item.quantity ?? 0,
          item.performedByName || '-', item.createdByName || '-', item.note || '-',
          item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString('th-TH') : '-'
        ])}
        meta={{ date: new Date().toLocaleString('th-TH') }}
        fileBase={`stock-transfer-${new Date().toISOString().slice(0, 10)}`}
      />
    </section>
  )
}
