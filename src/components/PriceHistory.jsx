import { useEffect, useState } from 'react'
import { collection, getDocs, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase'
import { formatBaht } from '../utils/format'

export default function PriceHistory({ productId }) {
  const [items, setItems] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const q = query(collection(db, 'products', productId, 'history'), orderBy('changedAt', 'desc'))
    getDocs(q).then((snap) => {
      if (cancelled) return
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [productId])

  if (loading) return <p className="muted small">กำลังโหลดประวัติ...</p>
  if (!items || items.length === 0) return <p className="muted small">ยังไม่มีประวัติการเปลี่ยนราคา</p>

  return (
    <div className="stack" style={{ gap: 10 }}>
      {items.map((h) => (
        <div key={h.id} className="history-item">
          <p className="muted small history-date">
            {h.changedAt?.toDate ? h.changedAt.toDate().toLocaleString('th-TH') : '-'}
            {h.changedByName ? ` · โดย ${h.changedByName}` : ''}
          </p>
          <ul className="history-levels">
            {(h.levels || []).map((l) => (
              <li key={l.id}>
                {l.unitName}: ฿{formatBaht(l.price)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
