import { useState } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'

export default function CategoriesManager({ categories }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [name, setName] = useState('')
  const [parent, setParent] = useState('') // '' = เพิ่มเป็นหมวดหมู่หลัก
  const [saving, setSaving] = useState(false)

  const mainCategories = categories.filter((c) => !c.parentCategory)
  const subCategoriesOf = (mainName) => categories.filter((c) => c.parentCategory === mainName)

  const add = async (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const dup = categories.some((c) => c.name === trimmed && (c.parentCategory || '') === parent)
    if (dup) {
      setName('')
      return
    }
    setSaving(true)
    await addDoc(collection(db, 'categories'), {
      name: trimmed,
      parentCategory: parent || null,
      createdAt: serverTimestamp()
    })
    setName('')
    setSaving(false)
  }

  const remove = async (cat) => {
    const hasChildren = subCategoriesOf(cat.name).length > 0
    const msg = hasChildren
      ? `"${cat.name}" มีหมวดหมู่รองอยู่ด้วย ลบหมวดหมู่หลักนี้ทิ้งไหม? (หมวดหมู่รองจะยังอยู่ แต่ไม่มีหมวดหมู่หลักแล้ว)`
      : `ลบหมวดหมู่ "${cat.name}" ออกจากรายการที่ตั้งไว้ล่วงหน้า?`
    if (confirm(msg)) {
      await deleteDoc(doc(db, 'categories', cat.id))
    }
  }

  return (
    <div className="stack">
      <p className="muted small">
        ตั้งหมวดหมู่หลักและหมวดหมู่รอง เพื่อเลือกใช้ซ้ำได้เร็วตอนเพิ่มสินค้า และกรองสินค้าแบบสองชั้นได้
      </p>

      {canEdit && (
        <form onSubmit={add} className="stack">
          <div className="field-row">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ชื่อหมวดหมู่ เช่น สีน้ำภายใน"
              className="tier-unit-input"
            />
            <select value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">— เป็นหมวดหมู่หลัก —</option>
              {mainCategories.map((c) => (
                <option key={c.id} value={c.name}>
                  เป็นหมวดหมู่รองของ "{c.name}"
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" type="submit" disabled={saving} style={{ alignSelf: 'flex-start' }}>
            + เพิ่ม
          </button>
        </form>
      )}

      <div className="stack" style={{ gap: 10 }}>
        {mainCategories.length === 0 && <p className="muted small">ยังไม่มีหมวดหมู่ที่บันทึกไว้</p>}
        {mainCategories.map((main) => (
          <div key={main.id} className="category-group">
            <div className="chip-list">
              <span className="chip chip-main">
                {main.name}
                {canEdit && (
                  <button className="chip-remove" onClick={() => remove(main)} title="ลบ">
                    ✕
                  </button>
                )}
              </span>
            </div>
            {subCategoriesOf(main.name).length > 0 && (
              <div className="chip-list category-sub-row">
                {subCategoriesOf(main.name).map((sub) => (
                  <span className="chip" key={sub.id}>
                    {sub.name}
                    {canEdit && (
                      <button className="chip-remove" onClick={() => remove(sub)} title="ลบ">
                        ✕
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
