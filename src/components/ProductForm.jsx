import { useState } from 'react'
import UnitTierEditor, { emptyLevel } from './UnitTierEditor'

export default function ProductForm({ initial, savedUnits, savedCategories, onSubmit, onCancel }) {
  const [name, setName] = useState(initial?.name || '')
  const [category, setCategory] = useState(initial?.category || '')
  const [note, setNote] = useState(initial?.note || '')
  const [levels, setLevels] = useState(
    initial?.levels?.length ? initial.levels : [emptyLevel()]
  )
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    const cleanLevels = levels.map((l, i) => ({
      ...l,
      unitName: l.unitName.trim() || `หน่วยที่ ${i + 1}`,
      price: Number(l.price) || 0,
      qtyToNext: i === levels.length - 1 ? null : Number(l.qtyToNext) || 1
    }))
    await onSubmit({ name: name.trim(), category: category.trim(), note: note.trim(), levels: cleanLevels })
    setSaving(false)
  }

  return (
    <form onSubmit={submit} className="stack form-card">
      <label className="field">
        <span>ชื่อสินค้า *</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น กระดาษกาว" required />
      </label>

      <label className="field">
        <span>หมวดหมู่ (ถ้ามี)</span>
        <input
          list="saved-categories"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="เช่น เครื่องเขียน"
        />
        <datalist id="saved-categories">
          {(savedCategories || []).map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
      </label>

      <div className="field">
        <span>หน่วยและบันไดราคา</span>
        <UnitTierEditor levels={levels} onChange={setLevels} savedUnits={savedUnits} />
      </div>

      <label className="field">
        <span>หมายเหตุ (ถ้ามี)</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น สีที่มีในสต็อก" />
      </label>

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          ยกเลิก
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'กำลังบันทึก...' : 'บันทึกสินค้า'}
        </button>
      </div>
    </form>
  )
}
