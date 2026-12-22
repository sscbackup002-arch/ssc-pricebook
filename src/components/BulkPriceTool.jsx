import { useEffect, useId, useMemo, useState } from 'react'
import { addDoc, collection, doc, getDocs, orderBy, query, serverTimestamp, where, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'
import { uniqueByName } from '../utils/productTaxonomy'

const MAX_MANUAL_SELECTION = 1000
// ตัวเลือกระดับราคา (Step หน่วย) ให้ตรงกับลำดับ levels ใน "หน่วยและบันไดราคา" ของหน้าแก้ไขสินค้า — 0 = ราคาหน่วยหลัก (Step แรก)
const PRICE_LEVEL_OPTIONS = Array.from({ length: 11 }, (_, i) => i)
const normalizeUnitName = (value) => String(value ?? '').trim().toLowerCase()

// Firestore batch เขียนได้สูงสุด 500 ต่อครั้ง — แบ่งเป็นชุดละ 450 กันเกินขีดจำกัด
async function commitInChunks(updates) {
  for (let i = 0; i < updates.length; i += 450) {
    const batch = writeBatch(db)
    updates.slice(i, i + 450).forEach(({ ref, data }) => batch.update(ref, data))
    await batch.commit()
  }
}

export default function BulkPriceTool({ categories, units = [], products = [], onProductsChange, toolMode = 'price', onPrimaryAction }) {
  const { profile } = useAuth()
  const formId = useId()
  const [supplierName, setSupplierName] = useState('')
  const [supplierCode, setSupplierCode] = useState('')
  const [suppliers, setSuppliers] = useState([])
  const [supplierBusy, setSupplierBusy] = useState(false)
  const [scope, setScope] = useState('category') // category | manual
  const [mainCategory, setMainCategory] = useState('')
  const [subCategory, setSubCategory] = useState('')
  const [selectedUnit, setSelectedUnit] = useState('')
  const [mode, setMode] = useState('percent') // percent | fixed
  const [direction, setDirection] = useState('increase') // increase | decrease
  const [levelIndex, setLevelIndex] = useState('all') // 'all' | '0'..'10' — ระดับราคา/Step ที่จะปรับ
  const [amount, setAmount] = useState('')
  const [bundleQty, setBundleQty] = useState('1')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  // สำหรับโหมด "เลือกสินค้าเอง"
  const [candidates, setCandidates] = useState([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [search, setSearch] = useState('')
  const [nameSearch, setNameSearch] = useState('')
  const [searchingByName, setSearchingByName] = useState(false)

  const mainCategories = useMemo(() => uniqueByName((categories || []).filter((c) => !c.parentCategory)), [categories])
  const unitOptions = useMemo(() => uniqueByName((units || []).map((unit) => (typeof unit === 'string' ? unit : unit?.name || '')).filter(Boolean)), [units])

  useEffect(() => {
    getDocs(query(collection(db, 'suppliers'), orderBy('name'))).then((snapshot) => {
      setSuppliers(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.active !== false))
    }).catch((error) => {
      setStatus(`โหลดรายชื่อผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
    })
  }, [])

  useEffect(() => {
    setStatus('')
  }, [toolMode])

  useEffect(() => {
    if (!onPrimaryAction) return
    const supplier = toolMode === 'supplier'
    onPrimaryAction(toolMode, {
      formId,
      label: supplier
        ? supplierBusy ? 'กำลังบันทึก...' : 'บันทึกผู้จัดจำหน่ายให้สินค้าที่เลือก'
        : busy ? 'กำลังดำเนินการ...' : 'ปรับราคา',
      disabled: supplier
        ? supplierBusy || (scope === 'manual' && selectedIds.size === 0)
        : busy || (scope === 'manual' && selectedIds.size === 0)
    })
  }, [toolMode, supplierBusy, busy, scope, selectedIds.size, onPrimaryAction, formId])

  const subCategories = useMemo(
    () =>
      uniqueByName((categories || []).filter((c) => {
        if (!c.parentCategory) return false
        const parent = (categories || []).find((candidate) => candidate.id === c.parentCategory)
        return (parent?.name || c.parentCategory) === mainCategory
      })),
    [categories, mainCategory]
  )

  const changeMainCategory = (value) => {
    setMainCategory(value)
    setSubCategory('')
    setCandidates([])
    setSelectedIds(new Set())
  }

  const changeSubCategory = (value) => {
    setSubCategory(value)
    setCandidates([])
    setSelectedIds(new Set())
  }

  const loadCandidates = async () => {
    if (!mainCategory) return
    setLoadingCandidates(true)
    setStatus('')
    try {
      const sourceProducts = products.length ? products : (await getDocs(query(collection(db, 'products')))).docs.map((d) => ({ id: d.id, ...d.data() }))
      const normalize = (value) => String(value ?? '').trim().toLowerCase()
      const list = sourceProducts
        .filter((p) => !p.deletedAt)
        .filter((p) => {
          const mainMatch = !mainCategory || normalize(p.category) === normalize(mainCategory)
          const subMatch = !subCategory || normalize(p.subCategory) === normalize(subCategory)
          return mainMatch && subMatch
        })
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th'))
      setCandidates(list)
      setSelectedIds(new Set())
    } catch (err) {
      setStatus('โหลดรายการสินค้าไม่สำเร็จ: ' + err.message)
    }
    setLoadingCandidates(false)
  }

  // ค้นหาสินค้าจากชื่อได้ทุกหมวดหมู่ โดยไม่ต้องเลือกหมวดหมู่ก่อน — ใช้ range query (prefix match) กันดึงทั้งคอลเลกชัน
  const searchByName = async () => {
    const term = nameSearch.trim()
    if (!term) return
    setSearchingByName(true)
    setStatus('')
    try {
      const snap = await getDocs(
        query(collection(db, 'products'), orderBy('name'), where('name', '>=', term), where('name', '<=', term + '\uf8ff'))
      )
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => !p.deletedAt)
      setCandidates(list)
      setSelectedIds(new Set())
      setSearch('')
      if (list.length === 0) setStatus(`ไม่พบสินค้าที่ชื่อขึ้นต้นด้วย "${term}"`)
    } catch (err) {
      setStatus('ค้นหาสินค้าไม่สำเร็จ: ' + err.message)
    }
    setSearchingByName(false)
  }

  const matchesScope = (product) => {
    const normalize = (value) => String(value ?? '').trim().toLowerCase()
    const mainMatch = !mainCategory || normalize(product.category) === normalize(mainCategory)
    const subMatch = !subCategory || normalize(product.subCategory) === normalize(subCategory)
    return mainMatch && subMatch
  }

  const filteredCandidates = useMemo(() => {
    const term = search.trim().toLowerCase()
    let list = candidates
    if (mainCategory) {
      list = list.filter((p) => matchesScope(p))
    }
    if (!term) return list
    return list.filter((p) => (p.name || '').toLowerCase().includes(term) || (p.code || '').toLowerCase().includes(term))
  }, [candidates, mainCategory, search])

  const handleSelectVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      const targetIds = filteredCandidates.map((product) => product.id)
      const availableSlots = MAX_MANUAL_SELECTION - next.size
      if (availableSlots <= 0) return prev
      targetIds.filter((id) => !next.has(id)).slice(0, availableSlots).forEach((id) => next.add(id))
      return next
    })
  }

  const handleClearVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      filteredCandidates.forEach((product) => next.delete(product.id))
      return next
    })
  }

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        if (next.size >= MAX_MANUAL_SELECTION) return prev
        next.add(id)
      }
      return next
    })
  }

  const getPreviewTarget = (productData) => {
    const step = levelIndex === 'all' ? null : Number(levelIndex)
    const levels = productData?.levels || []
    if (!levels.length) return null
    if (step === null) {
      const bundledLevel = [...levels].reverse().find((level) => Number(level.qtyToNext) > 1)
      return bundledLevel || levels[levels.length - 1]
    }
    const arrIndex = step === null ? null : levels.length - 1 - step
    if (arrIndex !== null && arrIndex < 0) return null
    const level = levels[arrIndex] || levels[levels.length - 1]
    return level
  }

  // คืนค่า null เมื่อไม่มีอะไรต้องปรับ (เช่น เลือกระดับราคาที่สินค้านั้นไม่มี ในโหมดเพิ่ม/ลด) เพื่อข้ามสินค้านั้นไปโดยไม่เขียนซ้ำเปล่า ๆ
  const buildAdjustedLevels = (levels, sign, val, qtyValue = Number(bundleQty)) => {
    const step = levelIndex === 'all' ? null : Number(levelIndex)
    const arrIndexFor = (length) => (step === null ? null : length - 1 - step)
    const asUnitPrice = (level, value) => {
      const qty = Number(level?.qtyToNext)
      if (level && Number.isFinite(qty) && qty > 1 && level.qtyToNext !== null && level.qtyToNext !== undefined) {
        return Number(value) || 0
      }
      return Number(value) || 0
    }

    const normalizeUnitPrice = (value) => Math.round((Number(value) || 0) * 100) / 100

    if (direction === 'newPrice') {
      const newUnitPrice = normalizeUnitPrice(val)
      const quantityPerLevel = Number.isFinite(qtyValue) && qtyValue > 0 ? qtyValue : 1
      let nextLevels = Array.isArray(levels) && levels.length ? [...levels] : []
      if (nextLevels.length === 0) {
        nextLevels = [{ id: `lvl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, unitName: 'หน่วยเดียว', price: newUnitPrice, qtyToNext: null }]
      }
      if (step === null) return nextLevels.map((l) => ({ ...l, price: normalizeUnitPrice(newUnitPrice), qtyToNext: l.qtyToNext ?? quantityPerLevel }))

      let arrIndex = arrIndexFor(nextLevels.length)
      if (arrIndex < 0) {
        const needed = -arrIndex
        const gapTiers = Array.from({ length: needed }, (_, idx) => ({
          id: `lvl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
          unitName: '',
          price: idx === 0 ? newUnitPrice : 0,
          qtyToNext: idx === 0 ? quantityPerLevel : 1
        }))
        nextLevels = [...gapTiers, ...nextLevels]
        arrIndex = 0
      }
      return nextLevels.map((l, i) => (i === arrIndex ? { ...l, price: normalizeUnitPrice(newUnitPrice), qtyToNext: l.qtyToNext ?? quantityPerLevel } : l))
    }

    if (!Array.isArray(levels) || !levels.length) return null
    const arrIndex = arrIndexFor(levels.length)
    if (arrIndex !== null && arrIndex < 0) return null

    return levels.map((l, i) => {
      if (arrIndex !== null && i !== arrIndex) return l
      const baseUnitPrice = asUnitPrice(l, Number(l.price) || 0)
      const delta = mode === 'percent' ? baseUnitPrice * (val / 100) : val
      const adjustedUnitPrice = Math.max(0, baseUnitPrice + sign * delta)
      return { ...l, price: normalizeUnitPrice(adjustedUnitPrice) }
    })
  }

  const buildUpdatedProductData = (product, sign, val, qtyValue = Number(bundleQty)) => {
    const buildSelectedUnitLevels = (levels) => {
      const currentLevels = Array.isArray(levels) ? levels : []
      const existingIndex = currentLevels.findIndex(
        (level) => normalizeUnitName(level.unitName) === normalizeUnitName(selectedUnit)
      )

      if (existingIndex < 0) {
        if (direction !== 'newPrice') return null
        const newLevel = {
          id: `lvl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          unitName: selectedUnit.trim(),
          price: Math.round(val * 100) / 100,
          qtyToNext: currentLevels.length ? qtyValue : null
        }
        return currentLevels.length ? [newLevel, ...currentLevels] : [newLevel]
      }

      return currentLevels.map((level, index) => {
        if (index !== existingIndex) return level
        const currentPrice = Number(level.price) || 0
        const nextPrice = direction === 'newPrice'
          ? val
          : Math.max(0, currentPrice + (mode === 'percent' ? currentPrice * (val / 100) : val) * sign)
        return {
          ...level,
          price: Math.round(nextPrice * 100) / 100,
          qtyToNext: index === currentLevels.length - 1 ? null : qtyValue
        }
      })
    }

    const nextData = {}
    const nextLevels = selectedUnit
      ? buildSelectedUnitLevels(product?.levels)
      : buildAdjustedLevels(product?.levels, sign, val, qtyValue)
    if (nextLevels) nextData.levels = nextLevels

    const updatedVariants = Array.isArray(product?.variants)
      ? product.variants.map((variant) => {
          if (!variant?.useOwnPrice || !Array.isArray(variant.levels)) return variant
          const nextVariantLevels = selectedUnit
            ? buildSelectedUnitLevels(variant.levels)
            : buildAdjustedLevels(variant.levels, sign, val, qtyValue)
          return nextVariantLevels ? { ...variant, levels: nextVariantLevels } : variant
        })
      : []

    if (updatedVariants.length > 0 && updatedVariants.some((variant, index) => JSON.stringify(variant) !== JSON.stringify(product.variants[index]))) {
      nextData.variants = updatedVariants
    }

    return Object.keys(nextData).length ? nextData : null
  }

  const previewBundle = useMemo(() => {
    if (!amount || Number(amount) <= 0) return null
    const qtyPerUnit = Number(bundleQty)
    if (!Number.isFinite(qtyPerUnit) || qtyPerUnit <= 0) return null

    const targetProduct = scope === 'manual'
      ? candidates.find((p) => selectedIds.has(p.id)) || null
      : (mainCategory ? candidates.find((p) => !p.deletedAt) || null : null)

    const targetLevel = targetProduct && selectedUnit
      ? (targetProduct.levels || []).find((level) => normalizeUnitName(level.unitName) === normalizeUnitName(selectedUnit))
      : targetProduct ? getPreviewTarget(targetProduct) : null
    const ratio = Number(targetLevel?.qtyToNext)
    const targetLevelIsBase = targetLevel && (targetProduct?.levels || []).at(-1) === targetLevel
    const quantity = selectedUnit
      ? targetLevelIsBase || (targetProduct && !targetLevel && !(targetProduct.levels || []).length) ? 1 : qtyPerUnit
      : Number.isFinite(ratio) && ratio > 0 ? ratio : qtyPerUnit

    const perUnit = Number(amount)
    return {
      quantity,
      perUnit,
      bundle: Math.round((perUnit * quantity) * 100) / 100,
      unitName: selectedUnit || targetLevel?.unitName || 'หน่วย',
      bundleLabel: selectedUnit || targetLevel?.unitName || 'หน่วย'
    }
  }, [amount, bundleQty, candidates, mainCategory, scope, selectedIds, selectedUnit])

  const applySupplierDetails = async (event) => {
    event.preventDefault()
    if (!supplierName.trim()) {
      setStatus('กรุณากรอกชื่อบริษัทผู้จัดจำหน่าย')
      return
    }

    let targets = []
    if (scope === 'manual') {
      targets = candidates.filter((product) => selectedIds.has(product.id))
    } else {
      const normalize = (value) => String(value ?? '').trim().toLowerCase()
      targets = (products.length ? products : []).filter((product) => {
        if (product.deletedAt) return false
        const mainMatch = !mainCategory || normalize(product.category) === normalize(mainCategory)
        const subMatch = !subCategory || normalize(product.subCategory) === normalize(subCategory)
        return mainMatch && subMatch
      })
    }
    if (!targets.length) {
      setStatus('กรุณาเลือกสินค้าที่ต้องกำหนดผู้จัดจำหน่าย')
      return
    }
    if (!window.confirm(`ยืนยันกำหนดผู้จัดจำหน่าย "${supplierName.trim()}${supplierCode.trim() ? ` (${supplierCode.trim()})` : ''}" ให้ ${targets.length} รายการหรือไม่?`)) return

    setSupplierBusy(true)
    setStatus('กำลังบันทึกผู้จัดจำหน่าย...')
    try {
      const normalizedName = supplierName.trim().toLocaleLowerCase('th')
      const normalizedCode = supplierCode.trim().toLocaleLowerCase('th')
      let supplier = suppliers.find((item) =>
        (normalizedCode && String(item.code || '').trim().toLocaleLowerCase('th') === normalizedCode) ||
        (!normalizedCode && String(item.name || '').trim().toLocaleLowerCase('th') === normalizedName)
      )
      if (!supplier) {
        const supplierRef = await addDoc(collection(db, 'suppliers'), {
          name: supplierName.trim(),
          code: supplierCode.trim(),
          phone: '',
          note: '',
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
        supplier = { id: supplierRef.id, name: supplierName.trim(), code: supplierCode.trim() }
        setSuppliers((current) => [...current, supplier].sort((left, right) => String(left.name).localeCompare(String(right.name), 'th')))
      }

      const updates = targets.map((product) => ({
        ref: doc(db, 'products', product.id),
        data: {
          supplierId: supplier.id,
          supplierName: supplierName.trim(),
          supplierCode: supplierCode.trim(),
          updatedAt: serverTimestamp()
        }
      }))
      await commitInChunks(updates)
      if (onProductsChange) {
        onProductsChange((current) => current.map((product) => {
          const target = targets.find((item) => item.id === product.id)
          return target ? {
            ...product,
            supplierId: supplier.id,
            supplierName: supplierName.trim(),
            supplierCode: supplierCode.trim()
          } : product
        }))
      }
      setStatus(`บันทึกผู้จัดจำหน่ายสำเร็จ ${targets.length} รายการ`)
    } catch (error) {
      setStatus(`บันทึกผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
    } finally {
      setSupplierBusy(false)
    }
  }

  const apply = async (e) => {
    e.preventDefault()
    const val = Number(amount)
    const qtyValue = Number(bundleQty)
    if (!val || val <= 0 || !Number.isFinite(qtyValue) || qtyValue <= 0) {
      setStatus('กรุณาใส่จำนวนที่ถูกต้องและจำนวนชิ้น/หน่วยที่ถูกต้อง')
      return
    }
    const sign = direction === 'increase' ? 1 : -1
    const directionLabel = direction === 'increase' ? 'เพิ่ม' : direction === 'decrease' ? 'ลด' : 'ตั้งราคาใหม่เป็น'
    const amountLabel = direction === 'newPrice' ? `${val} บาท/ชิ้น x ${qtyValue} ชิ้น` : `${val}${mode === 'percent' ? '%' : ' บาท'}`

    const applyLocalProductState = (productMap) => {
      if (!onProductsChange || !productMap || productMap.size === 0) return
      onProductsChange((current) =>
        current.map((product) => {
          const nextProduct = productMap.get(product.id)
          return nextProduct ? { ...product, ...nextProduct } : product
        })
      )
    }

    if (scope === 'manual') {
      if (selectedIds.size === 0) {
        setStatus('กรุณาเลือกสินค้าอย่างน้อย 1 รายการ')
        return
      }
      const selectedProducts = candidates.filter((p) => selectedIds.has(p.id))
      if (!confirm(`ยืนยันปรับราคาสินค้าที่เลือก ${selectedProducts.length} รายการ ${directionLabel} ${amountLabel}?`)) return

      setBusy(true)
      setStatus('กำลังปรับราคา...')
      try {
        const updates = []
        const updatedMap = new Map()
        selectedProducts.forEach((product) => {
          const updateData = buildUpdatedProductData(product, sign, val, qtyValue)
          if (!updateData) return
          updates.push({ ref: doc(db, 'products', product.id), data: { ...updateData, updatedAt: serverTimestamp() } })
          updatedMap.set(product.id, { ...product, ...updateData, updatedAt: new Date() })
        })
        await commitInChunks(updates)
        applyLocalProductState(updatedMap)
        await logActivity({
          action: 'bulk_price',
          entityType: 'product',
          entityName: `${updates.length} รายการ (เลือกเอง)`,
          profile,
          details: `${directionLabel} ${amountLabel}`
        })
        setStatus(`ปรับราคาสำเร็จ ${updates.length} รายการ`)
        setAmount('')
        setSelectedIds(new Set())
      } catch (err) {
        setStatus('เกิดข้อผิดพลาด: ' + err.message)
      }
      setBusy(false)
      return
    }

    const label = subCategory ? `${mainCategory} / ${subCategory}` : mainCategory || 'ทุกหมวดหมู่'
    if (!confirm(`ยืนยันปรับราคาสินค้าใน "${label}" ${directionLabel} ${amountLabel} ทุกรายการ?`)) {
      return
    }

    setBusy(true)
    setStatus('กำลังปรับราคา...')
    try {
      const sourceProducts = products.length ? products : (await getDocs(query(collection(db, 'products')))).docs.map((d) => ({ id: d.id, ...d.data() }))
      const normalize = (value) => String(value ?? '').trim().toLowerCase()

      const updates = []
      const updatedMap = new Map()
      sourceProducts.forEach((product) => {
        if (product.deletedAt) return
        const mainMatch = !mainCategory || normalize(product.category) === normalize(mainCategory)
        const subMatch = !subCategory || normalize(product.subCategory) === normalize(subCategory)
        if (!mainMatch || !subMatch) return
        const updateData = buildUpdatedProductData(product, sign, val, qtyValue)
        if (!updateData) return
        updates.push({ ref: doc(db, 'products', product.id), data: { ...updateData, updatedAt: serverTimestamp() } })
        updatedMap.set(product.id, { ...product, ...updateData, updatedAt: new Date() })
      })
      await commitInChunks(updates)
      applyLocalProductState(updatedMap)
      await logActivity({
        action: 'bulk_price',
        entityType: 'product',
        entityName: `${updates.length} รายการ (${label})`,
        profile,
        details: `${directionLabel} ${amountLabel}`
      })
      setStatus(`ปรับราคาสำเร็จ ${updates.length} รายการ`)
      setAmount('')
    } catch (err) {
      setStatus('เกิดข้อผิดพลาด: ' + err.message)
    }
    setBusy(false)
  }

  const renderSupplierForm = () => (
    <form id={formId} onSubmit={applySupplierDetails} className="stack bulk-detail-supplier-form">
      <div className="bulk-detail-section-head">
        <div><span className="eyebrow">ผู้จัดจำหน่าย</span><h3>กำหนดบริษัทให้หลายรายการ</h3></div>
      </div>
      <div className="field-row bulk-price-scope-row">
        <label className="field bulk-price-scope-option">
          <input type="radio" name="supplier-bulk-scope" checked={scope === 'category'} onChange={() => setScope('category')} />
          <span> ตามหมวดหมู่</span>
        </label>
        <label className="field bulk-price-scope-option">
          <input type="radio" name="supplier-bulk-scope" checked={scope === 'manual'} onChange={() => setScope('manual')} />
          <span> เลือกสินค้าเอง</span>
        </label>
      </div>
      <div className="field-row">
        <label className="field"><span>หมวดหมู่หลัก</span>
          <select value={mainCategory} onChange={(event) => changeMainCategory(event.target.value)}>
            <option value="">{scope === 'manual' ? 'เลือกหมวดหมู่หลัก...' : 'ทุกหมวดหมู่'}</option>
            {mainCategories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
          </select>
        </label>
        {mainCategory && subCategories.length > 0 && (
          <label className="field"><span>หมวดหมู่ย่อย</span>
            <select value={subCategory} onChange={(event) => changeSubCategory(event.target.value)}>
              <option value="">ทุกหมวดหมู่ย่อย</option>
              {subCategories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {scope === 'manual' && (
        <div className="stack bulk-price-selection-panel">
          <div className="field-row bulk-price-search-row">
            <input className="search-input bulk-price-search-input" placeholder="ค้นหาสินค้าด้วยชื่อ" value={nameSearch} onChange={(event) => setNameSearch(event.target.value)} />
            <button type="button" className="btn btn-ghost" onClick={searchByName} disabled={!nameSearch.trim() || searchingByName}>{searchingByName ? 'กำลังค้นหา...' : 'ค้นหา'}</button>
          </div>
          <button type="button" className="btn btn-ghost" onClick={loadCandidates} disabled={!mainCategory || loadingCandidates}>{loadingCandidates ? 'กำลังโหลด...' : 'โหลดรายการสินค้าในหมวดนี้'}</button>
          {candidates.length > 0 && (
            <>
              <p className="muted small">เลือกแล้ว {selectedIds.size} รายการ</p>
              <div className="bulk-price-list">
                {filteredCandidates.map((product) => (
                  <label key={product.id} className="field-row bulk-price-item">
                    <input type="checkbox" checked={selectedIds.has(product.id)} onChange={() => toggleSelect(product.id)} />
                    <span>{product.name} {product.code ? `(${product.code})` : ''}</span>
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <div className="field-row">
        <label className="field"><span>ชื่อบริษัทผู้จัดจำหน่าย *</span>
          <input list="bulk-supplier-options" value={supplierName} onChange={(event) => setSupplierName(event.target.value)} placeholder="เช่น บริษัท สกุลไชย จำกัด" />
          <datalist id="bulk-supplier-options">{suppliers.map((supplier) => <option key={supplier.id} value={supplier.name} />)}</datalist>
        </label>
        <label className="field"><span>รหัสบริษัทผู้จัดจำหน่าย</span>
          <input list="bulk-supplier-code-options" value={supplierCode} onChange={(event) => setSupplierCode(event.target.value)} placeholder="เช่น SUP-001" />
          <datalist id="bulk-supplier-code-options">{suppliers.map((supplier) => supplier.code ? <option key={supplier.id} value={supplier.code} /> : null)}</datalist>
        </label>
      </div>
      {status && <p className="muted small">{status}</p>}
      {!onPrimaryAction && (
        <button type="submit" className="btn btn-primary" disabled={supplierBusy || (scope === 'manual' && selectedIds.size === 0)}>
          {supplierBusy ? 'กำลังบันทึก...' : 'บันทึกผู้จัดจำหน่ายให้สินค้าที่เลือก'}
        </button>
      )}
    </form>
  )

  const renderForm = () => (
    <div className="stack bulk-detail-manager">
      {toolMode === 'supplier' ? renderSupplierForm() : (
    <form id={formId} onSubmit={apply} className="stack bulk-price-form">
      <p className="muted small">ปรับราคาสินค้าหลายรายการในครั้งเดียว การปรับนี้ไม่บันทึกลงประวัติราคารายสินค้า</p>

      <section className="bulk-price-form-section">
        <h3>เลือกสินค้า</h3>
        <div className="segmented-control bulk-price-scope-control" role="group" aria-label="วิธีเลือกสินค้า">
          <button type="button" aria-pressed={scope === 'category'} className={scope === 'category' ? 'active' : ''} onClick={() => setScope('category')}>ปรับตามหมวดหมู่</button>
          <button type="button" aria-pressed={scope === 'manual'} className={scope === 'manual' ? 'active' : ''} onClick={() => setScope('manual')}>เลือกสินค้าเอง</button>
        </div>
        {scope === 'manual' && <p className="muted small">เลือกได้สูงสุด {MAX_MANUAL_SELECTION.toLocaleString('th-TH')} รายการ</p>}

      <div className="field-row">
        <label className="field">
          <span>หมวดหมู่หลัก</span>
          <select value={mainCategory} onChange={(e) => changeMainCategory(e.target.value)}>
            <option value="">{scope === 'manual' ? 'เลือกหมวดหมู่หลัก...' : 'ทุกหมวดหมู่ (สินค้าทั้งหมด)'}</option>
            {mainCategories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {mainCategory && subCategories.length > 0 && (
          <label className="field">
            <span>หมวดหมู่ย่อย</span>
            <select value={subCategory} onChange={(e) => changeSubCategory(e.target.value)}>
              <option value="">ทุกหมวดหมู่ย่อยของ "{mainCategory}"</option>
              {subCategories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {scope === 'manual' && (
        <div className="stack bulk-price-selection-panel">
          <div className="field-row bulk-price-search-row">
            <input
              className="search-input bulk-price-search-input"
              placeholder="ค้นหาสินค้าด้วยชื่อ (ทุกหมวดหมู่)"
              value={nameSearch}
              onChange={(e) => setNameSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  searchByName()
                }
              }}
            />
            <button type="button" className="btn btn-ghost" onClick={searchByName} disabled={!nameSearch.trim() || searchingByName}>
              {searchingByName ? 'กำลังค้นหา...' : 'ค้นหา'}
            </button>
          </div>
          <p className="muted small">— หรือเลือกหมวดหมู่ด้านบนแล้วกดโหลดรายการทั้งหมวด —</p>
          <button type="button" className="btn btn-ghost" onClick={loadCandidates} disabled={!mainCategory || loadingCandidates}>
            {loadingCandidates ? 'กำลังโหลด...' : 'โหลดรายการสินค้าในหมวดนี้'}
          </button>

          {candidates.length > 0 && (
            <>
              <div className="bulk-price-selection-header">
                <input
                  className="search-input bulk-price-search-input"
                  placeholder="กรองชื่อสินค้าหรือรหัสสินค้า..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div className="bulk-price-action-buttons">
                  <button type="button" className="btn btn-ghost" onClick={handleSelectVisible}>
                    เลือกทั้งหมด
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleClearVisible}>
                    เลือกไม่มี
                  </button>
                </div>
              </div>
              <p className="muted small">เลือกแล้ว {selectedIds.size} / {MAX_MANUAL_SELECTION} รายการ (พบทั้งหมด {filteredCandidates.length} รายการ)</p>
              <div className="bulk-price-list">
                {filteredCandidates.map((p) => {
                  const noPrice = !p.levels?.length
                  const disabled = noPrice && direction !== 'newPrice'
                  return (
                    <label key={p.id} className="field-row bulk-price-item" style={{ opacity: disabled ? 0.5 : 1 }}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(p.id)}
                        onChange={() => toggleSelect(p.id)}
                        disabled={disabled || (!selectedIds.has(p.id) && selectedIds.size >= MAX_MANUAL_SELECTION)}
                      />
                      <span>
                        {p.name} {p.code ? `(${p.code})` : ''} {p.category && <em className="muted">[{p.category}{p.subCategory ? ` / ${p.subCategory}` : ''}]</em>} {noPrice && <em>(ยังไม่มีราคา — เลือก "ตั้งราคาใหม่" เพื่อกำหนดราคา)</em>}
                      </span>
                    </label>
                  )
                })}
                {filteredCandidates.length === 0 && <p className="muted small">ไม่พบสินค้าตรงกับคำค้นหา</p>}
              </div>
            </>
          )}
        </div>
      )}
      </section>

      <section className="bulk-price-form-section">
        <h3>กำหนดการปรับ</h3>
      <div className="field-row">
        {direction !== 'newPrice' && (
          <label className="field">
            <span>รูปแบบ</span>
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="percent">เปอร์เซ็นต์ (%)</option>
              <option value="fixed">บาท (คงที่)</option>
            </select>
          </label>
        )}
        <label className="field">
          <span>ทิศทาง</span>
          <select value={direction} onChange={(e) => setDirection(e.target.value)}>
            <option value="increase">เพิ่มราคา</option>
            <option value="decrease">ลดราคา</option>
            <option value="newPrice">ตั้งราคาใหม่ (ใช้ตั้งราคาสินค้าที่ยังไม่มีราคาได้ด้วย)</option>
          </select>
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>ระดับราคา (Step หน่วย)</span>
          <select value={levelIndex} onChange={(e) => setLevelIndex(e.target.value)} disabled={Boolean(selectedUnit)}>
            <option value="all">ทุกระดับราคา (ค่าเริ่มต้น)</option>
            {PRICE_LEVEL_OPTIONS.map((i) => (
              <option key={i} value={i}>
                {i === 0 ? 'ระดับ 0 (ราคาหน่วยหลัก)' : `ระดับ ${i}`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>หน่วยนับที่จะเพิ่ม/ปรับ</span>
          <select value={selectedUnit} onChange={(e) => setSelectedUnit(e.target.value)}>
            <option value="">ทุกหน่วยนับ (ใช้ระดับราคา)</option>
            {unitOptions.map((unit) => (
              <option key={unit} value={unit}>{unit}</option>
            ))}
          </select>
        </label>
      </div>
      <details className="bulk-price-help">
        <summary>ℹ️ วิธีใช้และการเลือกหน่วยนับ</summary>
        <p>เมื่อเลือกหน่วยนับ ระบบจะใช้หน่วยนั้นเป็น Step เป้าหมายกับสินค้าที่เลือก โดยเพิ่มเป็น Step ใหม่เมื่อเลือก “ตั้งราคาใหม่” หรืออัปเดตราคา/จำนวนของ Step ชื่อเดียวกันที่มีอยู่แล้ว รายการสินค้าไม่ได้ถูกกรองด้วยหน่วยนับนี้ หากเลือกเพิ่มหรือลดราคา สินค้าที่ไม่มี Step หน่วยนี้จะถูกข้ามเพราะไม่มีราคาเดิมให้คำนวณ หากไม่เลือกหน่วยนับ ระบบจะปรับตามระดับราคา: ระดับ 0 คือหน่วยฐาน ส่วนระดับ 1, 2, 3 คือ Step ที่ใหญ่ขึ้นตามลำดับในหน้า “หน่วยและบันไดราคา” ราคาที่กรอกเป็นราคาต่อหน่วยฐาน และจำนวนชิ้น/หน่วยใช้กำหนดอัตราแปลงของ Step ใหม่หรือ Step ที่เลือก</p>
      </details>
      <label className="field">
        <span>{direction === 'newPrice' ? 'ราคาขายต่อหน่วยใหม่ (บาท/ชิ้น)' : 'จำนวน'}</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={direction === 'newPrice' ? 'เช่น 5 (= 5 บาท/ชิ้น แล้วระบบจะคูณด้วยจำนวนชิ้นให้เอง)' : mode === 'percent' ? 'เช่น 5 (=5%)' : 'เช่น 2 (=2 บาท/ชิ้น)'}
        />
      </label>
      <label className="field">
        <span>จำนวนชิ้น/หน่วย</span>
        <input
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          value={bundleQty}
          onChange={(e) => setBundleQty(e.target.value)}
          placeholder="เช่น 12"
        />
      </label>
      {previewBundle && (
        <div className="bulk-price-preview-group">
          <h3>ตัวอย่างผลลัพธ์</h3>
          <p className="muted small bulk-price-preview">
          ตัวอย่างคำนวณ: {previewBundle.perUnit} บาท/ชิ้น × {previewBundle.quantity} ชิ้น = {previewBundle.bundle} บาท/{previewBundle.bundleLabel}
          </p>
        </div>
      )}
      </section>
      {status && <p className="muted small">{status}</p>}
      {!onPrimaryAction && (
        <button type="submit" className="btn btn-primary" disabled={busy || (scope === 'manual' && selectedIds.size === 0)}>
          {busy ? 'กำลังดำเนินการ...' : 'ปรับราคา'}
        </button>
      )}
    </form>
      )}
    </div>
  )

  return <div className="settings-tool-embedded">{renderForm()}</div>
}
