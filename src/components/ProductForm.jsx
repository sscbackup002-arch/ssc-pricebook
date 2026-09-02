import { useRef, useState } from 'react'
import UnitTierEditor, { emptyLevel } from './UnitTierEditor'
import { compressImageFile } from '../utils/image'

export default function ProductForm({ initial, savedUnits, savedCategories, onSubmit, onCancel }) {
  const [name, setName] = useState(initial?.name || '')
  const [category, setCategory] = useState(initial?.category || '')
  const [note, setNote] = useState(initial?.note || '')
  const [levels, setLevels] = useState(
    initial?.levels?.length ? initial.levels : [emptyLevel()]
  )
  const [image, setImage] = useState(initial?.image || null)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  const [stock, setStock] = useState(initial?.stock ?? '')
  const [lowStockThreshold, setLowStockThreshold] = useState(initial?.lowStockThreshold ?? '')
  const [shareEnabled, setShareEnabled] = useState(initial?.shareEnabled || false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  const handleImagePick = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImageError('')
    setImageBusy(true)
    try {
      const dataUrl = await compressImageFile(file)
      setImage(dataUrl)
    } catch (err) {
      setImageError(err.message || 'อัปโหลดรูปไม่สำเร็จ')
    }
    setImageBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  const removeImage = () => {
    setImage(null)
    setImageError('')
  }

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
    await onSubmit({
      name: name.trim(),
      category: category.trim(),
      note: note.trim(),
      levels: cleanLevels,
      image: image || null,
      stock: stock === '' ? null : Number(stock),
      lowStockThreshold: lowStockThreshold === '' ? null : Number(lowStockThreshold),
      shareEnabled
    })
    setSaving(false)
  }

  return (
    <form onSubmit={submit} className="stack form-card">
      <label className="field">
        <span>ชื่อสินค้า *</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น กระดาษกาว" required />
      </label>

      <div className="field">
        <span>รูปสินค้า (ถ้ามี)</span>
        {image ? (
          <div className="image-preview-wrap">
            <img src={image} alt="ตัวอย่างรูปสินค้า" className="image-preview" />
            <button type="button" className="btn btn-ghost" onClick={removeImage} disabled={imageBusy}>
              ลบรูป
            </button>
          </div>
        ) : (
          <label className="btn btn-ghost image-upload-label">
            {imageBusy ? 'กำลังประมวลผลรูป...' : '📷 เลือกรูปสินค้า'}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              style={{ display: 'none' }}
              disabled={imageBusy}
            />
          </label>
        )}
        {imageError && <p className="error-text">{imageError}</p>}
        <p className="hint small">รูปจะถูกย่อและบีบอัดอัตโนมัติให้มีขนาดเล็กพอสำหรับจัดเก็บ</p>
      </div>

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

      <div className="field-row">
        <label className="field">
          <span>สต็อกคงเหลือ (หน่วยฐาน, ถ้ามี)</span>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            placeholder="เช่น 120"
          />
        </label>
        <label className="field">
          <span>แจ้งเตือนเมื่อเหลือน้อยกว่า</span>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            value={lowStockThreshold}
            onChange={(e) => setLowStockThreshold(e.target.value)}
            placeholder="เช่น 10"
          />
        </label>
      </div>

      <label className="checkbox-field">
        <input type="checkbox" checked={shareEnabled} onChange={(e) => setShareEnabled(e.target.checked)} />
        <span>แสดงในลิงก์แชร์ราคาให้ลูกค้าดู (ไม่ต้องใส่ PIN)</span>
      </label>

      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          ยกเลิก
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving || imageBusy}>
          {saving ? 'กำลังบันทึก...' : 'บันทึกสินค้า'}
        </button>
      </div>
    </form>
  )
}
