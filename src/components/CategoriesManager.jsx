import { useState } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'

export default function CategoriesManager({ categories }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

  const add = async (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    if (categories.some((c) => c.name === trimmed)) {
      setName('')
      return
    }
    setSaving(true)
    await addDoc(collection(db, 'categories'), { name: trimmed, createdAt: serverTimestamp() })
    setName('')
    setSaving(false)
  }

  const remove = async (cat) => {
    if (confirm(`ลบหมวดหมู่ "${cat.name}" ออกจากรายการที่ตั้งไว้ล่วงหน้า?`)) {
      await deleteDoc(doc(db, 'categories', cat.id))
    }
  }

  return (
    <div className="stack">
      <p className="muted small">
        เพิ่มหมวดหมู่ที่ใช้บ่อย เพื่อเลือกใช้ซ้ำได้เร็วตอนเพิ่มสินค้า และกรองสินค้าตามหมวดได้
      </p>

      {canEdit && (
        <form onSubmit={add} className="inline-form">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="เช่น เครื่องเขียน"
            className="tier-unit-input"
          />
          <button className="btn btn-primary" type="submit" disabled={saving}>
            + เพิ่ม
          </button>
        </form>
      )}

      <div className="chip-list">
        {categories.length === 0 && <p className="muted small">ยังไม่มีหมวดหมู่ที่บันทึกไว้</p>}
        {categories.map((c) => (
          <span className="chip" key={c.id}>
            {c.name}
            {canEdit && (
              <button className="chip-remove" onClick={() => remove(c)} title="ลบ">
                ✕
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
