import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore'
import { db } from '../firebase'
import { formatBaht } from '../utils/format'
import { useAuth } from '../context/AuthContext'
import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'

// คืนระดับราคาทั้งหมดของสินค้า (รวมทุกเบอร์/ไซซ์) เพื่อให้เลือกระดับราคาได้หลังเพิ่มเข้าบิลแล้วด้วย
// สินค้าที่ยังไม่เคยตั้งหน่วย/ราคาไว้เลย จะได้หน่วยกลาง "หน่วย" ราคา 0 แทน เพื่อไม่ให้สั่งซื้อ/รับเข้าสต็อกไม่ได้
function productTiers(product) {
  if (product.variants?.length) {
    const tiers = product.variants.flatMap((variant) => {
      const levels = variant.useOwnPrice ? variant.levels : product.levels
      const variantLabel = [variant.number, variant.size].filter(Boolean).join(' ') || 'ไม่ระบุเบอร์'
      return (levels || []).map((level, index) => ({
        key: `${variantLabel}-${level.unitName}-${index}`,
        unitName: level.unitName || 'หน่วย',
        price: Number(level.price) || 0,
        baseUnitsPerUnit: 1,
        variantLabel
      }))
    })
    return tiers.length ? tiers : [{ key: 'default', unitName: 'หน่วย', price: 0, baseUnitsPerUnit: 1, variantLabel: null }]
  }
  const tiers = (product.levels || []).map((level, index) => ({
    key: `${level.unitName}-${index}`,
    unitName: level.unitName || 'หน่วย',
    price: Number(level.price) || 0,
    baseUnitsPerUnit: 1,
    variantLabel: null
  }))
  return tiers.length ? tiers : [{ key: 'default', unitName: 'หน่วย', price: 0, baseUnitsPerUnit: 1, variantLabel: null }]
}

