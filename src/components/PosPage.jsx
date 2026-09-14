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
import { baseUnitsPerLevel } from '../utils/priceOptimizer'
import { useAuth } from '../context/AuthContext'
import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'

function sellableTiers(product) {
  if (product.variants?.length) {
    return product.variants.flatMap((v) => {
      const levels = v.useOwnPrice ? v.levels : product.levels
      const sizes = baseUnitsPerLevel(levels || [])
      const label = [v.number, v.size].filter(Boolean).join(' ') || 'ไม่ระบุเบอร์'
      return (levels || []).map((l, i) => ({
        unitName: l.unitName,
        price: l.price,
        variantLabel: label,
        id: l.id,
        productId: product.id,
        baseUnitsPerUnit: sizes[i],
        tracksStock: product.stock !== null && product.stock !== undefined
      }))
    })
  }
  const sizes = baseUnitsPerLevel(product.levels || [])
  return (product.levels || []).map((l, i) => ({
    unitName: l.unitName,
    price: l.price,
    variantLabel: null,
    id: l.id,
    productId: product.id,
    baseUnitsPerUnit: sizes[i],
    tracksStock: product.stock !== null && product.stock !== undefined
  }))
}

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

function escapeXml(value) {
  return String(value || '').replace(/[<>&'\"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[char]))
}

export default function PosPage() {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([]) // [{ key, productId, baseUnitsPerUnit, tracksStock, name, unitName, price, qty }]
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [orderNote, setOrderNote] = useState('')
  const [lastReceipt, setLastReceipt] = useState(null)
  const receiptRef = useRef(null)

  const [showToday, setShowToday] = useState(false)
  const [todaySales, setTodaySales] = useState([])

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
    if (tier.tracksStock && Number(product.stock ?? 0) < Number(tier.baseUnitsPerUnit || 1)) {
      setSaveMsg(`สต็อกสินค้าไม่พอ: ${product.name}`)
      return
    }
    setCart((c) => {
      const key = `${product.id}-${tier.variantLabel || ''}-${tier.unitName}`
      const existing = c.find((it) => it.key === key)
      if (existing) {
        const nextQty = itMaxQty(existing, existing.qty + 1)
        return c.map((it) => (it.key === key ? { ...it, qty: nextQty } : it))
      }
      return [
        ...c,
        {
          key,
          productId: tier.productId,
          baseUnitsPerUnit: tier.baseUnitsPerUnit,
          availableStock: tier.tracksStock ? Number(product.stock ?? 0) : null,
          tracksStock: tier.tracksStock,
          name: tier.variantLabel ? `${product.name} (${tier.variantLabel})` : product.name,
          unitName: tier.unitName,
          price: Number(tier.price) || 0,
          qty: 1
        }
      ]
    })
    setSearch('')
    setSaveMsg('')
  }

  const itMaxQty = (item, qty) => item.tracksStock && item.baseUnitsPerUnit ? Math.min(qty, Math.floor(item.availableStock / item.baseUnitsPerUnit)) : qty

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
    if (!keepMessage) setSaveMsg('')
  }

  const total = cart.reduce((sum, it) => sum + it.price * it.qty, 0)

  const receiptText = () => {
    const source = lastReceipt || { items: cart, total, createdAt: new Date(), customerName, customerPhone, orderNote, number: 'ร่าง' }
    const lines = source.items.map((it) => `${it.name} (${it.unitName}) x${it.qty} = ฿${formatBaht(it.price * it.qty)}`)
    const now = new Date().toLocaleString('th-TH')
    return [`ใบเสร็จ ${source.number || ''} - ${source.createdAt?.toLocaleString?.('th-TH') || now}`, source.customerName ? `ลูกค้า: ${source.customerName}` : '', ...lines, '', `รวมทั้งหมด: ฿${formatBaht(source.total)}`].filter(Boolean).join('\n')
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

  const downloadReceiptImage = async () => {
    if (!receiptRef.current) return
    const source = lastReceipt || { number: 'draft' }
    const dataUrl = await toPng(receiptRef.current, { pixelRatio: 2, backgroundColor: '#ffffff', skipFonts: true })
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `${source.number || 'receipt'}.png`
    link.click()
  }

  const downloadReceiptPdf = async () => {
    if (!receiptRef.current) return
    const source = lastReceipt || { number: 'draft' }
    const dataUrl = await toPng(receiptRef.current, { pixelRatio: 2, backgroundColor: '#ffffff', skipFonts: true })
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const width = 180
    const height = (receiptRef.current.offsetHeight * width) / receiptRef.current.offsetWidth
    pdf.addImage(dataUrl, 'PNG', 15, 15, width, height)
    pdf.save(`${source.number || 'receipt'}.pdf`)
  }

  const shareReceipt = async () => {
    if (!receiptRef.current) return
    const source = lastReceipt || { number: 'draft' }
    const dataUrl = await toPng(receiptRef.current, { pixelRatio: 2, backgroundColor: '#ffffff', skipFonts: true })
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
      const saleItems = cart.map((it) => ({
        productId: it.productId || null,
        name: it.name,
        unitName: it.unitName,
        price: it.price,
        qty: it.qty,
        baseUnitsPerUnit: it.baseUnitsPerUnit || 1
      }))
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

      setLastReceipt({ number: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${saleRef.id.slice(0, 5).toUpperCase()}`, items: saleItems, total, customerName, customerPhone, orderNote, createdAt: new Date() })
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
        <h2>คิดเงิน</h2>
        {canEdit && (
          <button type="button" className="btn btn-ghost" onClick={() => setShowToday((s) => !s)}>
            📊 ยอดขายวันนี้
          </button>
        )}
      </div>
      <p className="muted small">
        {canEdit ? 'กด "บันทึกการขาย" เพื่อเก็บยอดขายและตัดสต็อกอัตโนมัติ' : 'เครื่องมือคำนวณยอด ดูอย่างเดียว'}
      </p>

      <div className="pos-customer-fields">
        <input className="search-input" placeholder="ชื่อลูกค้า (ถ้ามี)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        <input className="search-input" placeholder="เบอร์โทรลูกค้า (ถ้ามี)" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
        <input className="search-input" placeholder="หมายเหตุ / รายละเอียดออร์เดอร์" value={orderNote} onChange={(e) => setOrderNote(e.target.value)} />
      </div>

      {lastReceipt && (
        <div className="form-card pos-receipt-actions">
          <strong>เอกสารล่าสุด: {lastReceipt.number}</strong>
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={downloadReceiptPdf}>บันทึก PDF</button>
            <button type="button" className="btn btn-ghost" onClick={downloadReceiptImage}>บันทึกรูปภาพ</button>
            <button type="button" className="btn btn-ghost" onClick={shareReceipt}>แชร์</button>
          </div>
          <div ref={receiptRef} className="receipt-preview">
            <h3>ใบเสร็จ {lastReceipt.number}</h3>
            {lastReceipt.customerName && <p>ลูกค้า: {lastReceipt.customerName}</p>}
            {lastReceipt.items.map((item, index) => <div className="calc-line" key={`${item.productId || item.name}-${item.unitName}-${index}`}><span>{item.name} x{item.qty}</span><span>฿{formatBaht(item.price * item.qty)}</span></div>)}
            <div className="calc-total"><span>รวมทั้งหมด</span><span>฿{formatBaht(lastReceipt.total)}</span></div>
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
          {cart.map((it) => (
            <div key={it.key} className="pos-cart-row">
              <div className="pos-cart-info">
                <span className="pos-cart-name">{it.name}</span>
                <span className="muted small">
                  {it.unitName} · ฿{formatBaht(it.price)}/หน่วย
                </span>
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
          ))}

          <div className="pos-total-row">
            <span>รวมทั้งหมด</span>
            <span>฿{formatBaht(total)}</span>
          </div>

          {saveMsg && <p className="muted small">{saveMsg}</p>}

          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={clearCart}>
              ล้างบิล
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

      <div className="print-only pos-receipt-print">
        <h3>ใบเสร็จ</h3>
        <p>{(lastReceipt?.createdAt || new Date()).toLocaleString('th-TH')}</p>
        {lastReceipt?.customerName && <p>ลูกค้า: {lastReceipt.customerName}</p>}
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
