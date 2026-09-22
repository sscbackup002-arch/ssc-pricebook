import { useCallback, useEffect, useState } from 'react'
import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'

const PUBLIC_FIELDS = ['name', 'category', 'note', 'image', 'levels', 'variants', 'code', 'number', 'size']
const RETENTION_DAYS = 30
const BATCH_SIZE = 200

async function purgeProducts(products) {
  for (let index = 0; index < products.length; index += BATCH_SIZE) {
    const batch = writeBatch(db)
    products.slice(index, index + BATCH_SIZE).forEach((product) => {
      batch.delete(doc(db, 'products', product.id))
      batch.delete(doc(db, 'public_products', product.id))
    })
    await batch.commit()
  }
}

export default function TrashBin() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [purgedNote, setPurgedNote] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [loadError, setLoadError] = useState('')

  const loadTrash = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      // ดึงเฉพาะสินค้าที่ถูกลบ (deletedAt != null) แทนการโหลดสินค้าทั้งหมดในระบบ
      // ลดจำนวน Firestore reads ต่อครั้งจากหลักพันเหลือเท่าที่อยู่ในถังขยะจริง
      const snap = await getDocs(query(collection(db, 'products'), where('deletedAt', '!=', null)))
      const trashed = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((product) => product.deletedAt)

      // ลบถาวรอัตโนมัติสำหรับรายการที่อยู่ในถังขยะเกิน 30 วัน (เฉพาะแอดมิน เป็นคนกดโหลดหน้านี้)
      if (isAdmin) {
        const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000
        const expired = trashed.filter((p) => (p.deletedAt?.toMillis?.() || 0) < cutoff)
        if (expired.length) {
          await purgeProducts(expired)
          setPurgedNote(`ลบถาวรอัตโนมัติ ${expired.length} รายการที่เกิน ${RETENTION_DAYS} วัน`)
        }
      }

      setItems(trashed.filter((p) => !(p.deletedAt?.toMillis?.() < Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)))
    } catch (error) {
      setLoadError(`โหลดถังขยะไม่สำเร็จ: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => { loadTrash() }, [loadTrash])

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

  const restoreAll = async () => {
    if (!items.length || !confirm(`กู้คืนสินค้าทั้งหมด ${items.length} รายการหรือไม่?`)) return
    setBulkBusy(true)
    try {
      for (let index = 0; index < items.length; index += 400) {
        const batch = writeBatch(db)
        items.slice(index, index + 400).forEach((item) => batch.update(doc(db, 'products', item.id), { deletedAt: null, deletedBy: null, updatedAt: serverTimestamp() }))
        await batch.commit()
      }
      await Promise.all(items.filter((item) => item.shareEnabled).map((item) => restore(item)))
      setPurgedNote(`กู้คืนสินค้าทั้งหมด ${items.length} รายการแล้ว`)
    } catch (error) {
      setPurgedNote(`กู้คืนทั้งหมดไม่สำเร็จ: ${error.message}`)
    } finally {
      setBulkBusy(false)
    }
  }

  const purgeAll = async () => {
    if (!isAdmin || !items.length || !confirm(`ลบสินค้าทั้งหมด ${items.length} รายการถาวรหรือไม่? การทำรายการนี้ย้อนกลับไม่ได้`)) return
    setBulkBusy(true)
    try {
      await purgeProducts(items)
      setPurgedNote(`ลบสินค้าทั้งหมด ${items.length} รายการถาวรแล้ว`)
    } catch (error) {
      setPurgedNote(`ลบทั้งหมดไม่สำเร็จ: ${error.message}`)
    } finally {
      setBulkBusy(false)
    }
  }

  return (
    <div className="stack">
      <p className="muted small">
        สินค้าที่ลบจะอยู่ในถังขยะ {RETENTION_DAYS} วัน ก่อนถูกลบถาวรอัตโนมัติ — กู้คืนได้ตลอดเวลาก่อนหมดอายุ
      </p>
      {purgedNote && <p className="muted small">{purgedNote}</p>}
      {loadError && <p className="error-text">{loadError}</p>}
      <button className="btn btn-ghost" type="button" onClick={loadTrash} disabled={loading || bulkBusy}>{loading ? 'กำลังโหลดถังขยะ...' : 'รีเฟรชถังขยะ'}</button>
      {items.length > 0 && <div className="form-actions"><button className="btn btn-primary" type="button" onClick={restoreAll} disabled={bulkBusy}>กู้คืนสินค้าทั้งหมด</button>{isAdmin && <button className="btn btn-danger" type="button" onClick={purgeAll} disabled={bulkBusy}>ลบสินค้าในถังขยะทั้งหมด</button>}</div>}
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
