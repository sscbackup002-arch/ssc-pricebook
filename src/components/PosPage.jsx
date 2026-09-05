import { useEffect, useMemo, useState } from 'react'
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

export default function PosPage() {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([]) // [{ key, productId, baseUnitsPerUnit, tracksStock, name, unitName, price, qty }]
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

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
    setCart((c) => {
      const key = `${product.id}-${tier.variantLabel || ''}-${tier.unitName}`
      const existing = c.find((it) => it.key === key)
      if (existing) {
        return c.map((it) => (it.key === key ? { ...it, qty: it.qty + 1 } : it))
      }
      return [
        ...c,
        {
          key,
          productId: tier.productId,
          baseUnitsPerUnit: tier.baseUnitsPerUnit,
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

  const updateQty = (key, qty) => {
    if (qty <= 0) {
      setCart((c) => c.filter((it) => it.key !== key))
      return
    }
    setCart((c) => c.map((it) => (it.key === key ? { ...it, qty } : it)))
  }

  const removeItem = (key) => setCart((c) => c.filter((it) => it.key !== key))
  const clearCart = () => {
    setCart([])
    setSaveMsg('')
  }

  const total = cart.reduce((sum, it) => sum + it.price * it.qty, 0)

  const receiptText = () => {
    const lines = cart.map((it) => `${it.name} (${it.unitName}) x${it.qty} = ฿${formatBaht(it.price * it.qty)}`)
    const now = new Date().toLocaleString('th-TH')
    return [`ใบเสร็จ - ${now}`, '', ...lines, '', `รวมทั้งหมด: ฿${formatBaht(total)}`].join('\n')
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

  const saveSale = async () => {
    if (cart.length === 0) return
    setSaving(true)
    setSaveMsg('')
    try {
      await addDoc(collection(db, 'sales'), {
        items: cart.map((it) => ({
          productId: it.productId || null,
          name: it.name,
          unitName: it.unitName,
          price: it.price,
          qty: it.qty
        })),
        total,
        createdAt: serverTimestamp(),
        soldByName: profile?.name || '',
        soldByRole: profile?.role || ''
      })

      for (const it of cart) {
        if (!it.tracksStock || !it.productId || !it.baseUnitsPerUnit) continue
        const ref = doc(db, 'products', it.productId)
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref)
          if (!snap.exists()) return
          const current = Number(snap.data().stock ?? 0)
          const deduct = it.qty * it.baseUnitsPerUnit
          tx.update(ref, { stock: Math.max(0, current - deduct), updatedAt: serverTimestamp() })
        })
      }

      setSaveMsg('✓ บันทึกการขายแล้ว ตัดสต็อกอัตโนมัติแล้ว')
      clearCart()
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
              <div key={p.id} className="pos-result-item">
                <span className="pos-result-name">{p.name}</span>
                <div className="pos-result-tiers">
                  {sellableTiers(p).map((t) => (
                    <button
                      key={`${t.variantLabel || ''}-${t.id}`}
                      type="button"
                      className="chip pos-tier-chip"
                      onClick={() => addToCart(p, t)}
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
        <p>{new Date().toLocaleString('th-TH')}</p>
        {cart.map((it) => (
          <div key={it.key} className="pos-cart-row">
            <span>
              {it.name} ({it.unitName}) x{it.qty}
            </span>
            <span>฿{formatBaht(it.price * it.qty)}</span>
          </div>
        ))}
        <div className="pos-total-row">
          <span>รวมทั้งหมด</span>
          <span>฿{formatBaht(total)}</span>
        </div>
      </div>
    </div>
  )
}
