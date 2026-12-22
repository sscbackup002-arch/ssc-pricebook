import { useEffect, useMemo, useRef, useState } from 'react'
import { addDoc, collection, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore'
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
  const [stockShelf, setStockShelf] = useState(initial?.stockShelf ?? initial?.shelfStock ?? initial?.stock ?? '')
  const [stockWarehouse, setStockWarehouse] = useState(initial?.stockWarehouse ?? initial?.warehouseStock ?? '')
  const [shelfThreshold, setShelfThreshold] = useState(initial?.shelfThreshold ?? '')
  const [warehouseThreshold, setWarehouseThreshold] = useState(initial?.warehouseThreshold ?? '')
  const [supplierId, setSupplierId] = useState(initial?.supplierId || '')
  const [suppliers, setSuppliers] = useState([])
  const [supplierSearch, setSupplierSearch] = useState('')
  const [supplierError, setSupplierError] = useState('')
  const [detailPage, setDetailPage] = useState(null)
  const [shareEnabled, setShareEnabled] = useState(initial?.shareEnabled || false)
  const [saving, setSaving] = useState(false)
  const [imageSizeError, setImageSizeError] = useState('')
  const detailHeadingRef = useRef(null)
  const priceTriggerRef = useRef(null)
  const supplierTriggerRef = useRef(null)
  const returnFocusRef = useRef(null)

  useEffect(() => {
    onFormStateChange?.({ saving, onCancel })
    return () => onFormStateChange?.(null)
  }, [onCancel, onFormStateChange, saving])

  useEffect(() => onSnapshot(
    query(collection(db, 'suppliers'), orderBy('name')),
    (snapshot) => {
      setSuppliers(snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .filter((item) => item.active !== false))
      setSupplierError('')
    },
    (error) => setSupplierError(`โหลดรายชื่อผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
  ), [])

  useEffect(() => {
    if (detailPage) detailHeadingRef.current?.focus()
    else returnFocusRef.current?.focus()
  }, [detailPage])

  const subCategories = uniqueByName((savedCategories || []).filter((candidate) => {
    if (!candidate.parentCategory) return false
    const parent = (savedCategories || []).find((parentCandidate) => parentCandidate.id === candidate.parentCategory)
    return (parent?.name || candidate.parentCategory) === category
  }))

  const selectedSupplier = suppliers.find((item) => item.id === supplierId)
  const filteredSuppliers = useMemo(() => {
    const keyword = supplierSearch.trim().toLocaleLowerCase('th')
    return suppliers.filter((supplier) =>
      !keyword || [supplier.name, supplier.code].some((value) =>
        String(value || '').toLocaleLowerCase('th').includes(keyword)
      )
    )
  }, [supplierSearch, suppliers])

  const openDetailPage = (page, triggerRef) => {
    returnFocusRef.current = triggerRef.current
    if (page === 'supplier') setSupplierSearch('')
    setDetailPage(page)
  }

  const closeDetailPage = () => setDetailPage(null)

  const chooseSupplier = (id) => {
    setSupplierId(id)
    closeDetailPage()
  }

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
    const shelf = stockShelf === '' ? 0 : Number(stockShelf)
    const warehouse = stockWarehouse === '' ? 0 : Number(stockWarehouse)
    const supplier = suppliers.find((item) => item.id === supplierId)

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
      stock: stockShelf === '' && stockWarehouse === '' ? (stock === '' ? null : Number(stock)) : shelf + warehouse,
      stockShelf: shelf,
      stockWarehouse: warehouse,
      lowStockThreshold: lowStockThreshold === '' ? null : Number(lowStockThreshold),
      shelfThreshold: shelfThreshold === '' ? null : Number(shelfThreshold),
      warehouseThreshold: warehouseThreshold === '' ? null : Number(warehouseThreshold),
      supplierId: supplier?.id || '',
      supplierName: supplier?.name || '',
      supplierCode: supplier?.code || '',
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
    <>
    <form id="product-edit-form" onSubmit={submit} className="form-card">
      <div
        className="stack product-form-content"
        aria-hidden={Boolean(detailPage)}
        ref={(element) => { if (element) element.inert = Boolean(detailPage) }}
      >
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
        <span>ระดับราคา</span>
        <button
          ref={priceTriggerRef}
          type="button"
          className="product-form-slide-trigger"
          aria-controls="product-form-detail-page"
          aria-expanded={detailPage === 'price'}
          onClick={() => openDetailPage('price', priceTriggerRef)}
        >
          <span className="product-form-slide-trigger-copy">
            <strong>กำหนดระดับราคา</strong>
            <small>{levels.length} ระดับราคา</small>
          </span>
          <span className="product-form-slide-trigger-arrow" aria-hidden="true">›</span>
        </button>
      </div>

      <label className="field">
        <span>หมายเหตุ (ถ้ามี)</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น สีที่มีในสต็อก" />
      </label>

      <div className="field">
        <span>ผู้จัดจำหน่าย (ถ้ามี)</span>
        <button
          ref={supplierTriggerRef}
          type="button"
          className="product-form-slide-trigger"
          aria-controls="product-form-detail-page"
          aria-expanded={detailPage === 'supplier'}
          onClick={() => openDetailPage('supplier', supplierTriggerRef)}
        >
          <span className="product-form-slide-trigger-copy">
            <strong>
              {selectedSupplier?.name ||
                (supplierId ? initial?.supplierName || initial?.supplierCode || 'ผู้จัดจำหน่ายที่เลือกไว้' : 'ไม่ระบุผู้จัดจำหน่าย')}
            </strong>
            <small>{selectedSupplier?.code || (supplierId ? initial?.supplierCode : '') || 'แตะเพื่อเลือกหรือค้นหา'}</small>
          </span>
          <span className="product-form-slide-trigger-arrow" aria-hidden="true">›</span>
        </button>
      </div>

      <div className="field-row">
        <label className="field">
          <span>สต็อกหน้าชั้นเรียง (หน่วยฐาน)</span>
          <input
            type="number"
            inputMode="numeric"
            value={stockShelf}
            onChange={(e) => setStockShelf(e.target.value)}
            placeholder="เช่น 20"
          />
        </label>
        <label className="field">
          <span>สต็อกโกดัง (หน่วยฐาน)</span>
          <input
            type="number"
            inputMode="numeric"
            value={stockWarehouse}
            onChange={(e) => setStockWarehouse(e.target.value)}
            placeholder="เช่น 100"
          />
        </label>
      </div>

      <div className="field-row">
        <label className="field">
          <span>เกณฑ์แจ้งเตือนรวม</span>
          <input
            type="number"
            inputMode="numeric"
            value={lowStockThreshold}
            onChange={(e) => setLowStockThreshold(e.target.value)}
            placeholder="เช่น 10"
          />
        </label>
        <label className="field">
          <span>เกณฑ์หน้าชั้น (ถ้ามี)</span>
          <input type="number" inputMode="numeric" value={shelfThreshold} onChange={(e) => setShelfThreshold(e.target.value)} placeholder="เช่น 5" />
        </label>
        <label className="field">
          <span>เกณฑ์โกดัง (ถ้ามี)</span>
          <input type="number" inputMode="numeric" value={warehouseThreshold} onChange={(e) => setWarehouseThreshold(e.target.value)} placeholder="เช่น 20" />
        </label>
      </div>

      <label className="checkbox-field">
        <input type="checkbox" checked={shareEnabled} onChange={(e) => setShareEnabled(e.target.checked)} />
        <span>แสดงในลิงก์แชร์ราคาให้ลูกค้าดู (ไม่ต้องใส่ PIN)</span>
      </label>
      </div>
    </form>

    <section
      id="product-form-detail-page"
      className={`product-form-slide${detailPage ? ' is-open' : ''}`}
      aria-hidden={!detailPage}
      ref={(element) => { if (element) element.inert = !detailPage }}
    >
      <div className="product-form-slide-page">
        <header className="product-form-slide-header">
          <button type="button" className="btn btn-ghost" onClick={closeDetailPage}>‹ กลับ</button>
          <h2 ref={detailHeadingRef} tabIndex={-1}>
            {detailPage === 'price' ? 'ระดับราคา' : 'ผู้จัดจำหน่าย'}
          </h2>
        </header>
        <div className="product-form-slide-content">
          {detailPage === 'price' && (
            <UnitTierEditor levels={levels} onChange={setLevels} savedUnits={savedUnits} />
          )}
          {detailPage === 'supplier' && (
            <div className="product-supplier-picker">
              <label className="field">
                <span>ค้นหาชื่อหรือรหัสผู้จัดจำหน่าย</span>
                <input
                  type="search"
                  value={supplierSearch}
                  onChange={(event) => setSupplierSearch(event.target.value)}
                  placeholder="พิมพ์ชื่อหรือรหัสบริษัท"
                  autoComplete="off"
                />
              </label>
              {supplierError && <p className="error-text" role="alert">{supplierError}</p>}
              <div className="product-supplier-options" aria-label="รายการผู้จัดจำหน่าย">
                <button
                  type="button"
                  className={`product-supplier-option${!supplierId ? ' selected' : ''}`}
                  aria-pressed={!supplierId}
                  onClick={() => chooseSupplier('')}
                >
                  <strong>ไม่ระบุผู้จัดจำหน่าย</strong>
                  <small>ล้างรายการที่เลือกไว้</small>
                </button>
                {filteredSuppliers.map((supplier) => (
                  <button
                    key={supplier.id}
                    type="button"
                    className={`product-supplier-option${supplierId === supplier.id ? ' selected' : ''}`}
                    aria-pressed={supplierId === supplier.id}
                    onClick={() => chooseSupplier(supplier.id)}
                  >
                    <strong>{supplier.name}</strong>
                    <small>{supplier.code ? `รหัสบริษัท ${supplier.code}` : 'ไม่มีรหัสบริษัท'}</small>
                  </button>
                ))}
                {!supplierError && !filteredSuppliers.length && (
                  <p className="muted small">
                    {suppliers.length ? 'ไม่พบผู้จัดจำหน่ายที่ตรงกับคำค้นหา' : 'ยังไม่มีผู้จัดจำหน่ายในทะเบียน'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
    </>
  )
}