function dateTimeInputValue(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function formatDocumentDate(value) {
  if (!value) return '-'
  const date = value?.toDate ? value.toDate() : new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function OrderDocumentsPage() {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [receipts, setReceipts] = useState([])
  const [sales, setSales] = useState([])
  const [mode, setMode] = useState('order')
  const [search, setSearch] = useState('')
  const [partyName, setPartyName] = useState('')
  const [partyPhone, setPartyPhone] = useState('')
  const [note, setNote] = useState('')
  const [issuedAt, setIssuedAt] = useState(dateTimeInputValue())
  const [documentNumber, setDocumentNumber] = useState('')
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [editingOrderId, setEditingOrderId] = useState(null)
  const [previewOrder, setPreviewOrder] = useState(null)
  const searchRef = useRef(null)
  const documentRef = useRef(null)

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) setSearch('')
    }
    const handleEscape = (event) => {
      if (event.key !== 'Escape') return
      setSearch('')
      setPreviewOrder(null)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'products'), orderBy('name')),
      (snap) => {
        setProducts(snap.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => !item.deletedAt))
        setLoadError('')
      },
      (error) => setLoadError(`โหลดสินค้าไม่สำเร็จ: ${error.message}`)
    )
    return unsub
  }, [])

  useEffect(() => {
    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setOrders(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
      (error) => setLoadError(`โหลดเอกสารไม่สำเร็จ: ${error.message}`)
    )
    const unsubReceipts = onSnapshot(
      query(collection(db, 'goods_receipts'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setReceipts(snap.docs.map((item) => ({ id: item.id, ...item.data(), sourceCollection: 'goods_receipts' }))),
      (error) => setLoadError(`โหลดใบรับสินค้าไม่สำเร็จ: ${error.message}`)
    )
    if (!canEdit) return () => {
      unsubOrders()
      unsubReceipts()
    }
    const unsubSales = onSnapshot(
      query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setSales(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
      (error) => setLoadError(`โหลดบิลขายไม่สำเร็จ: ${error.message}`)
    )
    return () => {
      unsubOrders()
      unsubReceipts()
      unsubSales()
    }
  }, [canEdit])

  const documents = useMemo(() => [...orders, ...receipts].sort((a, b) => {
    const aTime = a.createdAt?.toMillis?.() || new Date(a.issuedAt || 0).getTime()
    const bTime = b.createdAt?.toMillis?.() || new Date(b.issuedAt || 0).getTime()
    return bTime - aTime
  }), [orders, receipts])
  const canManageDocument = (document) => canEdit && (document.sourceCollection !== 'goods_receipts' || profile?.role === 'admin')

  const results = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return []
    return products.filter((product) => [product.name, product.code, product.category].some((value) => String(value || '').toLowerCase().includes(keyword))).slice(0, 8)
  }, [products, search])

  const addItem = (product) => {
    const tiers = productTiers(product)
    const tier = tiers[0]
    if (!tier) {
      setMessage(`สินค้านี้ยังไม่มีหน่วยหรือราคาที่ใช้ในเอกสาร: ${product.name}`)
      return
    }
    setItems((current) => {
      const itemKey = `${product.id}-${tier.variantLabel || ''}-${tier.unitName}`
      const existing = current.find((item) => item.key === itemKey)
      if (existing) return current.map((item) => item.key === itemKey ? { ...item, qty: item.qty + 1 } : item)
      return [
        ...current,
        {
          key: itemKey,
          productId: product.id,
          productName: product.name,
          tiers,
          tierKey: tier.key,
          name: tier.variantLabel ? `${product.name} (${tier.variantLabel})` : product.name,
          unitName: tier.unitName,
          price: tier.price,
          qty: 1,
          baseUnitsPerUnit: tier.baseUnitsPerUnit
        }
      ]
    })
    // คงรายการค้นหาไว้ ไม่ล้าง search เพื่อให้กดเพิ่มสินค้าหลายรายการติดกันได้โดยไม่ต้องพิมพ์ค้นหาใหม่
  }

  const changeItemTier = (itemKey, tierKey) => {
    setItems((current) =>
      current.map((entry) => {
        if (entry.key !== itemKey) return entry
        const nextTier = entry.tiers?.find((tier) => tier.key === tierKey)
        if (!nextTier) return entry
        return {
          ...entry,
          tierKey: nextTier.key,
          unitName: nextTier.unitName,
          price: nextTier.price,
          baseUnitsPerUnit: nextTier.baseUnitsPerUnit,
          name: nextTier.variantLabel ? `${entry.productName} (${nextTier.variantLabel})` : entry.productName
        }
      })
    )
  }

  const total = items.reduce((sum, item) => sum + item.price * item.qty, 0)

  const reset = ({ keepMessage = false } = {}) => {
    setEditingOrderId(null)
    setItems([])
    setPartyName('')
    setPartyPhone('')
    setNote('')
    setIssuedAt(dateTimeInputValue())
    setDocumentNumber('')
    if (!keepMessage) setMessage('')
  }

  const editOrder = (order) => {
    setEditingOrderId(order.id)
    setMode(order.type === 'goods_receipt' || order.type === 'receiving' ? 'receiving' : 'order')
    setPartyName(order.partyName || '')
    setPartyPhone(order.partyPhone || '')
    setNote(order.note || '')
    setIssuedAt(order.issuedAt || dateTimeInputValue(order.createdAt?.toDate?.() || new Date()))
    setDocumentNumber(order.number || '')
    setItems(order.items || [])
    setMessage('กำลังแก้ไขเอกสาร')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const saveEditedOrder = async () => {
    if (!editingOrderId || !items.length || !canEdit) return
    setBusy(true)
    try {
      await updateDoc(doc(db, editingOrderId ? (orders.find((order) => order.id === editingOrderId)?.sourceCollection || 'orders') : 'orders', editingOrderId), {
        partyName: partyName.trim(),
        partyPhone: partyPhone.trim(),
        note: note.trim(),
        items,
        total,
        issuedAt,
        updatedAt: serverTimestamp(),
        updatedByName: profile?.name || ''
      })
      setMessage('แก้ไขเอกสารแล้ว')
      reset({ keepMessage: true })
    } catch (error) {
      setMessage(`แก้ไขไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const cancelOrder = async (order) => {
    if (!canEdit || order.status === 'cancelled') return
    if (!window.confirm(`ยกเลิกเอกสาร ${order.number || order.id} หรือไม่?`)) return
    setBusy(true)
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
        cancelledByName: profile?.name || ''
      })
      setMessage('ยกเลิกเอกสารแล้ว')
    } catch (error) {
      setMessage(`ยกเลิกเอกสารไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const exportDocument = async (format) => {
    if (!documentRef.current || !previewOrder) return
    setBusy(true)
    try {
      const dataUrl = await toPng(documentRef.current, { pixelRatio: 2, backgroundColor: '#ffffff', skipFonts: true })
      const filename = previewOrder.number || 'document'
      if (format === 'image') {
        const link = document.createElement('a')
        link.href = dataUrl
        link.download = `${filename}.png`
        link.click()
      } else {
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
        const width = 180
        const height = (documentRef.current.offsetHeight * width) / documentRef.current.offsetWidth
        pdf.addImage(dataUrl, 'PNG', 15, 15, width, height)
        pdf.save(`${filename}.pdf`)
      }
    } catch (error) {
      setMessage(`ส่งออกเอกสารไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const saveOrder = async () => {
    if (!items.length || !canEdit) return
    setBusy(true)
    try {
      const ref = doc(collection(db, 'orders'))
      await runTransaction(db, async (tx) => {
        const number = `ORD-${new Date(issuedAt).toISOString().slice(0, 10).replaceAll('-', '')}-${ref.id.slice(0, 5).toUpperCase()}`
        setDocumentNumber(number)
        tx.set(ref, {
          number,
          type: mode,
          status: 'draft',
          partyName: partyName.trim(),
          partyPhone: partyPhone.trim(),
          note: note.trim(),
          items,
          total,
          issuedAt,
          createdAt: serverTimestamp(),
          createdByName: profile?.name || '',
          createdByRole: profile?.role || ''
        })
      })
      setMessage('บันทึกเอกสารแล้ว')
      reset({ keepMessage: true })
    } catch (error) {
      setMessage(`บันทึกไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const receiveStock = async () => {
    if (!items.length || !canEdit) return
    setBusy(true)
    try {
      const receiptRef = doc(collection(db, 'goods_receipts'))
      await runTransaction(db, async (tx) => {
        const refs = items.map((item) => doc(db, 'products', item.productId))
        const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)))
        snapshots.forEach((snapshot, index) => {
          if (!snapshot.exists()) throw new Error(`ไม่พบสินค้า: ${items[index].name}`)
          const current = Number(snapshot.data().stock ?? 0)
          tx.update(refs[index], { stock: current + items[index].qty * items[index].baseUnitsPerUnit, updatedAt: serverTimestamp() })
        })
        const number = `GRN-${new Date(issuedAt).toISOString().slice(0, 10).replaceAll('-', '')}-${receiptRef.id.slice(0, 5).toUpperCase()}`
        setDocumentNumber(number)
        tx.set(receiptRef, {
          number,
          type: 'goods_receipt',
          status: 'received',
          partyName: partyName.trim(),
          partyPhone: partyPhone.trim(),
          note: note.trim(),
          items,
          total,
          issuedAt,
          createdAt: serverTimestamp(),
          createdByName: profile?.name || ''
        })
      })
      setMessage('รับสินค้าเข้าและเพิ่มสต็อกสำเร็จแล้ว')
      reset({ keepMessage: true })
    } catch (error) {
      setMessage(`รับสินค้าไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const cancelSale = async (sale) => {
    if (!canEdit || sale.status === 'cancelled' || !window.confirm(`ยกเลิกบิล ${sale.number || sale.id} และคืนสต็อกหรือไม่?`)) return
    setBusy(true)
    try {
      await runTransaction(db, async (tx) => {
        const saleRef = doc(db, 'sales', sale.id)
        const currentSale = await tx.get(saleRef)
        if (!currentSale.exists() || currentSale.data().status === 'cancelled') throw new Error('บิลถูกยกเลิกไปแล้ว')
        const stockItems = (currentSale.data().items || []).filter((item) => item.productId && item.baseUnitsPerUnit)
        const refs = stockItems.map((item) => doc(db, 'products', item.productId))
        const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)))
        snapshots.forEach((snapshot, index) => {
          if (snapshot.exists()) tx.update(refs[index], { stock: Number(snapshot.data().stock ?? 0) + stockItems[index].qty * stockItems[index].baseUnitsPerUnit, updatedAt: serverTimestamp() })
        })
        tx.update(saleRef, { status: 'cancelled', cancelledAt: serverTimestamp(), cancelledByName: profile?.name || '' })
      })
      setMessage('ยกเลิกบิลและคืนสต็อกแล้ว')
    } catch (error) {
      setMessage(`ยกเลิกไม่สำเร็จ: ${error.code === 'permission-denied' ? 'สิทธิ์ Firestore ยังไม่อัปเดต กรุณา deploy firestore.rules' : error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>เอกสารและสต็อก</h2>
      </div>
      {loadError && <p className="error-text">{loadError}</p>}
      <div className="filter-row">
        <button className={`btn ${mode === 'order' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('order')}>ใบสั่งซื้อ / ออร์เดอร์</button>
        <button className={`btn ${mode === 'receiving' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('receiving')}>ใบรับสินค้า</button>
        <button className={`btn ${mode === 'history' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('history')}>ประวัติ / ยกเลิก</button>
      </div>

      {mode !== 'history' ? (
        <div className="form-card stack">
          <h3>{mode === 'order' ? 'สร้างใบสั่งซื้อ / ใบรับออร์เดอร์' : 'สร้างใบรับสินค้าเข้าสต็อก'}</h3>
          <div className="field-row">
            <input className="search-input" placeholder={mode === 'order' ? 'ชื่อลูกค้า' : 'ชื่อผู้ขาย / Supplier'} value={partyName} onChange={(event) => setPartyName(event.target.value)} />
            <input className="search-input" placeholder="เบอร์โทร (ถ้ามี)" value={partyPhone} onChange={(event) => setPartyPhone(event.target.value)} />
          </div>
          <div className="document-meta-grid">
            <label className="field-label">เลขที่เอกสาร<input className="search-input" value={documentNumber || 'สร้างอัตโนมัติเมื่อบันทึก'} readOnly /></label>
            <label className="field-label">วันที่และเวลาออกเอกสาร<input className="search-input" type="datetime-local" value={issuedAt} onChange={(event) => setIssuedAt(event.target.value)} /></label>
            <label className="field-label">พนักงานผู้จัดทำ<input className="search-input" value={profile?.name || '-'} readOnly /></label>
          </div>
          <div className="pos-search-wrap">
            <div ref={searchRef}>
              <input className="search-input" placeholder="ค้นหาชื่อสินค้า / รหัสสินค้า..." value={search} onChange={(event) => setSearch(event.target.value)} />
            {results.length > 0 && (
              <div className="pos-results">
                {results.map((product) => {
                  const hasTier = productTiers(product).length > 0
                  return (
                    <div className="doc-result-row" key={product.id}>
                      <span className="doc-result-name">{product.name} {product.code ? `(${product.code})` : ''}</span>
                      <button
                        type="button"
                        className="doc-result-add"
                        disabled={!hasTier}
                        title={hasTier ? 'เพิ่มเข้าบิล' : 'สินค้านี้ยังไม่มีหน่วยหรือราคา'}
                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); addItem(product) }}
                      >
                        +
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            </div>
          </div>
          {items.map((item) => (
            <div className="pos-cart-row" key={item.key}>
              <div className="pos-cart-info">
                <strong>{item.productName || item.name}</strong>
                {item.tiers?.length > 1 ? (
                  <select className="doc-tier-select" value={item.tierKey} onChange={(event) => changeItemTier(item.key, event.target.value)}>
                    {item.tiers.map((tier) => (
                      <option key={tier.key} value={tier.key}>
                        {tier.variantLabel ? `${tier.variantLabel} · ` : ''}{tier.unitName} · ฿{formatBaht(tier.price)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="muted small">{item.unitName} · ฿{formatBaht(item.price)}</span>
                )}
              </div>
              <input className="small-number-input" type="number" min="1" value={item.qty} onChange={(event) => setItems((current) => current.map((entry) => entry.key === item.key ? { ...entry, qty: Math.max(1, Number(event.target.value) || 1) } : entry))} />
              <strong>฿{formatBaht(item.price * item.qty)}</strong>
              <button className="icon-btn danger" type="button" onClick={() => setItems((current) => current.filter((entry) => entry.key !== item.key))}>✕</button>
            </div>
          ))}
          <input className="search-input" placeholder="หมายเหตุ" value={note} onChange={(event) => setNote(event.target.value)} />
          <div className="pos-total-row"><span>รวมทั้งหมด</span><span>฿{formatBaht(total)}</span></div>
          <div className="form-actions"><button className="btn btn-ghost" type="button" onClick={reset}>{editingOrderId ? 'ยกเลิกแก้ไข' : 'ล้าง'}</button><button className="btn btn-primary" type="button" disabled={busy || !items.length || !canEdit} onClick={editingOrderId ? saveEditedOrder : mode === 'order' ? saveOrder : receiveStock}>{busy ? 'กำลังบันทึก...' : editingOrderId ? 'บันทึกการแก้ไข' : mode === 'order' ? 'บันทึกออร์เดอร์' : 'รับสินค้าเข้าสต็อก'}</button></div>
        </div>
      ) : (
        <div className="stack">
          <h3>บิลขายล่าสุด</h3>
          {sales.map((sale) => <div className="pos-cart-row" key={sale.id}><div className="pos-cart-info"><strong>{sale.number || sale.id}</strong><span className="muted small">{sale.customerName || 'ไม่ระบุลูกค้า'} · {sale.status || 'completed'}</span></div><strong>฿{formatBaht(sale.total)}</strong>{sale.status !== 'cancelled' && <button className="btn btn-ghost" type="button" onClick={() => cancelSale(sale)} disabled={busy}>ยกเลิก/คืนสต็อก</button>}</div>)}
          {documents.map((order) => <div className="pos-cart-row" key={`${order.sourceCollection || 'orders'}-${order.id}`}><div className="pos-cart-info"><strong>{order.number || order.id}</strong><span className="muted small">{order.type === 'goods_receipt' ? 'ใบรับสินค้า' : 'ใบสั่งซื้อ'} · {order.partyName || 'ไม่ระบุ'} · {order.status}</span></div><strong>฿{formatBaht(order.total)}</strong><button className="btn btn-ghost" type="button" onClick={() => setPreviewOrder(order)}>ดู / ส่งออก</button>{order.status !== 'cancelled' && canManageDocument(order) && <><button className="btn btn-ghost" type="button" onClick={() => editOrder(order)}>แก้ไข</button><button className="btn btn-ghost" type="button" onClick={() => cancelOrder(order)} disabled={busy}>ยกเลิก</button></>}</div>)}
        </div>
      )}
      {message && <p className="muted">{message}</p>}
      {mode !== 'history' && <div className="stack"><h3>เอกสารล่าสุด</h3>{documents.slice(0, 10).map((order) => <div className="calc-line" key={`${order.sourceCollection || 'orders'}-${order.id}`}><span>{order.number} · {order.partyName || 'ไม่ระบุ'}</span><span>{order.status} <button className="icon-btn" type="button" onClick={() => setPreviewOrder(order)} title="ดูเอกสาร">ดู</button></span></div>)}</div>}
      {previewOrder && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewOrder(null) }}><div className="modal-card document-preview-modal" role="dialog" aria-modal="true"><div className="page-head"><h3>{previewOrder.type === 'goods_receipt' ? 'ใบรับสินค้า' : 'ใบสั่งซื้อ / ออร์เดอร์'}</h3><button className="icon-btn" type="button" onClick={() => setPreviewOrder(null)} aria-label="ปิด">✕</button></div><div ref={documentRef} className="document-preview"><div className="document-header"><strong>{previewOrder.type === 'goods_receipt' ? 'ใบรับสินค้า' : 'ใบสั่งซื้อ / ออร์เดอร์'}</strong><span>{previewOrder.status === 'cancelled' ? 'ยกเลิกแล้ว' : 'ฉบับใช้งาน'}</span></div><div className="document-info-grid"><span>เลขที่เอกสาร<strong>{previewOrder.number || previewOrder.id}</strong></span><span>วันที่ออก<strong>{formatDocumentDate(previewOrder.issuedAt || previewOrder.createdAt)}</strong></span><span>พนักงานผู้จัดทำ<strong>{previewOrder.createdByName || '-'}</strong></span></div><p>{previewOrder.partyName || 'ไม่ระบุ'}{previewOrder.partyPhone ? ` · ${previewOrder.partyPhone}` : ''}</p>{(previewOrder.items || []).map((item, index) => <div className="calc-line" key={`${item.key || item.productId}-${index}`}><span>{item.name} · {item.unitName} x {item.qty}</span><strong>฿{formatBaht(item.price * item.qty)}</strong></div>)}<div className="pos-total-row"><span>รวมทั้งหมด</span><strong>฿{formatBaht(previewOrder.total)}</strong></div>{previewOrder.note && <p className="muted">หมายเหตุ: {previewOrder.note}</p>}</div><div className="form-actions"><button className="btn btn-ghost" type="button" onClick={() => exportDocument('image')} disabled={busy}>บันทึกเป็นภาพ</button><button className="btn btn-primary" type="button" onClick={() => exportDocument('pdf')} disabled={busy}>ดาวน์โหลด PDF</button></div></div></div>}
    </div>
  )
}
