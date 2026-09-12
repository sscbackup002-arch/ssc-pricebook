import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'

const PUBLIC_FIELDS = ['name', 'category', 'note', 'image', 'levels', 'variants', 'code', 'number', 'size']
const RETENTION_DAYS = 30

export default function TrashBin() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [purgedNote, setPurgedNote] = useState('')

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'products'), async (snap) => {
      const trashed = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => p.deletedAt)

      // ลบถาวรอัตโนมัติสำหรับรายการที่อยู่ในถังขยะเกิน 30 วัน (เฉพาะแอดมิน เป็นคนกดโหลดหน้านี้)
      if (isAdmin) {
        const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000
        const expired = trashed.filter((p) => (p.deletedAt?.toMillis?.() || 0) < cutoff)
        if (expired.length) {
          for (const p of expired) {
            await deleteDoc(doc(db, 'products', p.id)).catch(() => {})
          }
          setPurgedNote(`ลบถาวรอัตโนมัติ ${expired.length} รายการที่เกิน ${RETENTION_DAYS} วัน`)
        }
      }

      setItems(trashed.filter((p) => !(p.deletedAt?.toMillis?.() < Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)))
      setLoading(false)
    })
    return unsub
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin])

  const daysLeft = (p) => {
    const deletedMs = p.deletedAt?.toMillis?.() || Date.now()
    const remain = RETENTION_DAYS - Math.floor((Date.now() - deletedMs) / (24 * 60 * 60 * 1000))
    return Math.max(0, remain)
  }

  const restore = async (p) => {
    const { deletedAt, deletedBy, ...rest } = p
    await updateDoc(doc(db, 'products', p.id), { deletedAt: null, deletedBy: null, updatedAt: serverTimestamp() })
    if (rest.shareEnabled) {
      const publicDoc = {}
      PUBLIC_FIELDS.forEach((k) => (publicDoc[k] = rest[k] ?? null))
      publicDoc.updatedAt = serverTimestamp()
      await setDoc(doc(db, 'public_products', p.id), publicDoc)
    }
    await logActivity({ action: 'restore', entityType: 'product', entityName: p.name, profile })
  }

  const purge = async (p) => {
    if (!confirm(`ลบ "${p.name}" ถาวร ย้อนกลับไม่ได้อีกแล้ว ใช่หรือไม่?`)) return
    await deleteDoc(doc(db, 'products', p.id))
    await deleteDoc(doc(db, 'public_products', p.id)).catch(() => {})
    await logActivity({ action: 'purge', entityType: 'product', entityName: p.name, profile })
  }

  return (
    <div className="stack">
      <p className="muted small">
        สินค้าที่ลบจะอยู่ในถังขยะ {RETENTION_DAYS} วัน ก่อนถูกลบถาวรอัตโนมัติ — กู้คืนได้ตลอดเวลาก่อนหมดอายุ
      </p>
      {purgedNote && <p className="muted small">{purgedNote}</p>}
      {loading && <p className="muted small">กำลังโหลด...</p>}
      {!loading && items.length === 0 && <p className="muted small">ถังขยะว่างเปล่า</p>}
      <div className="product-list">
        {items.map((p) => (
          <div key={p.id} className="product-card pending">
            <div className="product-card-head" style={{ cursor: 'default' }}>
              <div className="product-head-left">
                {p.image && <img src={p.image} alt={p.name} className="product-thumb" />}
                <div>
                  <h3>{p.name}</h3>
                  <p className="muted small product-meta">เหลืออีก {daysLeft(p)} วันก่อนลบถาวร</p>
                </div>
              </div>
            </div>
            <div className="product-card-body">
              <div className="form-actions">
                <button className="btn btn-primary" onClick={() => restore(p)}>
                  กู้คืน
                </button>
                {isAdmin && (
                  <button className="btn btn-danger" onClick={() => purge(p)}>
                    ลบถาวรตอนนี้
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
