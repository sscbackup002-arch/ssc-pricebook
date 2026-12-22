import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Timestamp,
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where
} from 'firebase/firestore'
import { db } from '../firebase'
import { formatBaht } from '../utils/format'
import { useAuth } from '../context/AuthContext'
import { jsPDF } from 'jspdf'
import JSZip from 'jszip'
import { addProductToCart, sellableTiers } from '../utils/cart'
import { getPromptPayAccounts } from '../utils/promptPay'
import DocumentTemplate from './DocumentTemplate'
import { bundleText, perBaseText, tierPricing } from '../utils/tierPricing'
import { captureA4Document, fitCanvasOnA4 } from '../utils/documentExport'
import { showToast } from '../utils/toast'
import { useShopSettings } from '../utils/shopSettings'
import { logActivity } from '../utils/activityLog'
import { allocateStockDeduction, buildStockFields, getStockSplit, getStockTotal } from '../stock/stockModel'
import PopupLayer from './PopupLayer'
import PromptPayQrPopup from './PromptPayQrPopup'
import Icon from './Icon'

const isMobileDevice = () => /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)

function CartItemSelectors({ item, onOpen }) {
  if (item.tiers?.length <= 1) {
    const unitPrice = Number(item.unitPrice || item.price) || 0
    return (
      <span className="muted small">
        {item.unitName} · ฿{formatBaht(unitPrice)}
      </span>
    )
  }

  return <button type="button" className="cart-step-chip" onClick={onOpen} aria-label={`เลือก Step สำหรับ ${item.productName || item.name}`}>Step: {item.unitName}<Icon name="chevron-right" size={14} /></button>
}

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

