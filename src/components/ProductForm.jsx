import { useEffect, useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import UnitTierEditor, { emptyLevel } from './UnitTierEditor'
import ImageGallery from './ImageGallery'
import { imageDocumentSize } from '../utils/image'
import { uniqueByName } from '../utils/productTaxonomy'
import PortalPicker from './PortalPicker'

function cleanLevelList(levels) {
  return levels.map((l, i) => ({
    ...l,
    unitName: l.unitName.trim() || `หน่วยที่ ${i + 1}`,
    price: Number(l.price) || 0,
    qtyToNext: i === levels.length - 1 ? null : Number(l.qtyToNext) || 1
  }))
}

export default function ProductForm({ initial, savedUnits, savedCategories, onSubmit, onCancel, onFormStateChange }) {
  const [code, setCode] = useState(initial?.code || '')
  const [name, setName] = useState(initial?.name || '')
  const [category, setCategory] = useState(initial?.category || '')
  const [subCategory, setSubCategory] = useState(initial?.subCategory || '')
  const [note, setNote] = useState(initial?.note || '')
  const [number, setNumber] = useState(initial?.number || '')
  const [size, setSize] = useState(initial?.size || '')
  const [levels, setLevels] = useState(initial?.levels?.length ? initial.levels : [emptyLevel()])
  // รองรับข้อมูลเก่าที่เคยเก็บรูปเดียวไว้ในฟิลด์ image (ไม่มี images) ให้ย้ายมาเป็นรูปแรกในแกลเลอรีให้อัตโนมัติ
  const [images, setImages] = useState(
    initial?.images?.length ? initial.images : initial?.image ? [initial.image] : []
  )
  const [stock, setStock] = useState(initial?.stock ?? '')
  const [lowStockThreshold, setLowStockThreshold] = useState(initial?.lowStockThreshold ?? '')
  const [shareEnabled, setShareEnabled] = useState(initial?.shareEnabled || false)
  const [saving, setSaving] = useState(false)
  const [imageSizeError, setImageSizeError] = useState('')

  useEffect(() => {
    onFormStateChange?.({ saving, onCancel })
    return () => onFormStateChange?.(null)
  }, [onCancel, onFormStateChange, saving])

  const subCategories = uniqueByName((savedCategories || []).filter((candidate) => {
    if (!candidate.parentCategory) return false
    const parent = (savedCategories || []).find((parentCandidate) => parentCandidate.id === candidate.parentCategory)
    return (parent?.name || candidate.parentCategory) === category
  }))

  const handleQuickAddUnit = async (nextName) => {
    const trimmed = (nextName || '').trim()
    if (!trimmed) return
    const exists = (savedUnits || []).some((unit) => {
      const current = typeof unit === 'string' ? unit : unit?.name || ''
      return current.trim().toLowerCase() === trimmed.toLowerCase()
    })
    if (exists) return

    await addDoc(collection(db, 'units'), {
      name: trimmed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)

    const data = {
      code: code.trim(),
      name: name.trim(),
      category: category.trim(),
      subCategory: subCategory.trim(),
      note: note.trim(),
      number: number.trim(),
      size: size.trim(),
      levels: cleanLevelList(levels),
      variants: [],
      images,
      image: images[0] || null, // เก็บรูปหลักซ้ำไว้ในฟิลด์เดิมด้วย เผื่อโค้ด/ข้อมูลส่วนอื่นยังอ้างอิงอยู่
      stock: stock === '' ? null : Number(stock),
      lowStockThreshold: lowStockThreshold === '' ? null : Number(lowStockThreshold),
      shareEnabled
    }
    if (imageDocumentSize({ ...initial, ...data }) > 900 * 1024) {
      setImageSizeError('ขนาดข้อมูลสินค้ารวมรูปเกิน 900 KB กรุณาลดจำนวนหรือปรับรูปใหม่')
      setSaving(false)
      return
    }
    setImageSizeError('')
    await onSubmit(data)
    setSaving(false)
  }

  return (
    <form id="product-edit-form" onSubmit={submit} className="stack form-card">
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
        {imageSizeError && <p className="error-text" role="alert">{imageSizeError}</p>}
      </div>

      <div className="field-row">
        <label className="field">
          <span>หมวดหมู่หลัก (ถ้ามี)</span>
          <PortalPicker
            label="เลือกหมวดหมู่หลัก"
            placeholder="เลือกหมวดหมู่หลัก"
            options={uniqueByName((savedCategories || []).filter((item) => !item.parentCategory)).map((item) => item.name)}
            value={category}
            onChange={(nextCategory) => {
              setCategory(nextCategory)
              setSubCategory('') // เปลี่ยนหมวดหมู่หลักแล้วล้างหมวดหมู่รองเดิมทิ้งเสมอ กันข้อมูลไม่สัมพันธ์กัน
            }}
          />
        </label>
        <label className="field">
          <span>หมวดหมู่รอง (ถ้ามี)</span>
          <PortalPicker
            label="เลือกหมวดหมู่รอง"
            placeholder={category ? 'เลือกหมวดหมู่รอง' : 'เลือกหมวดหมู่หลักก่อน'}
            options={subCategories.map((item) => item.name)}
            value={subCategory}
            onChange={setSubCategory}
            disabled={!category}
          />
        </label>
      </div>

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

    </form>
  )
}
