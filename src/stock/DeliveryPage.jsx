import { useEffect, useMemo, useState } from 'react'
import { collection, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import StockExportDialog from './StockExportDialog'

export default function DeliveryPage() {
  const { profile } = useAuth()
  const [products, setProducts] = useState([])
  const [staff, setStaff] = useState([])
  const [deliveries, setDeliveries] = useState([])
  const [orderReference, setOrderReference] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [closingStaffPin, setClosingStaffPin] = useState(profile?.pin || '')
  const [workerPins, setWorkerPins] = useState(profile?.pin ? [profile.pin] : [])
  const [allocationMode, setAllocationMode] = useState('equal')
  const [customShares, setCustomShares] = useState({})
  const [items, setItems] = useState([{ productId: '', quantity: '1', unitPrice: '' }])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => onSnapshot(
    query(collection(db, 'products'), orderBy('name')),
    (snapshot) => setProducts(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => !item.deletedAt)),
    (error) => setMessage(`โหลดสินค้าไม่สำเร็จ: ${error.message}`)
  ), [])

  useEffect(() => onSnapshot(
    query(collection(db, 'internal_deliveries'), orderBy('createdAt', 'desc')),
    (snapshot) => setDeliveries(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).slice(0, 100)),
    (error) => setMessage(`โหลดประวัติจัด-ส่งไม่สำเร็จ: ${error.message}`)
  ), [])

  useEffect(() => {
    if (profile?.canProxy === true) {
      getDocs(query(collection(db, 'staff'), orderBy('name'))).then((snapshot) => {
        setStaff(snapshot.docs.map((item) => ({ pin: item.id, ...item.data() })).filter((item) => item.active !== false))
      }).catch((error) => setMessage(`โหลดรายชื่อพนักงานไม่สำเร็จ: ${error.message}`))
    } else {
      setStaff(profile?.pin ? [{ pin: profile.pin, name: profile.name || '' }] : [])
    }
  }, [profile?.canProxy, profile?.pin, profile?.name])

  const selectedWorkers = useMemo(
    () => staff.filter((item) => workerPins.includes(item.pin)),
    [staff, workerPins]
  )

  const totalValue = useMemo(() => items.reduce((sum, line) => {
    const product = products.find((item) => item.id === line.productId)
    const price = line.unitPrice === '' ? Number(product?.levels?.[0]?.price ?? 0) : Number(line.unitPrice) || 0
    return sum + (Number(line.quantity) || 0) * price
  }, 0), [items, products])

  const allocations = useMemo(() => {
    if (!selectedWorkers.length) return []
    if (allocationMode === 'custom') {
      return selectedWorkers.map((worker) => ({
        pin: worker.pin,
        name: worker.name,
        shareValue: Number(customShares[worker.pin]) || 0
      }))
    }
    const share = totalValue / selectedWorkers.length
    return selectedWorkers.map((worker) => ({ pin: worker.pin, name: worker.name, shareValue: share }))
  }, [allocationMode, customShares, selectedWorkers, totalValue])

  const toggleWorker = (pin) => {
    if (profile?.canProxy !== true && pin !== profile?.pin) return
    setWorkerPins((current) => current.includes(pin) ? current.filter((item) => item !== pin) : [...current, pin])
  }

  const changeItem = (index, field, value) => {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item))
  }

  const changeProduct = (index, productId) => {
    const product = products.find((item) => item.id === productId)
    setItems((current) => current.map((item, itemIndex) =>
      itemIndex === index ? { ...item, productId, unitPrice: product?.levels?.[0]?.price !== undefined ? String(product.levels[0].price) : '' } : item
    ))
  }

  const submit = async (event) => {
    event.preventDefault()
    const preparedItems = items.map((line) => {
      const product = products.find((item) => item.id === line.productId)
      const unitPrice = line.unitPrice === '' ? Number(product?.levels?.[0]?.price ?? 0) : Number(line.unitPrice) || 0
      const quantity = Number(line.quantity) || 0
      return product && quantity > 0 ? {
        productId: product.id,
        name: product.name || '',
        quantity,
        unit: product.levels?.at?.(-1)?.unitName || 'หน่วย',
        unitPrice,
        value: quantity * unitPrice
      } : null
    }).filter(Boolean)
    if (!preparedItems.length || !selectedWorkers.length) return
    if (allocationMode === 'custom') {
      const customTotal = allocations.reduce((sum, worker) => sum + worker.shareValue, 0)
      if (Math.abs(customTotal - totalValue) > 0.01) {
        setMessage(`ยอดแบ่งต้องรวมเป็น ${totalValue.toLocaleString('th-TH')} บาท`)
        return
      }
    }
    setBusy(true)
    setMessage('')
    try {
      if (!profile?.pin) throw new Error('ไม่พบข้อมูลพนักงานสำหรับบันทึกงานจัด-ส่ง')
      const closingStaff = staff.find((item) => item.pin === closingStaffPin)
      const deliveryRef = doc(collection(db, 'internal_deliveries'))
      const batch = writeBatch(db)
      batch.set(deliveryRef, {
        orderReference: orderReference.trim(),
        customerName: customerName.trim(),
        closingStaffPin: closingStaffPin,
        closingStaffName: closingStaff?.name || '',
        staff: allocations,
        allocationMode,
        items: preparedItems,
        totalValue,
        createdByPin: profile?.pin || '',
        createdByName: profile?.name || '',
        createdAt: serverTimestamp()
      })
      for (const worker of selectedWorkers) {
        const allocation = allocations.find((item) => item.pin === worker.pin)
        const workLogRef = doc(db, 'work_logs', `delivery_pick-${deliveryRef.id}-${worker.pin}`)
        batch.set(workLogRef, {
          type: 'delivery_pick',
          staffPin: worker.pin,
          staffName: worker.name || '',
          recordedByPin: profile.pin,
          recordedByName: profile.name || '',
          proxy: worker.pin !== profile?.pin,
          supplierId: '',
          supplierName: '',
          supplierCode: '',
          docNo: deliveryRef.id,
          items: preparedItems,
          totalValue,
          allocationValue: allocation?.shareValue || 0,
          staff: allocations,
          status: 'confirmed',
          createdAt: serverTimestamp()
        })
      }
      await batch.commit()
      setOrderReference('')
      setCustomerName('')
      setItems([{ productId: '', quantity: '1', unitPrice: '' }])
      setWorkerPins(profile?.pin ? [profile.pin] : [])
      setCustomShares({})
      setMessage('บันทึกงานจัด-ส่งและเครดิตพนักงานแล้ว')
    } catch (error) {
      setMessage(`บันทึกงานจัด-ส่งไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section">
      <h3>บันทึกงานจัด-ส่งสินค้า</h3>
      <form className="stock-delivery-form" onSubmit={submit}>
        <div className="field-row">
          <label className="field"><span>เลขออเดอร์ / บิลอ้างอิง</span><input value={orderReference} onChange={(event) => setOrderReference(event.target.value)} /></label>
          <label className="field"><span>ชื่อลูกค้า</span><input value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></label>
          <label className="field"><span>ผู้รับออร์เดอร์ / ปิดการขาย</span>
            <select value={closingStaffPin} onChange={(event) => setClosingStaffPin(event.target.value)}>
              {staff.map((item) => <option key={item.pin} value={item.pin}>{item.name || item.pin}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="stock-worker-picker">
          <legend>ผู้จัดสินค้า</legend>
          {staff.map((item) => (
            <label key={item.pin} className="checkbox-field">
              <input type="checkbox" checked={workerPins.includes(item.pin)} disabled={profile?.canProxy !== true && item.pin !== profile?.pin} onChange={() => toggleWorker(item.pin)} />
              <span>{item.name || item.pin}</span>
            </label>
          ))}
        </fieldset>
        <label className="field"><span>การแบ่งมูลค่า</span>
          <select value={allocationMode} onChange={(event) => setAllocationMode(event.target.value)}>
            <option value="equal">หารเท่ากัน</option>
            {profile?.canProxy && <option value="custom">กำหนดสัดส่วนเอง</option>}
          </select>
        </label>
        {allocationMode === 'custom' && allocations.map((worker) => (
          <label className="field" key={worker.pin}><span>มูลค่าเครดิต {worker.name}</span><input type="number" min="0" step="any" value={customShares[worker.pin] ?? ''} onChange={(event) => setCustomShares((current) => ({ ...current, [worker.pin]: event.target.value }))} /></label>
        ))}
        {items.map((item, index) => (
          <div className="stock-delivery-line" key={index}>
            <label className="field"><span>สินค้า</span><select value={item.productId} onChange={(event) => changeProduct(index, event.target.value)}><option value="">เลือกสินค้า</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
            <label className="field"><span>จำนวน</span><input type="number" min="1" step="any" value={item.quantity} onChange={(event) => changeItem(index, 'quantity', event.target.value)} /></label>
            <label className="field"><span>ราคาต่อหน่วย</span><input type="number" min="0" step="any" value={item.unitPrice} onChange={(event) => changeItem(index, 'unitPrice', event.target.value)} /></label>
            {items.length > 1 && <button type="button" className="btn btn-ghost" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>ลบ</button>}
          </div>
        ))}
        <button type="button" className="btn btn-secondary" onClick={() => setItems((current) => [...current, { productId: '', quantity: '1', unitPrice: '' }])}>เพิ่มสินค้า</button>
        <div className="stock-delivery-total">มูลค่ารวม {totalValue.toLocaleString('th-TH', { maximumFractionDigits: 2 })} บาท</div>
        {allocationMode === 'equal' && allocations.map((worker) => <p className="muted small" key={worker.pin}>{worker.name}: {worker.shareValue.toLocaleString('th-TH', { maximumFractionDigits: 2 })} บาท</p>)}
        <button type="submit" className="btn btn-primary" disabled={busy || !selectedWorkers.length}>{busy ? 'กำลังบันทึก...' : 'ยืนยันงานจัด-ส่ง'}</button>
      </form>
      {message && <p className="muted small" role="status">{message}</p>}
      <button type="button" className="btn btn-secondary" onClick={() => setExportOpen(true)}>ส่งออกใบจัด-ส่ง A4</button>
      <div className="stock-table-wrap">
        <table className="stock-table">
          <thead><tr><th>ออเดอร์</th><th>ลูกค้า</th><th>ผู้ปิดการขาย</th><th>ผู้จัด</th><th>มูลค่า</th><th>ผู้บันทึก</th><th>วันที่</th></tr></thead>
          <tbody>
            {deliveries.map((item) => <tr key={item.id}><td>{item.orderReference || '-'}</td><td>{item.customerName || '-'}</td><td>{item.closingStaffName || '-'}</td><td>{(item.staff || []).map((worker) => `${worker.name} (${worker.shareValue})`).join(', ')}</td><td>{item.totalValue}</td><td>{item.createdByName || '-'}</td><td>{item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString('th-TH') : '-'}</td></tr>)}
            {!deliveries.length && <tr><td colSpan="7" className="stock-empty">ยังไม่มีงานจัด-ส่ง</td></tr>}
          </tbody>
        </table>
      </div>
      <StockExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="ใบจัด-ส่งสินค้าภายในร้าน"
        headers={['ออเดอร์', 'ลูกค้า', 'ผู้ปิดการขาย', 'ผู้จัดสินค้า', 'รายการ', 'มูลค่ารวม', 'ผู้บันทึก', 'วันที่']}
        rows={deliveries.map((item) => [
          item.orderReference || '-', item.customerName || '-', item.closingStaffName || '-',
          (item.staff || []).map((worker) => worker.name).join(', ') || '-',
          (item.items || []).map((line) => `${line.name} x ${line.quantity}`).join(', ') || '-',
          item.totalValue ?? 0, item.createdByName || '-',
          item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString('th-TH') : '-'
        ])}
        meta={{ date: new Date().toLocaleString('th-TH') }}
        fileBase={`stock-delivery-${new Date().toISOString().slice(0, 10)}`}
      />
    </section>
  )
}
