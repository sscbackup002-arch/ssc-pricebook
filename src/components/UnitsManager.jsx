import { useState } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'

export default function UnitsManager({ units }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

  const add = async (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    if (units.some((u) => u.name === trimmed)) {
      setName('')
      return
    }
    setSaving(true)
    await addDoc(collection(db, 'units'), { name: trimmed, createdAt: serverTimestamp() })
    setName('')
    setSaving(false)
  }

  const remove = async (unit) => {
    if (confirm(`ลบหน่วย "${unit.name}" ออกจากรายการที่ตั้งไว้ล่วงหน้า?`)) {
      await deleteDoc(doc(db, 'units', unit.id))
    }
  }

  return (
    <div className="stack">
      <p className="muted small">
        เพิ่มหน่วยที่ใช้บ่อย เช่น ชิ้น, โหล, ลัง, แพ็ค, แถว, ม้วน เพื่อให้เลือกใช้ได้เร็วตอนเพิ่มสินค้า
      </p>

      {canEdit && (
        <form onSubmit={add} className="inline-form">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="เช่น โหล"
            className="tier-unit-input"
          />
          <button className="btn btn-primary" type="submit" disabled={saving}>
            + เพิ่ม
          </button>
        </form>
      )}

      <div className="chip-list">
        {units.length === 0 && <p className="muted small">ยังไม่มีหน่วยที่บันทึกไว้</p>}
        {units.map((u) => (
          <span className="chip" key={u.id}>
            {u.name}
            {canEdit && (
              <button className="chip-remove" onClick={() => remove(u)} title="ลบ">
                ✕
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
