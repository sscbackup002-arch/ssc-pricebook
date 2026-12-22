import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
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
import { jsPDF } from 'jspdf'
import DocumentTemplate from './DocumentTemplate'
import { tierPricing } from '../utils/tierPricing'
import { canvasToBlob, captureA4Document, fitCanvasOnA4 } from '../utils/documentExport'
import { buildStockFields, getStockSplit, receiveStockIntoWarehouse, restoreStockAllocation } from '../stock/stockModel'

// คืนระดับราคาทั้งหมดของสินค้า (รวมทุกเบอร์/ไซซ์) เพื่อให้เลือกระดับราคาได้หลังเพิ่มเข้าบิลแล้วด้วย
// สินค้าที่ยังไม่เคยตั้งหน่วย/ราคาไว้เลย จะได้หน่วยกลาง "หน่วย" ราคา 0 แทน เพื่อไม่ให้สั่งซื้อ/รับเข้าสต็อกไม่ได้
// Order-document tier: price is the total per counting unit (qty x price = line total).
// baseUnitsPerUnit stays 1 so this page's stock handling is unchanged; the real piece count is piecesPerUnit.
function buildTier(level, levels, key, variantLabel) {
  const pricing = tierPricing(level, levels)
  return {
    key,
    unitName: level.unitName || 'หน่วย',
    price: pricing.total,
    baseUnitPrice: pricing.perBase,
    baseUnitName: levels.at(-1)?.unitName || 'หน่วย',
    piecesPerUnit: pricing.baseUnitsPerUnit,
    baseUnitsPerUnit: 1,
    variantLabel
  }
}

