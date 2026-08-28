import { useEffect, useMemo, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore'
import { db } from '../firebase'
import ProductCard from './ProductCard'
import ProductForm from './ProductForm'
import { useAuth } from '../context/AuthContext'

export default function ProductList({ savedUnits, savedCategories, addSignal }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null) // null=ไม่แสดงฟอร์ม, {}=เพิ่มใหม่, product=แก้ไข

  // เปิดฟอร์มเพิ่มสินค้าเมื่อกดปุ่ม "+" จากแถบเมนู (sidebar) — เฉพาะคนที่มีสิทธิ์แก้ไข
  useEffect(() => {
    if (addSignal && canEdit) setEditing({})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addSignal])

  useEffect(() => {
    const q = query(collection(db, 'products'), orderBy('name'))
    const unsub = onSnapshot(q, (snap) => {
      setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return unsub
  }, [])

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    if (!s) return products
    return products.filter(
      (p) => p.name?.toLowerCase().includes(s) || p.category?.toLowerCase().includes(s)
    )
  }, [products, search])

  const handleSubmit = async (data) => {
    if (editing?.id) {
      const priceChanged = JSON.stringify(editing.levels) !== JSON.stringify(data.levels)
      if (priceChanged && editing.levels?.length) {
        await addDoc(collection(db, 'products', editing.id, 'history'), {
          levels: editing.levels,
          changedAt: serverTimestamp(),
          changedByName: profile?.name || '',
          changedByRole: profile?.role || ''
        })
      }
      await updateDoc(doc(db, 'products', editing.id), { ...data, updatedAt: serverTimestamp() })
    } else {
      await addDoc(collection(db, 'products'), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    }
    setEditing(null)
  }

  const handleDelete = async (product) => {
    if (confirm(`ลบสินค้า "${product.name}" ใช่หรือไม่?`)) {
      await deleteDoc(doc(db, 'products', product.id))
    }
  }

  if (editing !== null && canEdit) {
    return (
      <div className="page">
        <div className="page-head">
          <h2>{editing.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้าใหม่'}</h2>
        </div>
        <ProductForm
          initial={editing.id ? editing : null}
          savedUnits={savedUnits}
          savedCategories={savedCategories}
          onSubmit={handleSubmit}
          onCancel={() => setEditing(null)}
        />
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>สินค้าทั้งหมด</h2>
        {canEdit && (
          <button className="btn btn-primary" onClick={() => setEditing({})}>
            + เพิ่มสินค้า
          </button>
        )}
      </div>

      <input
        className="search-input"
        placeholder="ค้นหาสินค้า หรือ หมวดหมู่..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {loading && <p className="muted">กำลังโหลด...</p>}
      {!loading && filtered.length === 0 && (
        <div className="empty-state">
          <p>ยังไม่มีสินค้า{search ? 'ที่ตรงกับการค้นหา' : 'ในระบบ'}</p>
          {!search && canEdit && <p className="muted small">กดปุ่ม "+ เพิ่มสินค้า" เพื่อเริ่มต้น</p>}
        </div>
      )}

      <div className="product-list">
        {filtered.map((p) => (
          <ProductCard key={p.id} product={p} onEdit={setEditing} onDelete={handleDelete} />
        ))}
      </div>
    </div>
  )
}
