import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase'
import { formatBaht } from '../utils/format'

function sellableTiers(product) {
  if (product.variants?.length) {
    return product.variants.flatMap((v) => {
      const levels = v.useOwnPrice ? v.levels : product.levels
      const label = [v.number, v.size].filter(Boolean).join(' ') || 'ไม่ระบุเบอร์'
      return (levels || []).map((l) => ({ unitName: l.unitName, price: l.price, variantLabel: label, id: l.id }))
    })
  }
  return (product.levels || []).map((l) => ({ unitName: l.unitName, price: l.price, variantLabel: null, id: l.id }))
}

export default function PosPage() {
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([]) // [{ key, name, unitName, price, qty }]
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const q = query(collection(db, 'products'), orderBy('name'))
    const unsub = onSnapshot(q, (snap) => {
      setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    })
    return unsub
  }, [])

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
          name: tier.variantLabel ? `${product.name} (${tier.variantLabel})` : product.name,
          unitName: tier.unitName,
          price: Number(tier.price) || 0,
          qty: 1
        }
      ]
    })
    setSearch('')
  }

  const updateQty = (key, qty) => {
    if (qty <= 0) {
      setCart((c) => c.filter((it) => it.key !== key))
      return
    }
    setCart((c) => c.map((it) => (it.key === key ? { ...it, qty } : it)))
  }

  const removeItem = (key) => setCart((c) => c.filter((it) => it.key !== key))
  const clearCart = () => setCart([])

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

  return (
    <div className="page">
      <div className="page-head">
        <h2>คิดเงิน</h2>
      </div>
      <p className="muted small">เครื่องมือรวมยอดหน้าร้าน ไม่มีการบันทึกข้อมูลลงระบบ</p>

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
                    <button key={`${t.variantLabel || ''}-${t.id}`} type="button" className="chip pos-tier-chip" onClick={() => addToCart(p, t)}>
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

          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={clearCart}>
              ล้างบิล
            </button>
            <button type="button" className="btn btn-ghost" onClick={copyReceipt}>
              {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกใบเสร็จ'}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              พิมพ์ใบเสร็จ
            </button>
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