function productTiers(product) {
  if (product.variants?.length) {
    const tiers = product.variants.flatMap((variant) => {
      const levels = (variant.useOwnPrice ? variant.levels : product.levels) || []
      const variantLabel = [variant.number, variant.size].filter(Boolean).join(' ') || 'ไม่ระบุเบอร์'
      return levels.map((level, index) => buildTier(level, levels, `${variantLabel}-${level.unitName}-${index}`, variantLabel))
    })
    return tiers.length ? tiers : [{ key: 'default', unitName: 'หน่วย', price: 0, baseUnitsPerUnit: 1, variantLabel: null }]
  }
  const levels = product.levels || []
  const tiers = levels.map((level, index) => buildTier(level, levels, `${level.unitName}-${index}`, null))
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
  const isAdmin = profile?.role === 'admin'
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [receipts, setReceipts] = useState([])
  const [sales, setSales] = useState([])
  const [mode, setMode] = useState(() => localStorage.getItem('pricebook-document-mode') || 'order')
  const [documentKind, setDocumentKind] = useState(() => localStorage.getItem('pricebook-document-kind') || 'quote')
  const [search, setSearch] = useState('')
  const [partyName, setPartyName] = useState(() => localStorage.getItem('pricebook-document-party-name') || '')
  const [partyPhone, setPartyPhone] = useState(() => localStorage.getItem('pricebook-document-party-phone') || '')
  const [note, setNote] = useState(() => localStorage.getItem('pricebook-document-note') || '')
  const [includeQr, setIncludeQr] = useState(false)
  const [issuedAt, setIssuedAt] = useState(() => localStorage.getItem('pricebook-document-issued-at') || dateTimeInputValue())
  const [documentNumber, setDocumentNumber] = useState('')
  const [items, setItems] = useState(() => {
    try { return JSON.parse(localStorage.getItem('pricebook-document-items') || '[]') } catch { return [] }
  })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [editingOrderId, setEditingOrderId] = useState(null)
  const [previewOrder, setPreviewOrder] = useState(null)
  const [editingCollection, setEditingCollection] = useState('orders')
  const [historySearch, setHistorySearch] = useState('')
  const [historyType, setHistoryType] = useState('all')
  const [historyDate, setHistoryDate] = useState('')
  const [historyUser, setHistoryUser] = useState('')
  const [previewZoom, setPreviewZoom] = useState(100)
  const searchRef = useRef(null)
  const documentRef = useRef(null)
  const previewPages = useMemo(() => {
    if (!previewOrder || !Array.isArray(previewOrder.items) || previewOrder.items.length === 0) return [{ ...previewOrder, items: previewOrder?.items || [] }]
    const pageSize = 10
    const totalPages = Math.max(1, Math.ceil(previewOrder.items.length / pageSize))
    return Array.from({ length: totalPages }, (_, index) => ({
      ...previewOrder,
      items: previewOrder.items.slice(index * pageSize, (index + 1) * pageSize)
    }))
  }, [previewOrder])

  useEffect(() => {
    localStorage.setItem('pricebook-document-items', JSON.stringify(items))
    localStorage.setItem('pricebook-document-mode', mode)
    localStorage.setItem('pricebook-document-kind', documentKind)
    localStorage.setItem('pricebook-document-issued-at', issuedAt)
    localStorage.setItem('pricebook-document-party-name', partyName)
    localStorage.setItem('pricebook-document-party-phone', partyPhone)
    localStorage.setItem('pricebook-document-note', note)
  }, [partyName, partyPhone, note])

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
  const canManageDocument = (document) => isAdmin || (canEdit && document.sourceCollection !== 'goods_receipts')
  const canDeleteDocument = (document) => isAdmin || (canEdit && document.status === 'cancelled' && document.sourceCollection !== 'goods_receipts')
  const historyEntries = useMemo(() => [...documents, ...sales.map((sale) => ({ ...sale, sourceCollection: 'sales' }))].filter((entry) => {
    const keyword = historySearch.trim().toLowerCase()
    const type = entry.type === 'sale' ? 'sale' : entry.type === 'goods_receipt' ? 'goods_receipt' : 'order'
    const date = entry.createdAt?.toDate ? entry.createdAt.toDate() : new Date(entry.issuedAt || entry.createdAt || 0)
    const dateValue = Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
    const owner = entry.createdByName || entry.soldByName || ''
    return (!keyword || [entry.number, entry.partyName, entry.customerName, owner].some((value) => String(value || '').toLowerCase().includes(keyword))) && (historyType === 'all' || type === historyType) && (!historyDate || dateValue === historyDate) && (!historyUser || owner === historyUser)
  }), [documents, sales, historyDate, historySearch, historyType, historyUser])
  const historyUsers = useMemo(() => [...new Set(historyEntries.map((entry) => entry.createdByName || entry.soldByName).filter(Boolean))], [historyEntries])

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
      const itemKey = `${product.id}-${tier.variantLabel || ''}-${tier.unitName}-${Date.now()}-${current.length}`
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
          baseUnitPrice: tier.baseUnitPrice,
          baseUnitName: tier.baseUnitName,
          piecesPerUnit: tier.piecesPerUnit,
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
          baseUnitPrice: nextTier.baseUnitPrice,
          baseUnitName: nextTier.baseUnitName,
          piecesPerUnit: nextTier.piecesPerUnit,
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
    setIncludeQr(false)
    setIssuedAt(dateTimeInputValue())
    setDocumentNumber('')
    localStorage.removeItem('pricebook-document-items')
    localStorage.removeItem('pricebook-document-mode')
    localStorage.removeItem('pricebook-document-issued-at')
    localStorage.removeItem('pricebook-document-party-name')
    localStorage.removeItem('pricebook-document-party-phone')
    localStorage.removeItem('pricebook-document-note')
    if (!keepMessage) setMessage('')
  }

  const editOrder = (order) => {
    setEditingOrderId(order.id)
    setEditingCollection(order.sourceCollection || 'orders')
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
      await updateDoc(doc(db, editingCollection, editingOrderId), {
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
      const collectionName = order.sourceCollection || 'orders'
      await updateDoc(doc(db, collectionName, order.id), {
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
      const filename = previewOrder.number || 'document'
      const papers = Array.from(documentRef.current.querySelectorAll('.document-template'))
      if (!papers.length) throw new Error('ไม่พบกระดาษเอกสาร')

      if (format === 'image') {
        if (papers.length > 1 && !/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
          const zip = new (await import('jszip')).default()
          for (const [index, paper] of papers.entries()) {
            const canvas = await captureA4Document(paper)
            const blob = await canvasToBlob(canvas)
            zip.file(`${filename}-page-${index + 1}.png`, blob)
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' })
          const objectUrl = URL.createObjectURL(zipBlob)
          const link = document.createElement('a')
          link.href = objectUrl
          link.download = `${filename}.zip`
          link.rel = 'noopener'
          document.body.appendChild(link)
          link.click()
          link.remove()
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
          return
        }

        for (const [index, paper] of papers.entries()) {
          const canvas = await captureA4Document(paper)
          const blob = await canvasToBlob(canvas)
          const objectUrl = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = objectUrl
          link.download = `${filename}${papers.length > 1 ? `-${index + 1}` : ''}.png`
          link.rel = 'noopener'
          document.body.appendChild(link)
          link.click()
          link.remove()
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
        }
        return
      }

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
      for (const [index, paper] of papers.entries()) {
        const canvas = await captureA4Document(paper)
        const dataUrl = canvas.toDataURL('image/png')
        const { x, y, width, height } = fitCanvasOnA4(canvas)
        if (index > 0) pdf.addPage()
        pdf.addImage(dataUrl, 'PNG', x, y, width, height, undefined, 'FAST')
      }
      const pdfBlob = pdf.output('blob')
      const objectUrl = URL.createObjectURL(pdfBlob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `${filename}.pdf`
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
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
          type: mode === 'receiving' ? 'receiving' : documentKind === 'receipt' ? 'receipt' : 'quote',
          status: 'draft',
          partyName: partyName.trim(),
          partyPhone: partyPhone.trim(),
          note: note.trim(),
          includePromptPayQr: includeQr,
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
        const receivedByProduct = new Map()
        items.forEach((item) => {
          receivedByProduct.set(item.productId, (receivedByProduct.get(item.productId) || 0) + item.qty * item.baseUnitsPerUnit)
        })
        const productIds = [...receivedByProduct.keys()]
        const refs = productIds.map((productId) => doc(db, 'products', productId))
        const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)))
        snapshots.forEach((snapshot, index) => {
          if (!snapshot.exists()) throw new Error(`ไม่พบสินค้า: ${productIds[index]}`)
          const received = receiveStockIntoWarehouse(
            getStockSplit(snapshot.data()),
            receivedByProduct.get(productIds[index])
          )
          tx.update(refs[index], {
            ...buildStockFields(received.stockShelf, received.stockWarehouse),
            updatedAt: serverTimestamp()
          })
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
    const isQuote = sale.stockDeducted === false
    if (!canEdit || sale.status === 'cancelled' || !window.confirm(isQuote ? `ยกเลิกใบเสนอราคา ${sale.number || sale.id} หรือไม่?` : `ยกเลิกบิล ${sale.number || sale.id} และคืนสต็อกหรือไม่?`)) return
    setBusy(true)
    try {
      await runTransaction(db, async (tx) => {
        const saleRef = doc(db, 'sales', sale.id)
        const currentSale = await tx.get(saleRef)
        if (!currentSale.exists() || currentSale.data().status === 'cancelled') throw new Error('บิลถูกยกเลิกไปแล้ว')
        const stockItems = currentSale.data().stockDeducted === false ? [] : (currentSale.data().items || []).filter((item) => item.productId && item.baseUnitsPerUnit)
        const restoredByProduct = new Map()
        stockItems.forEach((item) => {
          const current = restoredByProduct.get(item.productId) || { shelf: 0, warehouse: 0 }
          if (item.stockDeductedFromShelf !== undefined || item.stockDeductedFromWarehouse !== undefined) {
            current.shelf += Number(item.stockDeductedFromShelf) || 0
            current.warehouse += Number(item.stockDeductedFromWarehouse) || 0
          } else {
            current.warehouse += item.qty * item.baseUnitsPerUnit
          }
          restoredByProduct.set(item.productId, current)
        })
        const productIds = [...restoredByProduct.keys()]
        const refs = productIds.map((productId) => doc(db, 'products', productId))
        const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)))
        snapshots.forEach((snapshot, index) => {
          if (snapshot.exists()) {
            const split = getStockSplit(snapshot.data())
            const restored = restoredByProduct.get(productIds[index])
            const nextStock = restoreStockAllocation(split, restored)
            tx.update(refs[index], {
              ...buildStockFields(nextStock.stockShelf, nextStock.stockWarehouse),
              updatedAt: serverTimestamp()
            })
          }
        })
        tx.update(saleRef, { status: 'cancelled', cancelledAt: serverTimestamp(), cancelledByName: profile?.name || '' })
      })
      setMessage(isQuote ? 'ยกเลิกใบเสนอราคาแล้ว' : 'ยกเลิกบิลและคืนสต็อกแล้ว')
    } catch (error) {
      setMessage(`ยกเลิกไม่สำเร็จ: ${error.code === 'permission-denied' ? 'สิทธิ์ Firestore ยังไม่อัปเดต กรุณา deploy firestore.rules' : error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const deleteHistoricalDocument = async (entry) => {
    if (!canEdit || (!isAdmin && entry.status !== 'cancelled')) return
    if (!window.confirm(`ลบบิล ${entry.number || entry.id} ถาวรหรือไม่?`)) return
    setBusy(true)
    try {
      await deleteDoc(doc(db, entry.sourceCollection || 'orders', entry.id))
      setMessage('ลบบิลแล้ว')
    } catch (error) {
      setMessage(`ลบบิลไม่สำเร็จ: ${error.message}`)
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

      {mode !== 'history' && (
        <div className="field-row">
          <label className="field checkbox-field">
            <input type="radio" name="document-kind" checked={documentKind === 'quote'} onChange={() => setDocumentKind('quote')} />
            <span>ใบเสนอราคา</span>
          </label>
          <label className="field checkbox-field">
            <input type="radio" name="document-kind" checked={documentKind === 'receipt'} onChange={() => setDocumentKind('receipt')} />
            <span>ใบเสร็จรับเงิน</span>
          </label>
        </div>
      )}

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
          {items.map((item) => {
            const unitPrice = Number(item.unitPrice ?? item.price) || 0
            return (
              <div className="pos-cart-row" key={item.key}>
                <div className="pos-cart-info">
                  <strong>{item.productName || item.name}</strong>
                  <span className="muted small">{item.unitName} · ฿{formatBaht(unitPrice)}</span>
                </div>
                <input className="small-number-input" type="number" min="1" value={item.qty} onChange={(event) => setItems((current) => current.map((entry) => entry.key === item.key ? { ...entry, qty: Math.max(1, Number(event.target.value) || 1) } : entry))} />
                <strong>฿{formatBaht(unitPrice * item.qty)}</strong>
                <button className="icon-btn danger" type="button" onClick={() => setItems((current) => current.filter((entry) => entry.key !== item.key))}>✕</button>
              </div>
            )
          })}
          <input className="search-input" placeholder="หมายเหตุ" value={note} onChange={(event) => setNote(event.target.value)} />
          {mode === 'order' && <label className="pos-check"><input type="checkbox" checked={includeQr} onChange={(event) => setIncludeQr(event.target.checked)} /> แนบ QR พร้อมเพย์ในช่องทางชำระเงิน</label>}
          <div className="pos-total-row"><span>รวมทั้งหมด</span><span>฿{formatBaht(total)}</span></div>
          <div className="form-actions"><button className="btn btn-ghost" type="button" onClick={reset}>{editingOrderId ? 'ยกเลิกแก้ไข' : 'ล้าง'}</button><button className="btn btn-primary" type="button" disabled={busy || !items.length || !canEdit} onClick={editingOrderId ? saveEditedOrder : mode === 'order' ? saveOrder : receiveStock}>{busy ? 'กำลังบันทึก...' : editingOrderId ? 'บันทึกการแก้ไข' : mode === 'order' ? 'บันทึกออร์เดอร์' : 'รับสินค้าเข้าสต็อก'}</button></div>
        </div>
      ) : (
        <div className="stack">
          <h3>ประวัติ / ยกเลิกเอกสาร</h3>
          <input className="search-input" placeholder="ค้นหาเลขบิล, ลูกค้า หรือผู้ใช้งาน" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} />
          <div className="history-filter-row"><select className="search-input" value={historyType} onChange={(event) => setHistoryType(event.target.value)}><option value="all">ทุกประเภทเอกสาร</option><option value="sale">บิลขาย</option><option value="order">ใบสั่งซื้อ</option><option value="goods_receipt">ใบรับสินค้า</option></select><input className="search-input" type="date" value={historyDate} onChange={(event) => setHistoryDate(event.target.value)} /><select className="search-input" value={historyUser} onChange={(event) => setHistoryUser(event.target.value)}><option value="">ผู้ใช้งานทั้งหมด</option>{historyUsers.map((user) => <option key={user} value={user}>{user}</option>)}</select></div>
          {historyEntries.map((entry) => {
            const canAct = canManageDocument(entry)
            return (
              <div className="pos-cart-row" key={`${entry.sourceCollection || 'orders'}-${entry.id}`}>
                <div className="pos-cart-info">
                  <strong>{entry.number || entry.id}</strong>
                  <span className="muted small">{entry.type === 'sale' ? 'บิลขาย' : entry.type === 'goods_receipt' ? 'ใบรับสินค้า' : 'ใบสั่งซื้อ'} · {entry.partyName || entry.customerName || 'ไม่ระบุ'} · {entry.paymentMethod === 'promptpay' ? 'พร้อมเพย์' : entry.status} · {formatDocumentDate(entry.issuedAt || entry.createdAt)}</span>
                </div>
                <strong>฿{formatBaht(entry.total)}</strong>
                <button className="btn btn-ghost" type="button" onClick={() => setPreviewOrder(entry)}>ดู / ส่งออก</button>
                {canAct && entry.status !== 'cancelled' && entry.type === 'sale' && <button className="btn btn-ghost" type="button" onClick={() => cancelSale(entry)} disabled={busy}>{entry.stockDeducted === false ? 'ยกเลิก' : 'ยกเลิก/คืนสต็อก'}</button>}
                {canAct && entry.status !== 'cancelled' && entry.type !== 'sale' && <><button className="btn btn-ghost" type="button" onClick={() => editOrder(entry)}>แก้ไข</button><button className="btn btn-ghost" type="button" onClick={() => cancelOrder(entry)} disabled={busy}>ยกเลิก</button></>}
                {canDeleteDocument(entry) && (
                  <button className="btn btn-danger" type="button" onClick={() => deleteHistoricalDocument(entry)} disabled={busy}>ลบ</button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {message && <p className="muted">{message}</p>}
      {mode !== 'history' && <div className="stack"><h3>เอกสารล่าสุด</h3>{documents.slice(0, 10).map((order) => <div className="calc-line" key={`${order.sourceCollection || 'orders'}-${order.id}`}><span>{order.number} · {order.partyName || 'ไม่ระบุ'}</span><span>{order.status} <button className="icon-btn" type="button" onClick={() => setPreviewOrder(order)} title="ดูเอกสาร">ดู</button></span></div>)}</div>}
      {previewOrder && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewOrder(null) }}><div className="modal-card document-preview-modal" role="dialog" aria-modal="true"><div className="page-head"><h3>ตัวอย่างเอกสาร</h3><button className="icon-btn" type="button" onClick={() => setPreviewOrder(null)} aria-label="ปิด">✕</button></div><div className="preview-controls"><button type="button" className="btn btn-ghost" onClick={() => setPreviewZoom((value) => Math.max(50, value - 10))}>−</button><span>{previewZoom}%</span><button type="button" className="btn btn-ghost" onClick={() => setPreviewZoom((value) => Math.min(200, value + 10))}>+</button><button type="button" className="btn btn-ghost" onClick={() => setPreviewZoom(100)}>A4</button></div><div ref={documentRef} className="document-preview-frame custom-scrollbar"><div className="document-preview-paper document-preview-paper--multi" style={{ transform: `scale(${previewZoom / 100})` }}><>{previewPages.map((page, index) => <DocumentTemplate key={`${page.id || page.number || 'page'}-${index}`} document={page} profile={profile} type={page.type} pageIndex={index} totalPages={previewPages.length} pageItems={page.items} />)}</></div></div><div className="form-actions"><button className="btn btn-ghost" type="button" onClick={() => exportDocument('image')} disabled={busy}>บันทึกเป็นภาพ</button><button className="btn btn-primary" type="button" onClick={() => exportDocument('pdf')} disabled={busy}>ดาวน์โหลด PDF</button></div></div></div>}
    </div>
  )
}
