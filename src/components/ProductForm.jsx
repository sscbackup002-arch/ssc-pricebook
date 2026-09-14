import { useState } from 'react'
import UnitTierEditor, { emptyLevel } from './UnitTierEditor'
import VariantEditor from './VariantEditor'
import ImageGallery from './ImageGallery'
import { uniqueByName } from '../utils/productTaxonomy'

function cleanLevelList(levels) {
  return levels.map((l, i) => ({
    ...l,
    unitName: l.unitName.trim() || `หน่วยที่ ${i + 1}`,
    price: Number(l.price) || 0,
    qtyToNext: i === levels.length - 1 ? null : Number(l.qtyToNext) || 1
  }))
}

export default function ProductForm({ initial, savedUnits, savedCategories, onSubmit, onCancel }) {
  const [code, setCode] = useState(initial?.code || '')
  const [name, setName] = useState(initial?.name || '')
  const [category, setCategory] = useState(initial?.category || '')
  const [subCategory, setSubCategory] = useState(initial?.subCategory || '')
  const [note, setNote] = useState(initial?.note || '')
  const [number, setNumber] = useState(initial?.number || '')
  const [size, setSize] = useState(initial?.size || '')
  const [levels, setLevels] = useState(initial?.levels?.length ? initial.levels : [emptyLevel()])
  const [variants, setVariants] = useState(initial?.variants || [])
  // รองรับข้อมูลเก่าที่เคยเก็บรูปเดียวไว้ในฟิลด์ image (ไม่มี images) ให้ย้ายมาเป็นรูปแรกในแกลเลอรีให้อัตโนมัติ
  const [images, setImages] = useState(
    initial?.images?.length ? initial.images : initial?.image ? [initial.image] : []
  )
  const [stock, setStock] = useState(initial?.stock ?? '')
  const [lowStockThreshold, setLowStockThreshold] = useState(initial?.lowStockThreshold ?? '')
  const [shareEnabled, setShareEnabled] = useState(initial?.shareEnabled || false)
  const [saving, setSaving] = useState(false)

  const hasVariants = variants.length > 0
  const subCategories = uniqueByName((savedCategories || []).filter((candidate) => {
    if (!candidate.parentCategory) return false
    const parent = (savedCategories || []).find((parentCandidate) => parentCandidate.id === candidate.parentCategory)
    return (parent?.name || candidate.parentCategory) === category
  }))

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)

    const cleanVariants = variants.map((v) => ({
      ...v,
      number: v.number.trim(),
      size: v.size.trim(),
      levels: v.useOwnPrice && v.levels?.length ? cleanLevelList(v.levels) : null
    }))

    await onSubmit({
      code: code.trim(),
      name: name.trim(),
      category: category.trim(),
      subCategory: subCategory.trim(),
      note: note.trim(),
      number: hasVariants ? '' : number.trim(),
      size: hasVariants ? '' : size.trim(),
      levels: cleanLevelList(levels),
      variants: cleanVariants,
      images,
      image: images[0] || null, // เก็บรูปหลักซ้ำไว้ในฟิลด์เดิมด้วย เผื่อโค้ด/ข้อมูลส่วนอื่นยังอ้างอิงอยู่
      stock: stock === '' ? null : Number(stock),
      lowStockThreshold: lowStockThreshold === '' ? null : Number(lowStockThreshold),
      shareEnabled
    })
    setSaving(false)
  }

  return (
    <form onSubmit={submit} className="stack form-card">
      <div className="field-row">
        <label className="field">
          <span>ชื่อสินค้า *</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น กระดาษกาว" required />
        </label>
        <label className="field">
          <span>รหัสสินค้า (ถ้ามี)</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น SKU-001" />
        </label>
      </div>

      <div className="field">
        <span>รูปสินค้า (ถ้ามี)</span>
        <ImageGallery images={images} onChange={setImages} />
      </div>

      <div className="field-row">
        <label className="field">
          <span>หมวดหมู่หลัก (ถ้ามี)</span>
          <input
            list="saved-main-categories"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setSubCategory('') // เปลี่ยนหมวดหมู่หลักแล้วล้างหมวดหมู่รองเดิมทิ้งเสมอ กันข้อมูลไม่สัมพันธ์กัน
            }}
            placeholder="เช่น สีน้ำภายใน"
          />
          <datalist id="saved-main-categories">
            {uniqueByName((savedCategories || [])
              .filter((c) => !c.parentCategory))
              .map((c) => (
                <option key={c.id} value={c.name} />
              ))}
          </datalist>
        </label>
        <label className="field">
          <span>หมวดหมู่รอง (ถ้ามี)</span>
          <input
            list="saved-sub-categories"
            value={subCategory}
            onChange={(e) => setSubCategory(e.target.value)}
            placeholder="เช่น สูตรอะคริลิก"
            disabled={!category}
          />
          <datalist id="saved-sub-categories">
            {subCategories.map((c) => (
                <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </label>
      </div>

      {!hasVariants && (
        <div className="field-row">
          <label className="field">
            <span>เบอร์ (ถ้ามี)</span>
            <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="เช่น เบอร์ 8" />
          </label>
          <label className="field">
            <span>ขนาด (ถ้ามี)</span>
            <input value={size} onChange={(e) => setSize(e.target.value)} placeholder="เช่น 5 มม." />
          </label>
        </div>
      )}

      <div className="field">
        <span>{hasVariants ? 'บันไดราคาหลัก (ใช้กับเบอร์ที่ไม่ได้ตั้งราคาแยก)' : 'หน่วยและบันไดราคา'}</span>
        <UnitTierEditor levels={levels} onChange={setLevels} savedUnits={savedUnits} />
      </div>

      <div className="field">
        <span>เบอร์/ไซส์สินค้า (ถ้ามีหลายแบบ)</span>
        <VariantEditor variants={variants} onChange={setVariants} savedUnits={savedUnits} />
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
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'กำลังบันทึก...' : 'บันทึกสินค้า'}
        </button>
      </div>
    </form>
  )
}