function escapeXml(value) {
  return String(value || '').replace(/[<>&'\"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[char]))
}

export default function PosPage({ cart: sharedCart, onCartChange, cartCreatedAt, onCartCreatedAt, onOpenSettings }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const isAdmin = profile?.role === 'admin'
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const cart = sharedCart
  const setCart = onCartChange
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [customerName, setCustomerName] = useState(() => localStorage.getItem('pricebook-cart-customer-name') || '')
  const [customerPhone, setCustomerPhone] = useState(() => localStorage.getItem('pricebook-cart-customer-phone') || '')
  const [orderNote, setOrderNote] = useState(() => localStorage.getItem('pricebook-cart-note') || '')
  const [documentKind, setDocumentKind] = useState(() => localStorage.getItem('pricebook-cart-document-kind') || 'quote')
  const [attachQr, setAttachQr] = useState(false)
  const [lastReceipt, setLastReceipt] = useState(null)
  const [showPreview, setShowPreview] = useState(false)
  const receiptRef = useRef(null)

  const [showToday, setShowToday] = useState(false)
  const [allTodaySales, setTodaySales] = useState([])
  const [showCartMenu, setShowCartMenu] = useState(false)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [tierPickerItem, setTierPickerItem] = useState(null)
  const [showCustomerInfo, setShowCustomerInfo] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [showSaveInfo, setShowSaveInfo] = useState(false)
  const [removedItem, setRemovedItem] = useState(null)
  const searchRef = useRef(null)
  const [activeResultIndex, setActiveResultIndex] = useState(0)
  const shop = useShopSettings()

  useEffect(() => {
    localStorage.setItem('pricebook-cart-customer-name', customerName)
    localStorage.setItem('pricebook-cart-customer-phone', customerPhone)
    localStorage.setItem('pricebook-cart-note', orderNote)
    localStorage.setItem('pricebook-cart-document-kind', documentKind)
  }, [customerName, customerPhone, orderNote, documentKind])

  useEffect(() => {
    const q = query(collection(db, 'products'), orderBy('name'))
    const unsub = onSnapshot(q, (snap) => {
      setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    return unsub
  }, [])

  useEffect(() => {
    if (!showToday || !canEdit) return
    const q = query(
      collection(db, 'sales'),
      where('createdAt', '>=', Timestamp.fromDate(startOfToday())),
      orderBy('createdAt', 'desc')
    )
    const unsub = onSnapshot(q, (snap) => {
      setTodaySales(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    return unsub
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToday])

  const results = useMemo(() => {
    const s = search.trim().toLowerCase()
    if (!s) return []
    return products.filter((p) => p.name?.toLowerCase().includes(s)).slice(0, 8)
  }, [products, search])

  useEffect(() => setActiveResultIndex(0), [search])

  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target
      const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
      if (event.key === '/' && !isTyping) {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && canEdit && cart.length) {
        event.preventDefault()
        saveSale()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  // saveSale is intentionally read from the current component scope.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, cart])

  const addToCart = (product, tier) => {
    if (cart.length === 0) onCartCreatedAt(new Date())
    const result = addProductToCart(cart, product, tier)
    setCart(result.cart)
    if (result.error) setSaveMsg(result.error)
    else setSaveMsg('')
    setSearch('')
  }

  const itMaxQty = (item, qty) => item.tracksStock && item.baseUnitsPerUnit ? Math.min(qty, Math.floor(item.availableStock / item.baseUnitsPerUnit)) : qty

  useEffect(() => {
    if (!saveMsg) return
    if (saveMsg.startsWith('✓') || /สำเร็จ|แล้ว/.test(saveMsg)) {
      showToast(saveMsg, 'success', 3000)
    } else {
      showToast(saveMsg, 'error', 3000)
    }
  }, [saveMsg])

  const updateQty = (key, qty) => {
    if (qty <= 0) {
      setCart((c) => c.filter((it) => it.key !== key))
      return
    }
    setCart((c) =>
      c.map((it) => {
        if (it.key !== key) return it
        const maxQty = it.tracksStock && it.baseUnitsPerUnit ? Math.floor(it.availableStock / it.baseUnitsPerUnit) : null
        return { ...it, qty: maxQty === null ? qty : Math.min(qty, maxQty) }
      })
    )
  }

  const removeItem = (key) => {
    const item = cart.find((entry) => entry.key === key)
    if (!item) return
    setCart((current) => current.filter((entry) => entry.key !== key))
    setRemovedItem(item)
  }

  useEffect(() => {
    if (!removedItem) return undefined
    const timer = window.setTimeout(() => setRemovedItem(null), 5000)
    return () => window.clearTimeout(timer)
  }, [removedItem])

  const undoRemoveItem = () => {
    if (!removedItem) return
    setCart((current) => [...current, removedItem])
    setRemovedItem(null)
    showToast('เพิ่มรายการกลับแล้ว', 'success', 3000)
  }
  const clearCart = ({ keepMessage = false } = {}) => {
    setCart([])
    onCartCreatedAt(null)
    localStorage.removeItem('pricebook-cart-customer-name')
    localStorage.removeItem('pricebook-cart-customer-phone')
    localStorage.removeItem('pricebook-cart-note')
    if (!keepMessage) setSaveMsg('')
  }

  const changeTier = (itemKey, tierKey) => {
    setCart((current) => current.map((item) => {
      if (item.key !== itemKey) return item
      const tier = item.tiers?.find((entry) => entry.id === tierKey)
      if (!tier) return item
      const baseUnitsPerUnit = Number(tier.baseUnitsPerUnit || 1)
      const baseUnitPrice = Number(tier.price) || 0
      const price = baseUnitPrice * baseUnitsPerUnit
      return {
        ...item,
        tierKey: tier.id,
        name: tier.variantLabel ? `${item.productName} (${tier.variantLabel})` : item.productName,
        unitName: tier.unitName,
        unitPrice: price,
        baseUnitPrice,
        price,
        baseUnitsPerUnit,
        baseUnitName: item.baseUnitName || 'ชิ้น',
        tracksStock: tier.tracksStock,
        availableStock: tier.tracksStock ? item.availableStock : null
      }
    }))
  }

  const total = cart.reduce((sum, it) => sum + it.price * it.qty, 0)
  const discount = 0
  const netTotal = total - discount
  const primaryLabel = documentKind === 'receipt' ? 'บันทึกการขาย' : 'บันทึกใบเสนอราคา'
  const hasPromptPay = getPromptPayAccounts(shop).length > 0
  const qrDisabledReason = !hasPromptPay ? 'ยังไม่ได้ตั้งค่าบัญชีธนาคารและ PromptPay' : ''

  const previewDocument = useMemo(() => {
    if (!cart.length) return null
    return {
      number: `PRE-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`,
      type: documentKind === 'receipt' ? 'receipt' : 'quote',
      items: cart.map((it) => ({
        key: it.key,
        productId: it.productId,
        productName: it.productName,
        name: it.name,
        unitName: it.unitName,
        price: it.price,
        baseUnitPrice: it.baseUnitPrice,
        baseUnitName: it.baseUnitName,
        qty: it.qty,
        baseUnitsPerUnit: it.baseUnitsPerUnit || 1
      })),
      total,
      partyName: customerName.trim(),
      partyPhone: customerPhone.trim(),
      note: orderNote.trim(),
      createdAt: new Date(),
      issuedAt: new Date(),
      createdByName: profile?.name || '',
      includePromptPayQr: attachQr
    }
  }, [attachQr, cart, customerName, customerPhone, documentKind, orderNote, profile?.name, total])

  const receiptText = () => {
    const source = lastReceipt || previewDocument || { items: cart, total, createdAt: new Date(), customerName, customerPhone, orderNote, number: 'ร่าง' }
    const lines = (source.items || []).map((it) => `${it.name} (${it.unitName}) x${it.qty} = ฿${formatBaht(it.price * it.qty)}`)
    const now = new Date().toLocaleString('th-TH')
    return [`${source.type === 'quote' ? 'ใบเสนอราคา' : 'ใบเสร็จ'} ${source.number || ''} - ${source.createdAt?.toLocaleString?.('th-TH') || now}`, source.customerName ? `ลูกค้า: ${source.customerName}` : '', ...lines, '', `รวมทั้งหมด: ฿${formatBaht(source.total)}`].filter(Boolean).join('\n')
  }

  const copyReceipt = async () => {
    try {
      await navigator.clipboard.writeText(receiptText())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      // เบราว์เซอร์บางตัวอาจไม่รองรับ clipboard API
    }
  }

  const saveBlobToDevice = async (blob, fileName) => {
    const file = new File([blob], fileName, { type: blob.type || 'image/png' })

    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      try {
        await navigator.share({
          title: fileName,
          text: 'บันทึกรูปภาพจาก Price Book',
          files: [file]
        })
        return
      } catch (error) {
        // บางมือถือไม่ยอม share หรือผู้ใช้ปิดหน้าต่าง ให้ fallback ต่อไป
      }
    }

    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = fileName
    link.rel = 'noopener'
    link.style.display = 'none'
    document.body.appendChild(link)

    try {
      link.click()
    } catch (error) {
      window.open(objectUrl, '_blank', 'noopener,noreferrer')
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
    }
  }

  const downloadReceiptImage = async () => {
    if (!receiptRef.current) return
    const source = lastReceipt || previewDocument || { number: 'draft' }
    const pages = Array.from(receiptRef.current.querySelectorAll('.document-template'))
    if (!pages.length) return

    if (pages.length > 1 && !isMobileDevice()) {
      const zip = new JSZip()
      for (const [index, paper] of pages.entries()) {
        const canvas = await captureA4Document(paper)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        zip.file(`${(source.number || 'receipt')}-page-${index + 1}.png`, blob)
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      const objectUrl = URL.createObjectURL(zipBlob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `${source.number || 'receipt'}.zip`
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      return
    }

    for (const [index, paper] of pages.entries()) {
      const canvas = await captureA4Document(paper)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      const fileName = `${source.number || 'receipt'}${pages.length > 1 ? `-${index + 1}` : ''}.png`
      await saveBlobToDevice(blob, fileName)
    }
  }

  const downloadReceiptPdf = async () => {
    if (!receiptRef.current) return
    const source = lastReceipt || previewDocument || { number: 'draft' }
    const pages = Array.from(receiptRef.current.querySelectorAll('.document-template'))
    if (!pages.length) return

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    for (const [index, paper] of pages.entries()) {
      const canvas = await captureA4Document(paper)
      const dataUrl = canvas.toDataURL('image/png')
      const { x, y, width, height } = fitCanvasOnA4(canvas)
      if (index > 0) pdf.addPage()
      pdf.addImage(dataUrl, 'PNG', x, y, width, height, undefined, 'FAST')
    }
    pdf.save(`${source.number || 'receipt'}.pdf`)
  }

  const previewCartDocument = () => {
    if (cart.length === 0) return
    setShowPreview(true)
  }

  const shareReceipt = async () => {
    if (!receiptRef.current) return
    const source = lastReceipt || { number: 'draft' }
    const paper = receiptRef.current.querySelector('.document-template')
    if (!paper) return
    const canvas = await captureA4Document(paper)
    const dataUrl = canvas.toDataURL('image/png')
    const response = await fetch(dataUrl)
    const file = new File([await response.blob()], `${source.number || 'receipt'}.png`, { type: 'image/png' })
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      await navigator.share({ title: 'ใบเสร็จ Price Book', files: [file] }).catch(() => {})
    } else {
      await copyReceipt()
    }
  }

  const saveSale = async (paymentArg = null) => {
    if (cart.length === 0) return
    const payment = paymentArg?.paymentMethod ? paymentArg : null
    const isQuote = documentKind !== 'receipt'
    setSaving(true)
    setSaveMsg('')
    try {
      const saleRef = doc(collection(db, 'sales'))
      const saleWorkLogRef = doc(db, 'work_logs', `sale_close-${saleRef.id}`)
      if (!isQuote && !profile?.pin) throw new Error('ไม่พบข้อมูลพนักงานสำหรับบันทึกการปิดการขาย')
      let saleItems = cart.map((it) => {
        const baseUnitPrice = it.baseUnitPrice ?? Number(it.unitPrice ?? it.price ?? 0)
        const unitPrice = Number.isFinite(baseUnitPrice) ? baseUnitPrice : 0
        return {
          productId: it.productId || null,
          name: it.name,
          unitName: it.unitName,
          baseUnitPrice: unitPrice,
          unitPrice,
          price: it.price,
          qty: it.qty,
          baseUnitsPerUnit: it.baseUnitsPerUnit || 1
        }
      })
      await runTransaction(db, async (tx) => {
        const stockDeductions = new Map()
        cart.forEach((it) => {
          if (isQuote || !it.tracksStock || !it.productId || !it.baseUnitsPerUnit) return
          stockDeductions.set(it.productId, (stockDeductions.get(it.productId) || 0) + it.qty * it.baseUnitsPerUnit)
        })
        const productRefs = [...stockDeductions.keys()].map((productId) => doc(db, 'products', productId))
        const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)))
        const stockSplitById = new Map(productSnaps.map((snap) => [snap.id, getStockSplit(snap.data() || {})]))
        const stockById = new Map(productSnaps.map((snap) => [snap.id, getStockTotal(snap.data() || {})]))
        stockDeductions.forEach((deduct, productId) => {
          if ((stockById.get(productId) ?? 0) < deduct) {
            const item = cart.find((entry) => entry.productId === productId)
            throw new Error(`สต็อกสินค้าไม่พอ: ${item?.name || productId}`)
          }
        })
        const remainingByProduct = new Map([...stockSplitById].map(([productId, split]) => [productId, { ...split }]))
        const allocationByProduct = new Map()
        saleItems = saleItems.map((item, index) => {
          const cartItem = cart[index]
          if (isQuote) return item
          if (!cartItem.tracksStock || !cartItem.productId || !cartItem.baseUnitsPerUnit) {
            return { ...item, stockDeductedFromShelf: 0, stockDeductedFromWarehouse: 0 }
          }
          const remaining = remainingByProduct.get(cartItem.productId)
          const quantity = cartItem.qty * cartItem.baseUnitsPerUnit
          const deduction = allocateStockDeduction(remaining, quantity)
          remaining.stockShelf = deduction.stockShelf
          remaining.stockWarehouse = deduction.stockWarehouse
          const allocation = allocationByProduct.get(cartItem.productId) || { shelf: 0, warehouse: 0 }
          allocation.shelf += deduction.deductedFromShelf
          allocation.warehouse += deduction.deductedFromWarehouse
          allocationByProduct.set(cartItem.productId, allocation)
          return {
            ...item,
            stockDeductedFromShelf: deduction.deductedFromShelf,
            stockDeductedFromWarehouse: deduction.deductedFromWarehouse
          }
        })
        stockDeductions.forEach((_, productId) => {
          const ref = doc(db, 'products', productId)
          const split = stockSplitById.get(productId)
          const allocation = allocationByProduct.get(productId) || { shelf: 0, warehouse: 0 }
          const stockShelf = split.stockShelf - allocation.shelf
          const stockWarehouse = split.stockWarehouse - allocation.warehouse
          tx.update(ref, {
            ...buildStockFields(stockShelf, stockWarehouse),
            updatedAt: serverTimestamp()
          })
        })
        tx.set(saleRef, {
          number: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${saleRef.id.slice(0, 5).toUpperCase()}`,
          type: 'sale',
          documentKind: isQuote ? 'quote' : 'receipt',
          status: isQuote ? 'quoted' : 'completed',
          ...(isQuote ? { stockDeducted: false, countsAsSale: false } : {}),
          items: saleItems,
          total,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          note: orderNote.trim(),
          createdAt: serverTimestamp(),
          soldByName: profile?.name || '',
          soldByRole: profile?.role || '',
          ...(payment ? { paymentMethod: payment.paymentMethod, paidAmount: payment.paidAmount, paymentAccountLabel: payment.paymentAccountLabel || '' } : {})
        })
        if (!isQuote) {
          tx.set(saleWorkLogRef, {
            type: 'sale_close',
            staffPin: profile.pin,
            staffName: profile.name || '',
            recordedByPin: profile.pin,
            recordedByName: profile.name || '',
            proxy: false,
            docNo: saleRef.id,
            items: saleItems.map((item) => ({
              productId: item.productId,
              name: item.name,
              quantity: item.qty,
              unit: item.unitName || 'หน่วย',
              value: Number(item.price) || 0
            })),
            totalValue: total,
            status: 'confirmed',
            createdAt: serverTimestamp()
          })
        }
      })

      setLastReceipt({ number: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${saleRef.id.slice(0, 5).toUpperCase()}`, items: saleItems, total, customerName, customerPhone, orderNote, createdAt: new Date(), soldByName: profile?.name || '', documentKind, includePromptPayQr: isQuote && attachQr })
      setSaveMsg(isQuote ? '✓ บันทึกใบเสนอราคาสำเร็จแล้ว (ไม่ตัดสต็อก)' : '✓ บันทึกการขายและตัดสต็อกสำเร็จแล้ว')
      clearCart({ keepMessage: true })
      setCustomerName('')
      setCustomerPhone('')
      setOrderNote('')
      if (payment?.paymentMethod === 'promptpay') {
        await logActivity({ action: 'รับเงินพร้อมเพย์', entityType: 'sale', entityName: saleRef.id, profile, details: `รับเงินพร้อมเพย์ ฿${formatBaht(payment.paidAmount)}` })
      }
    } catch (e) {
      setSaveMsg('เกิดข้อผิดพลาด: ' + e.message)
    }
    setSaving(false)
  }

  const todaySales = allTodaySales.filter((sale) => sale.countsAsSale !== false)
  const todayTotal = todaySales.reduce((sum, s) => sum + (s.total || 0), 0)
  const todayPromptPayTotal = todaySales.reduce((sum, sale) => sum + (sale.paymentMethod === 'promptpay' ? Number(sale.paidAmount ?? sale.total ?? 0) : 0), 0)

  return (
    <div className="page pos-page">
      <div className="page-head pos-page-head">
        <h2>ตะกร้า ({cart.reduce((sum, item) => sum + item.qty, 0)})</h2>
        <div className="pos-head-actions">
          {canEdit && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowToday(true)}>ยอดขายวันนี้</button>}
          <button type="button" className="icon-btn" aria-label="เมนูตะกร้า" title="เมนูตะกร้า" onClick={() => setShowCartMenu(true)}><Icon name="more" /></button>
        </div>
      </div>
      <p className="cart-meta">
        <span>ผู้ขาย: <strong>{profile?.name || '-'}</strong></span>
        <span aria-hidden="true">·</span>
        <span>เริ่ม {new Date(cartCreatedAt || Date.now()).toLocaleString('th-TH')}</span>
        <button type="button" className="icon-btn icon-btn-sm" aria-label="ข้อมูลเกี่ยวกับการบันทึก" title="ข้อมูลเกี่ยวกับการบันทึก" onClick={() => setShowSaveInfo(true)}><Icon name="info" size={16} /></button>
      </p>

      <section className="pos-summary-card" aria-label="สรุปบิล">
        <h3 className="pos-summary-title">สรุปบิล</h3>
        <div className="segmented-control" role="group" aria-label="ประเภทเอกสาร">
          <button type="button" className={documentKind === 'quote' ? 'active' : ''} aria-pressed={documentKind === 'quote'} onClick={() => setDocumentKind('quote')}>ใบเสนอราคา</button>
          <button type="button" className={documentKind === 'receipt' ? 'active' : ''} aria-pressed={documentKind === 'receipt'} onClick={() => setDocumentKind('receipt')}>ใบเสร็จรับเงิน</button>
        </div>
        <button type="button" className="pos-customer-toggle" aria-expanded={showCustomerInfo} onClick={() => setShowCustomerInfo((open) => !open)}>ข้อมูลลูกค้า (ไม่บังคับ)<Icon name="chevron-right" /></button>
        {showCustomerInfo && <div className="pos-customer-fields">
          <input className="search-input" aria-label="ชื่อลูกค้า" placeholder="ชื่อลูกค้า" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          <input className="search-input" aria-label="เบอร์โทรลูกค้า" placeholder="เบอร์โทรลูกค้า" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
          <input className="search-input pos-customer-note" aria-label="หมายเหตุ" placeholder="หมายเหตุ / รายละเอียดออร์เดอร์" value={orderNote} onChange={(e) => setOrderNote(e.target.value)} />
        </div>}
        <div className="pos-summary-total"><span>ยอดรวม</span><strong>฿{formatBaht(total)}</strong></div>
        {discount > 0 && <div className="pos-summary-total"><span>ส่วนลด</span><strong>−฿{formatBaht(discount)}</strong></div>}
        <div className="pos-summary-total pos-summary-net"><span>ยอดสุทธิ</span><strong>฿{formatBaht(netTotal)}</strong></div>
        {cart.length > 0 && documentKind !== 'receipt' && hasPromptPay && <label className="pos-check"><input type="checkbox" checked={attachQr} onChange={(event) => setAttachQr(event.target.checked)} /> แนบ QR พร้อมเพย์ในใบเสนอราคา</label>}
        <div className="pos-summary-actions">
          {canEdit && <button type="button" className="btn btn-primary pos-primary-btn" onClick={() => saveSale()} disabled={!cart.length || saving} title={!cart.length ? 'ตะกร้าว่าง' : undefined}>{saving ? 'กำลังบันทึก...' : primaryLabel}</button>}
          <div className="pos-summary-secondary">
            <button type="button" className="btn btn-secondary" onClick={() => setShowQr(true)} disabled={Boolean(qrDisabledReason)} title={qrDisabledReason || 'สร้าง QR รับเงินและระบุยอดเอง'}>QR เรียกเก็บเงิน</button>
            <button type="button" className="icon-btn" title="Preview เอกสาร" aria-label="Preview เอกสาร" onClick={previewCartDocument} disabled={!cart.length}><Icon name="eye" /></button>
            <button type="button" className="icon-btn" title="คัดลอกเอกสาร" aria-label="คัดลอกเอกสาร" onClick={copyReceipt} disabled={!cart.length}><Icon name="copy" /></button>
            <button type="button" className="icon-btn" title="พิมพ์เอกสาร" aria-label="พิมพ์เอกสาร" onClick={() => window.print()} disabled={!cart.length}><Icon name="print" /></button>
          </div>
          {qrDisabledReason && <p className="pos-qr-unavailable">{qrDisabledReason}{!hasPromptPay && isAdmin && <button type="button" onClick={onOpenSettings}>ไปที่ตั้งค่า</button>}</p>}
        </div>
      </section>

      {lastReceipt && (
        <div className="form-card pos-receipt-actions">
          <strong>เอกสารล่าสุด: {lastReceipt.number}</strong>
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={downloadReceiptPdf}>บันทึก PDF</button>
            <button type="button" className="btn btn-ghost" onClick={downloadReceiptImage}>บันทึกรูปภาพ</button>
            <button type="button" className="btn btn-ghost" onClick={shareReceipt}>แชร์</button>
            <button type="button" className="btn btn-primary" onClick={() => { setLastReceipt(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>กลับไปตะกร้า</button>
          </div>
          <div ref={receiptRef} className="document-preview-frame receipt-preview">
            <div className="document-preview-paper"><DocumentTemplate
              document={{
                ...lastReceipt,
                type: lastReceipt.documentKind === 'receipt' ? 'receipt' : 'quote',
                partyName: lastReceipt.customerName,
                partyPhone: lastReceipt.customerPhone,
                createdByName: lastReceipt.soldByName,
                note: lastReceipt.orderNote
              }}
              profile={profile}
              type={lastReceipt.documentKind === 'receipt' ? 'receipt' : 'quote'}
            /></div>
          </div>
        </div>
      )}

      {showToday && canEdit && (
        <PopupLayer title="ยอดขายวันนี้" description={`ทั้งหมด ${todaySales.length} บิล`} onClose={() => setShowToday(false)} className="pos-dialog">
        <div className="form-card stack">
          <div className="calc-total">
            <span>ยอดขายวันนี้ ({todaySales.length} บิล)</span>
            <span>฿{formatBaht(todayTotal)}</span>
          </div>
          {todayPromptPayTotal > 0 && <div className="calc-line"><span>พร้อมเพย์</span><span>฿{formatBaht(todayPromptPayTotal)}</span></div>}
          {todaySales.length === 0 && <p className="muted small">ยังไม่มีการขายวันนี้</p>}
          {todaySales.map((s) => (
            <div key={s.id} className="calc-line">
              <span>
                {s.createdAt?.toDate ? s.createdAt.toDate().toLocaleTimeString('th-TH') : ''} ·{' '}
                {s.items?.length || 0} รายการ{s.paymentMethod === 'promptpay' ? ' · พร้อมเพย์' : ''}
              </span>
              <span>฿{formatBaht(s.total)}</span>
            </div>
          ))}
        </div>
        </PopupLayer>
      )}

      <div className="pos-search-wrap">
        <input
          ref={searchRef}
          className="search-input"
          placeholder="พิมพ์ชื่อสินค้าเพื่อเพิ่มลงบิล..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActiveResultIndex((index) => Math.min(index + 1, results.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActiveResultIndex((index) => Math.max(index - 1, 0))
            } else if (event.key === 'Enter' && results[activeResultIndex]) {
              event.preventDefault()
              const tier = sellableTiers(results[activeResultIndex])[0]
              if (tier) addToCart(results[activeResultIndex], tier)
            }
          }}
        />
        {results.length > 0 && (
          <div className="pos-results">
            {results.map((p) => (
              <div
                key={p.id}
                className={`pos-result-item pos-result-clickable ${results[activeResultIndex]?.id === p.id ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  const firstTier = sellableTiers(p)[0]
                  if (firstTier) addToCart(p, firstTier)
                  else setSaveMsg(`สินค้านี้ยังไม่มีหน่วยหรือราคา: ${p.name}`)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    const firstTier = sellableTiers(p)[0]
                    if (firstTier) addToCart(p, firstTier)
                  }
                }}
              >
                <span className="pos-result-name">{p.name}</span>
                <div className="pos-result-tiers">
                  {sellableTiers(p).map((t) => (
                    <button
                      key={`${t.variantLabel || ''}-${t.id}`}
                      type="button"
                      className="chip pos-tier-chip"
                      onClick={(event) => {
                        event.stopPropagation()
                        addToCart(p, t)
                      }}
                    >
                      {t.variantLabel ? `${t.variantLabel} · ` : ''}
                      {t.unitName} ฿{formatBaht(tierPricing(t).total)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="empty-state pos-empty">
          <strong>ตะกร้าว่าง</strong>
          <p className="muted small">ค้นหาสินค้าด้านบน (กด / เพื่อพิมพ์ค้นหา) แล้วเลือกหน่วยที่จะขาย</p>
        </div>
      ) : (
        <div className="pos-cart">
          <div className="pos-cart-header" aria-hidden="true">
            <span>สินค้า</span><span>จำนวน</span><span>ยอด</span><span />
          </div>
          {cart.map((it) => {
            const pricing = tierPricing({ price: it.baseUnitPrice ?? it.price, baseUnitsPerUnit: it.baseUnitsPerUnit })
            const bundle = bundleText(pricing, it.baseUnitName, it.unitName)

            return (
              <div key={it.key} className="pos-cart-row">
                <div className="pos-cart-info">
                  <span className="pos-cart-name">{it.name}</span>
                  <CartItemSelectors item={it} onOpen={() => setTierPickerItem(it)} />
                  <small className="muted small">{bundle || `฿${formatBaht(it.price)} × ${it.qty}`}{bundle ? ` · × ${it.qty}` : ''}</small>
                </div>
                <div className="pos-cart-qty">
                  <button type="button" className="icon-btn" aria-label={`ลดจำนวน ${it.name}`} onClick={() => updateQty(it.key, it.qty - 1)}>
                    −
                  </button>
                  <input className="pos-cart-qty-input" aria-label={`จำนวน ${it.name}`} inputMode="numeric" value={it.qty} onChange={(event) => updateQty(it.key, Math.max(1, Number(event.target.value) || 1))} onFocus={(event) => event.target.select()} />
                  <button type="button" className="icon-btn" aria-label={`เพิ่มจำนวน ${it.name}`} onClick={() => updateQty(it.key, it.qty + 1)}>
                    +
                  </button>
                </div>
                <span className="pos-cart-line-total">฿{formatBaht(it.price * it.qty)}</span>
                <button type="button" className="icon-btn pos-cart-remove" aria-label={`ลบ ${it.name}`} title="ลบรายการ" onClick={() => removeItem(it.key)}><Icon name="delete" /></button>
              </div>
            )
          })}
        </div>
      )}

      <div className="pos-mobile-bar">
        <button type="button" onClick={() => setShowSummary(true)} disabled={!cart.length} aria-label="ดูสรุปบิล"><span>ยอดสุทธิ</span><strong>฿{formatBaht(netTotal)}</strong></button>
        <button type="button" className="btn btn-secondary" onClick={() => setShowQr(true)} disabled={Boolean(qrDisabledReason)} title={qrDisabledReason || 'สร้าง QR รับเงินและระบุยอดเอง'}>QR</button>
        {canEdit && <button type="button" className="btn btn-primary" onClick={() => saveSale()} disabled={!cart.length || saving}>{saving ? 'กำลังบันทึก...' : primaryLabel}</button>}
      </div>

      {showPreview && previewDocument && (() => {
        const pages = Array.isArray(previewDocument.items) && previewDocument.items.length > 0
          ? Array.from({ length: Math.max(1, Math.ceil(previewDocument.items.length / 10)) }, (_, index) => ({
              ...previewDocument,
              partyName: customerName,
              partyPhone: customerPhone,
              createdByName: profile?.name || '',
              note: orderNote,
              items: previewDocument.items.slice(index * 10, (index + 1) * 10)
            }))
          : [{
              ...previewDocument,
              partyName: customerName,
              partyPhone: customerPhone,
              createdByName: profile?.name || '',
              note: orderNote,
              items: previewDocument.items || []
            }]

        return (
          <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowPreview(false) }}>
            <div className="modal-card document-preview-modal" role="dialog" aria-modal="true">
              <div className="page-head">
                <h3>Preview เอกสาร</h3>
                <button className="icon-btn" type="button" onClick={() => setShowPreview(false)} aria-label="ปิด">✕</button>
              </div>
              <div className="preview-controls">
                <button type="button" className="btn btn-ghost" onClick={downloadReceiptPdf}>ดาวน์โหลด PDF</button>
                <button type="button" className="btn btn-ghost" onClick={downloadReceiptImage}>ดาวน์โหลดรูปภาพ</button>
                <button type="button" className="btn btn-ghost" onClick={() => setShowPreview(false)}>ปิด</button>
              </div>
              <div ref={receiptRef} className="document-preview-frame custom-scrollbar">
                <div className="document-preview-paper document-preview-paper--multi">
                  {pages.map((page, index) => (
                    <DocumentTemplate
                      key={`preview-page-${index}`}
                      document={page}
                      profile={profile}
                      type={documentKind === 'receipt' ? 'receipt' : 'quote'}
                      pageIndex={index}
                      totalPages={pages.length}
                      pageItems={page.items}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {showCartMenu && <PopupLayer title="เมนูตะกร้า" description="จัดการรายการในตะกร้า" onClose={() => setShowCartMenu(false)} className="pos-dialog">
        <button type="button" className="btn btn-danger-soft" onClick={() => { setShowCartMenu(false); setShowClearConfirm(true) }} disabled={!cart.length}><Icon name="trash" />ล้างตะกร้า</button>
      </PopupLayer>}

      {showClearConfirm && <PopupLayer title="ล้างตะกร้า" description={`จะลบสินค้า ${cart.reduce((sum, item) => sum + item.qty, 0)} ชิ้น จาก ${cart.length} รายการ`} onClose={() => setShowClearConfirm(false)} className="pos-dialog" footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowClearConfirm(false)}>ยกเลิก</button><button type="button" className="btn btn-danger" onClick={() => { clearCart(); setShowClearConfirm(false) }}>ล้างตะกร้า</button></>}>
        <p className="muted small">รายการและข้อมูลลูกค้าที่กรอกไว้จะถูกล้างออกจากอุปกรณ์นี้</p>
      </PopupLayer>}

      {tierPickerItem && <PopupLayer title="เลือก Step" description={tierPickerItem.productName || tierPickerItem.name} onClose={() => setTierPickerItem(null)} className="pos-dialog">
        <div className="tier-selector">
          {tierPickerItem.tiers.map((tier) => {
            const pricing = tierPricing(tier)
            const baseUnitName = tierPickerItem.baseUnitName
            return <button key={tier.id} type="button" className={`tier-select-btn ${tier.id === tierPickerItem.tierKey ? 'active' : ''}`} aria-pressed={tier.id === tierPickerItem.tierKey} onClick={() => { changeTier(tierPickerItem.key, tier.id); setTierPickerItem(null) }}>
              <span className="tier-select-main"><span>{tier.variantLabel ? `${tier.variantLabel} · ` : ''}{tier.unitName}</span><strong>{perBaseText(pricing, baseUnitName)}</strong></span>
              {bundleText(pricing, baseUnitName, tier.unitName) && <small className="muted">{bundleText(pricing, baseUnitName, tier.unitName)}</small>}
            </button>
          })}
        </div>
      </PopupLayer>}

      {showSummary && <PopupLayer title="สรุปบิล" description={`${cart.length} รายการ · ${documentKind === 'receipt' ? 'ใบเสร็จรับเงิน' : 'ใบเสนอราคา'}`} onClose={() => setShowSummary(false)} className="pos-dialog">
        <div className="pos-summary-total"><span>ยอดรวม</span><strong>฿{formatBaht(total)}</strong></div>
        {discount > 0 && <div className="pos-summary-total"><span>ส่วนลด</span><strong>−฿{formatBaht(discount)}</strong></div>}
        <div className="pos-summary-total pos-summary-net"><span>ยอดสุทธิ</span><strong>฿{formatBaht(netTotal)}</strong></div>
        <div className="segmented-control" role="group" aria-label="ประเภทเอกสาร">
          <button type="button" className={documentKind === 'quote' ? 'active' : ''} aria-pressed={documentKind === 'quote'} onClick={() => setDocumentKind('quote')}>ใบเสนอราคา</button>
          <button type="button" className={documentKind === 'receipt' ? 'active' : ''} aria-pressed={documentKind === 'receipt'} onClick={() => setDocumentKind('receipt')}>ใบเสร็จรับเงิน</button>
        </div>
        <div className="pos-summary-secondary">
          <button type="button" className="icon-btn" title="Preview เอกสาร" aria-label="Preview เอกสาร" onClick={() => { setShowSummary(false); previewCartDocument() }}><Icon name="eye" /></button>
          <button type="button" className="icon-btn" title="คัดลอกเอกสาร" aria-label="คัดลอกเอกสาร" onClick={copyReceipt}><Icon name="copy" /></button>
        </div>
        <button type="button" className="pos-customer-toggle pos-sheet-note" disabled>ข้อมูลลูกค้าอยู่ในการ์ด "สรุปบิล" ด้านล่างรายการ</button>
      </PopupLayer>}

      {showSaveInfo && <PopupLayer title="เกี่ยวกับการบันทึก" description="ปุ่มหลักเปลี่ยนตามประเภทเอกสาร" onClose={() => setShowSaveInfo(false)} className="pos-dialog">
        <div className="stack">
          <p className="small"><strong>ใบเสร็จรับเงิน → บันทึกการขาย:</strong> ตัดสต็อกและนับเป็นยอดขายวันนี้</p>
          <p className="small"><strong>ใบเสนอราคา → บันทึกใบเสนอราคา:</strong> เก็บเป็นประวัติเท่านั้น ไม่ตัดสต็อก ไม่นับเป็นยอดขาย</p>
          <p className="muted small">ลัดคีย์บอร์ด: / ค้นหาสินค้า · ↑ ↓ Enter เลือกสินค้า · Ctrl+Enter บันทึก · Esc ปิดหน้าต่าง</p>
        </div>
      </PopupLayer>}

      {showQr && <PromptPayQrPopup shop={shop} total={cart.length ? netTotal : 0} documentKind={cart.length ? documentKind : 'quote'} canEdit={canEdit && cart.length > 0} onClose={() => setShowQr(false)} onConfirmPayment={saveSale} />}

      {removedItem && <div className="pos-undo-bar" role="status"><span>ลบแล้ว · {removedItem.name}</span><button type="button" onClick={undoRemoveItem}>เลิกทำ</button></div>}

      <div className="print-only pos-receipt-print">
        <h3>{documentKind === 'receipt' ? 'ใบเสร็จ' : 'ใบเสนอราคา'}</h3>
        <p>{(lastReceipt?.createdAt || new Date()).toLocaleString('th-TH')}</p>
        {(lastReceipt?.customerName || customerName) && <p>ลูกค้า: {lastReceipt?.customerName || customerName}</p>}
        {(lastReceipt?.items || cart).map((it) => (
          <div key={it.key} className="pos-cart-row">
            <span>
              {it.name} ({it.unitName}) x{it.qty}
            </span>
            <span>฿{formatBaht(it.price * it.qty)}</span>
          </div>
        ))}
        <div className="pos-total-row">
          <span>รวมทั้งหมด</span>
          <span>฿{formatBaht(lastReceipt?.total ?? total)}</span>
        </div>
      </div>
    </div>
  )
}
