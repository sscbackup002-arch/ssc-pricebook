import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  doc,
  getCountFromServer,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { createPurchaseOrder, createPurchaseOrderNumber } from './purchaseOrders'
import StockExportDialog from './StockExportDialog'
import { buildStockFields, getStockSplit, receiveStockIntoWarehouse } from './stockModel'

const STATUS_LABEL = {
  waiting: 'รอสั่ง',
  ordered: 'สั่งแล้ว',
  received: 'รับของแล้ว',
  cancelled: 'ยกเลิก'
}

export default function OrdersPage({ pendingOrder, onPendingConsumed }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [orders, setOrders] = useState([])
  const [supplierId, setSupplierId] = useState(pendingOrder?.supplierId || '')
  const [supplierName, setSupplierName] = useState(pendingOrder?.supplierName || '')
  const [supplierCode, setSupplierCode] = useState(pendingOrder?.supplierCode || '')
  const [items, setItems] = useState(pendingOrder?.items || [])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [suppliers, setSuppliers] = useState([])
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    const unsubOrders = onSnapshot(
      query(collection(db, 'purchase_orders'), orderBy('createdAt', 'desc')),
      (snapshot) => {
        setOrders(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
      },
      (error) => setMessage(`โหลดใบสั่งซื้อไม่สำเร็จ: ${error.message}`)
    )
    const unsubSuppliers = onSnapshot(
      query(collection(db, 'suppliers'), orderBy('name')),
      (snapshot) => setSuppliers(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.active !== false)),
      (error) => setMessage(`โหลดผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
    )
    return () => { unsubOrders(); unsubSuppliers() }
  }, [])

  useEffect(() => {
    if (!pendingOrder) return
    setSupplierId(pendingOrder.supplierId || '')
    setSupplierName(pendingOrder.supplierName || '')
    setSupplierCode(pendingOrder.supplierCode || '')
    setItems(pendingOrder.items || [])
  }, [pendingOrder])

  const supplierOptions = useMemo(
    () => suppliers.map((supplier) => ({ id: supplier.id, name: supplier.name || '', code: supplier.code || '' })),
    [suppliers]
  )

  const changeSupplier = (id) => {
    setSupplierId(id)
    const supplier = supplierOptions.find((item) => item.id === id)
    setSupplierName(supplier?.name || '')
    setSupplierCode(supplier?.code || '')
  }

  const changeQuantity = (productId, quantity) => {
    setItems((current) => current.map((item) =>
      item.productId === productId ? { ...item, quantity: Math.max(1, Number(quantity) || 1) } : item
    ))
  }

  const saveOrder = async (event) => {
    event.preventDefault()
    if (!canEdit || !supplierName.trim() || !items.length) return
    setBusy(true)
    setMessage('')
    try {
      const countSnapshot = await getCountFromServer(collection(db, 'purchase_orders'))
      const number = createPurchaseOrderNumber((countSnapshot.data().count || 0) + 1)
      await createPurchaseOrder({
        number,
        supplierId,
        supplierName,
        supplierCode,
        items,
        note,
        profile
      })
      setItems([])
      setNote('')
      setSupplierId('')
      setSupplierName('')
      setSupplierCode('')
      onPendingConsumed?.()
      setMessage(`บันทึกใบสั่งซื้อ ${number} แล้ว`)
    } catch (error) {
      setMessage(`บันทึกใบสั่งซื้อไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const markStatus = async (order, status) => {
    if (!canEdit) return
    setBusy(true)
    setMessage('')
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, 'purchase_orders', order.id)
        const orderSnap = await transaction.get(orderRef)
        if (!orderSnap.exists()) throw new Error('ไม่พบใบสั่งซื้อ')
        const data = orderSnap.data()
        if (data.status === 'cancelled' || data.status === 'received') {
          if (data.status === status) return
          throw new Error('สถานะใบสั่งซื้อถูกดำเนินการไปแล้ว')
        }
        if (status === 'ordered' && data.status !== 'waiting') {
          throw new Error('ใบสั่งซื้อต้องอยู่ในสถานะรอสั่งก่อน')
        }
        if (status === 'received') {
          if (data.status !== 'ordered') throw new Error('ต้องทำเครื่องหมายสั่งซื้อก่อนรับสินค้า')
          const receivedByProduct = new Map()
          for (const item of data.items || []) {
            if (!item.productId) throw new Error(`รายการสินค้า ${item.name || ''} ไม่มีรหัสสินค้า`)
            const quantity = Number(item.quantity)
            if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`จำนวนรับสินค้าไม่ถูกต้อง: ${item.name || item.productId}`)
            receivedByProduct.set(item.productId, (receivedByProduct.get(item.productId) || 0) + quantity)
          }
          const productIds = [...receivedByProduct.keys()]
          const productRefs = productIds.map((productId) => doc(db, 'products', productId))
          const productSnaps = await Promise.all(productRefs.map((ref) => transaction.get(ref)))
          productSnaps.forEach((productSnap, index) => {
            if (!productSnap.exists()) throw new Error(`ไม่พบสินค้า: ${productIds[index]}`)
          })
          productSnaps.forEach((productSnap, index) => {
            const received = receiveStockIntoWarehouse(
              getStockSplit(productSnap.data()),
              receivedByProduct.get(productIds[index])
            )
            transaction.update(productRefs[index], {
              ...buildStockFields(received.stockShelf, received.stockWarehouse),
              updatedAt: serverTimestamp()
            })
          })
        }
        transaction.update(orderRef, {
          status,
          updatedAt: serverTimestamp(),
          processedByPin: profile?.pin || '',
          processedByName: profile?.name || ''
        })
      })
      setMessage(status === 'received' ? 'รับของเข้าคลังแล้ว' : `อัปเดตสถานะเป็น ${STATUS_LABEL[status] || status} แล้ว`)
    } catch (error) {
      setMessage(`อัปเดตสถานะไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section">
      <h3>บันทึกการสั่งสินค้า</h3>
      <form className="stock-order-form" onSubmit={saveOrder}>
        <div className="field-row">
          <label className="field"><span>ผู้จัดจำหน่าย *</span>
            <select required value={supplierId} onChange={(event) => changeSupplier(event.target.value)}>
              <option value="">เลือกผู้จัดจำหน่าย</option>
              {supplierOptions.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.code ? ` (${supplier.code})` : ''}</option>)}
            </select>
          </label>
          <label className="field"><span>รหัสบริษัท</span><input value={supplierCode} onChange={(event) => setSupplierCode(event.target.value)} /></label>
          <label className="field"><span>ผู้สั่ง</span><input value={profile?.name || ''} readOnly /></label>
        </div>
        {items.length > 0 && (
          <div className="stock-order-lines">
            {items.map((item) => (
              <label className="stock-order-line" key={item.productId}>
                <span>{item.name}<small>{item.code || ''}</small></span>
                <span className="muted small">หน้าชั้น {item.stockShelf ?? '-'} · โกดัง {item.stockWarehouse ?? '-'}</span>
                <input type="number" min="1" value={item.quantity} onChange={(event) => changeQuantity(item.productId, event.target.value)} />
              </label>
            ))}
          </div>
        )}
        <label className="field"><span>หมายเหตุ</span><textarea rows="2" value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={() => { setItems([]); onPendingConsumed?.() }}>ล้างรายการ</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !canEdit || !items.length}>{busy ? 'กำลังบันทึก...' : 'บันทึกใบสั่งซื้อ'}</button>
        </div>
      </form>
      {message && <p className="muted small" role="status">{message}</p>}
      <button type="button" className="btn btn-secondary" onClick={() => setExportOpen(true)}>ส่งออกใบสั่งซื้อ A4</button>
      <div className="stock-table-wrap">
        <table className="stock-table">
          <thead><tr><th>เลขที่</th><th>ผู้จำหน่าย</th><th>รายการ</th><th>สถานะ</th><th>ผู้สั่ง</th><th>วันที่</th><th /></tr></thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{order.number || '-'}</td><td>{order.supplierName || '-'}<small>{order.supplierCode || ''}</small></td>
                <td>{(order.items || []).map((item) => `${item.name} x ${item.quantity}`).join(', ')}</td>
                <td>{STATUS_LABEL[order.status] || order.status}</td><td>{order.createdByName || '-'}</td>
                <td>{order.createdAt?.toDate ? order.createdAt.toDate().toLocaleString('th-TH') : '-'}</td>
                <td>
                  {canEdit && order.status !== 'received' && order.status !== 'cancelled' && (
                    <div className="form-actions">
                      {order.status === 'waiting' && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => markStatus(order, 'ordered')}>สั่งแล้ว</button>}
                      {order.status === 'ordered' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => markStatus(order, 'received')}>รับของแล้ว</button>}
                      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => markStatus(order, 'cancelled')}>ยกเลิก</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!orders.length && <tr><td colSpan="7" className="stock-empty">ยังไม่มีใบสั่งซื้อ</td></tr>}
          </tbody>
        </table>
      </div>
      <StockExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="ใบสั่งซื้อสินค้า"
        headers={['เลขที่', 'ผู้จำหน่าย', 'สินค้า', 'จำนวน', 'ผู้สั่ง', 'สถานะ', 'วันที่']}
        rows={orders.flatMap((order) => (order.items || []).map((item) => [
          order.number || '-', order.supplierName || '-', item.name || '-', item.quantity ?? 0,
          order.createdByName || '-', STATUS_LABEL[order.status] || order.status,
          order.createdAt?.toDate ? order.createdAt.toDate().toLocaleString('th-TH') : '-'
        ]))}
        meta={{ date: new Date().toLocaleString('th-TH') }}
        fileBase={`purchase-orders-${new Date().toISOString().slice(0, 10)}`}
      />
    </section>
  )
}
