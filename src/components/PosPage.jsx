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
import DocumentTemplate from './DocumentTemplate'
import { captureA4Document, fitCanvasOnA4 } from '../utils/documentExport'
import { showToast } from '../utils/toast'

const isMobileDevice = () => /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)

function CartItemSelectors({ item, onChange }) {
  if (item.tiers?.length <= 1) {
    const unitPrice = Number(item.unitPrice || item.price) || 0
    return (
      <span className="muted small">
        {item.unitName} · ฿{formatBaht(unitPrice)}
      </span>
    )
  }

  return (
    <select
      className="doc-tier-select"
      value={item.tierKey}
      onChange={(event) => onChange(event.target.value)}
      aria-label={`เลือกเบอร์และราคาสำหรับ ${item.productName || item.name}`}
    >
      {item.tiers.map((tier) => {
        const unitPrice = Number(tier.price) || 0
        return (
          <option key={`${tier.id}-${tier.variantLabel || ''}`} value={tier.id}>
            {tier.variantLabel ? `${tier.variantLabel} ` : ''}{tier.unitName} · ฿{formatBaht(unitPrice)}
          </option>
        )
      })}
    </select>
  )
}

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

function escapeXml(value) {
  return String(value || '').replace(/[<>&'\"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[char]))
}

export default function PosPage({ cart: sharedCart, onCartChange, cartCreatedAt, onCartCreatedAt }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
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
  const [lastReceipt, setLastReceipt] = useState(null)
  const [showPreview, setShowPreview] = useState(false)
  const receiptRef = useRef(null)

  const [showToday, setShowToday] = useState(false)
  const [todaySales, setTodaySales] = useState([])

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

  const removeItem = (key) => setCart((c) => c.filter((it) => it.key !== key))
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
        qty: it.qty,
        baseUnitsPerUnit: it.baseUnitsPerUnit || 1
      })),
      total,
      partyName: customerName.trim(),
      partyPhone: customerPhone.trim(),
      note: orderNote.trim(),
      createdAt: new Date(),
      issuedAt: new Date(),
      createdByName: profile?.name || ''
    }
  }, [cart, customerName, customerPhone, documentKind, orderNote, profile?.name, total])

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

  const saveSale = async () => {
    if (cart.length === 0) return
    setSaving(true)
    setSaveMsg('')
    try {
      const saleRef = doc(collection(db, 'sales'))
      const saleItems = cart.map((it) => {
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
          if (!it.tracksStock || !it.productId || !it.baseUnitsPerUnit) return
          stockDeductions.set(it.productId, (stockDeductions.get(it.productId) || 0) + it.qty * it.baseUnitsPerUnit)
        })
        const productRefs = [...stockDeductions.keys()].map((productId) => doc(db, 'products', productId))
        const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)))
        const stockById = new Map(productSnaps.map((snap) => [snap.id, Number(snap.data()?.stock ?? 0)]))
        stockDeductions.forEach((deduct, productId) => {
          if ((stockById.get(productId) ?? 0) < deduct) {
            const item = cart.find((entry) => entry.productId === productId)
            throw new Error(`สต็อกสินค้าไม่พอ: ${item?.name || productId}`)
          }
        })
        stockDeductions.forEach((deduct, productId) => {
          const ref = doc(db, 'products', productId)
          tx.update(ref, { stock: (stockById.get(productId) ?? 0) - deduct, updatedAt: serverTimestamp() })
        })
        tx.set(saleRef, {
          number: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${saleRef.id.slice(0, 5).toUpperCase()}`,
          type: 'sale',
          documentKind: documentKind === 'receipt' ? 'receipt' : 'quote',
          status: 'completed',
          items: saleItems,
          total,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          note: orderNote.trim(),
          createdAt: serverTimestamp(),
          soldByName: profile?.name || '',
          soldByRole: profile?.role || ''
        })
      })

      setLastReceipt({ number: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${saleRef.id.slice(0, 5).toUpperCase()}`, items: saleItems, total, customerName, customerPhone, orderNote, createdAt: new Date(), soldByName: profile?.name || '', documentKind })
      setSaveMsg('✓ บันทึกการขายและตัดสต็อกสำเร็จแล้ว')
      clearCart({ keepMessage: true })
      setCustomerName('')
      setCustomerPhone('')
      setOrderNote('')
    } catch (e) {
      setSaveMsg('เกิดข้อผิดพลาด: ' + e.message)
    }
    setSaving(false)
  }

  const todayTotal = todaySales.reduce((sum, s) => sum + (s.total || 0), 0)

  return (
    <div className="page">
      <div className="page-head">
        <h2>ตะกร้า</h2>
        {cart.length > 0 && <button type="button" className="btn btn-danger" onClick={() => { if (window.confirm('คุณต้องการลบสินค้าทั้งหมดในตะกร้าใช่หรือไม่?')) clearCart() }}>🗑️ ล้างตะกร้า</button>}
        {canEdit && (
          <button type="button" className="btn btn-ghost" onClick={() => setShowToday((s) => !s)}>
            📊 ยอดขายวันนี้
          </button>
        )}
      </div>
      <div className="cart-meta">
        <span>ผู้ขาย/ผู้รับออเดอร์: <strong>{profile?.name || '-'}</strong></span>
        <span>เวลาเริ่มรายการ: <strong>{new Date(cartCreatedAt || Date.now()).toLocaleString('th-TH')}</strong></span>
      </div>
      <p className="muted small">
        {canEdit ? 'กด "บันทึกการขาย" เพื่อเก็บยอดขายและตัดสต็อกอัตโนมัติ' : 'เครื่องมือคำนวณยอด ดูอย่างเดียว'}
      </p>

      <div className="pos-customer-fields">
        <input className="search-input" placeholder="ชื่อลูกค้า (ถ้ามี)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        <input className="search-input" placeholder="เบอร์โทรลูกค้า (ถ้ามี)" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
        <input className="search-input" placeholder="หมายเหตุ / รายละเอียดออร์เดอร์" value={orderNote} onChange={(e) => setOrderNote(e.target.value)} />
      </div>

      {cart.length > 0 && (
        <div className="field-row">
          <label className="field checkbox-field">
            <input type="radio" name="cart-document-kind" checked={documentKind === 'quote'} onChange={() => setDocumentKind('quote')} />
            <span>ใบเสนอราคา</span>
          </label>
          <label className="field checkbox-field">
            <input type="radio" name="cart-document-kind" checked={documentKind === 'receipt'} onChange={() => setDocumentKind('receipt')} />
            <span>ใบเสร็จรับเงิน</span>
          </label>
        </div>
      )}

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
        <div className="form-card stack">
          <div className="calc-total">
            <span>ยอดขายวันนี้ ({todaySales.length} บิล)</span>
            <span>฿{formatBaht(todayTotal)}</span>
          </div>
          {todaySales.length === 0 && <p className="muted small">ยังไม่มีการขายวันนี้</p>}
          {todaySales.map((s) => (
            <div key={s.id} className="calc-line">
              <span>
                {s.createdAt?.toDate ? s.createdAt.toDate().toLocaleTimeString('th-TH') : ''} ·{' '}
                {s.items?.length || 0} รายการ
              </span>
              <span>฿{formatBaht(s.total)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="pos-search-wrap">
        <input
          className="search-input"
          placeholder="พิมพ์ชื่อสินค้าเพื่อเพิ่มลงบิล..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {results.length > 0 && (
          <div className="pos-results">
            {results.map((p) => (
              <div
                key={p.id}
                className="pos-result-item pos-result-clickable"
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
                      {t.unitName} ฿{formatBaht(t.price)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="empty-state">
          <p>ยังไม่มีสินค้าในบิล</p>
          <p className="muted small">ค้นหาสินค้าด้านบนแล้วเลือกหน่วยที่จะขาย</p>
        </div>
      ) : (
        <div className="pos-cart">
          {cart.map((it) => {
            const unitBreakdown = Number(it.baseUnitsPerUnit || 1) > 1
              ? `฿${formatBaht(it.baseUnitPrice || 0)} × ${it.baseUnitsPerUnit} × ${it.qty} = ฿${formatBaht(it.price * it.qty)}`
              : `฿${formatBaht(it.price)} × ${it.qty} = ฿${formatBaht(it.price * it.qty)}`

            return (
              <div key={it.key} className="pos-cart-row">
                <div className="pos-cart-info">
                  <span className="pos-cart-name">{it.name}</span>
                  <CartItemSelectors item={it} onChange={(tierKey) => changeTier(it.key, tierKey)} />
                  <small className="muted small">{unitBreakdown}</small>
                </div>
                <div className="pos-cart-qty">
                  <button type="button" className="icon-btn" onClick={() => updateQty(it.key, it.qty - 1)}>
                    −
                  </button>
                  <span>{it.qty}</span>
                  <button type="button" className="icon-btn" onClick={() => updateQty(it.key, it.qty + 1)}>
                    +
                  </button>
                </div>
                <span className="pos-cart-line-total">฿{formatBaht(it.price * it.qty)}</span>
                <button type="button" className="icon-btn danger" onClick={() => removeItem(it.key)}>
                  ✕
                </button>
              </div>
            )
          })}

          <div className="pos-total-row">
            <span>รวมทั้งหมด</span>
            <span>฿{formatBaht(total)}</span>
          </div>

          <div className="form-actions">
            <button type="button" className="btn btn-danger" onClick={() => { if (window.confirm('คุณต้องการลบสินค้าทั้งหมดในตะกร้าใช่หรือไม่?')) clearCart() }}>
              🗑️ ล้างตะกร้า
            </button>
            <button type="button" className="btn btn-ghost" onClick={previewCartDocument}>
              👁️ Preview เอกสาร
            </button>
            <button type="button" className="btn btn-ghost" onClick={copyReceipt}>
              {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกใบเสร็จ'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
              พิมพ์ใบเสร็จ
            </button>
            {canEdit && (
              <button type="button" className="btn btn-primary" onClick={saveSale} disabled={saving}>
                {saving ? 'กำลังบันทึก...' : '✅ บันทึกการขาย'}
              </button>
            )}
          </div>
        </div>
      )}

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
