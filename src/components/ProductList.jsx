import { useEffect, useMemo, useState, useCallback } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch
} from 'firebase/firestore'
import { db } from '../firebase'
import ProductCard from './ProductCard'
import ProductForm from './ProductForm'
import ProductListLayout from './ProductListLayout'
import ProductGridCard from './ProductGridCard'
import ProductDetailModal from './ProductDetailModal'
import CategoryFilter from './CategoryFilter'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'
import { syncPublicProductMirror } from '../utils/publicProductMirror'
import { collectNewCategoryEntries, collectNewNames, uniqueByName, unitsOf } from '../utils/productTaxonomy'
import { buildStockFields, getStockSplit, getStockTotal, hasTrackedStock } from '../stock/stockModel'

const MAX_BULK_SELECTION = 1000
const BULK_BATCH_SIZE = 400

export default function ProductList({ savedUnits, savedCategories, addSignal, onAddToCart, onProductFormStateChange }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [mainCategoryFilter, setMainCategoryFilter] = useState('')
  const [subCategoryFilter, setSubCategoryFilter] = useState('')
  const [sortBy, setSortBy] = useState('name')
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [editing, setEditing] = useState(null) // null=ไม่แสดงฟอร์ม, {}=เพิ่มใหม่, product=แก้ไข
  const [viewMode, setViewMode] = useState('grid')
  const [detailProductId, setDetailProductId] = useState(null) // id สินค้าที่กำลังเปิดดูรายละเอียดในโหมดกริด

  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [selectionSearch, setSelectionSearch] = useState('')
  const [bulkMainCategory, setBulkMainCategory] = useState('')
  const [bulkSubCategory, setBulkSubCategory] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [deleteMessage, setDeleteMessage] = useState('')

  const mainCategories = useMemo(
    () => uniqueByName((savedCategories || []).filter((category) => !category.parentCategory)),
    [savedCategories]
  )

  const bulkSubCategories = useMemo(
    () =>
      uniqueByName((savedCategories || []).filter((category) => {
        if (!category.parentCategory || !bulkMainCategory) return false
        const parent = (savedCategories || []).find((candidate) => candidate.id === category.parentCategory)
        return (parent?.name || category.parentCategory) === bulkMainCategory
      })),
    [savedCategories, bulkMainCategory]
  )

  // เปิดฟอร์มเพิ่มสินค้าเมื่อกดปุ่ม "+" จากแถบเมนู (sidebar) — เฉพาะคนที่มีสิทธิ์แก้ไข
  useEffect(() => {
    if (addSignal && canEdit) setEditing({})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addSignal])

  useEffect(() => {
    const q = query(collection(db, 'products'), orderBy('name'))
    const unsub = onSnapshot(q, (snap) => {
      // ไม่แสดงสินค้าที่อยู่ในถังขยะ (soft-delete) ในหน้ารายการปกติ
      setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.deletedAt))
      setLoading(false)
    })
    return unsub
  }, [])

  const isLowStock = (p) =>
    hasTrackedStock(p) && p.lowStockThreshold !== null && p.lowStockThreshold !== undefined
      ? getStockTotal(p) <= Number(p.lowStockThreshold)
      : false

  const lowStockCount = useMemo(() => products.filter(isLowStock).length, [products])

  // อ้างอิงสินค้าสดจาก products state เสมอ (ไม่ใช้ snapshot ตอนคลิกเปิด) กันข้อมูลเก่าค้างใน modal
  // เช่น ถ้าปรับสต็อกในหน้าต่างรายละเอียด ตัวเลขต้องอัปเดตทันทีไม่ใช่ค้างที่ตอนเปิด
  const detailProduct = detailProductId ? products.find((p) => p.id === detailProductId) || null : null

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    let list = products

    if (s) {
      list = list.filter(
        (p) =>
          p.name?.toLowerCase().includes(s) ||
          p.category?.toLowerCase().includes(s) ||
          p.code?.toLowerCase().includes(s)
      )
    }
    // p.category = หมวดหมู่หลักที่สินค้าถูกตั้งไว้, p.subCategory = หมวดหมู่รอง (ถ้ามี)
    // กรองแบบ AND: ถ้าตั้งหมวดหมู่หลักไว้ ต้องตรงหมวดหมู่หลัก และถ้าตั้งหมวดหมู่รองไว้ด้วย ต้องตรงทั้งคู่
    if (mainCategoryFilter) {
      list = list.filter((p) => p.category === mainCategoryFilter)
    }
    if (subCategoryFilter) {
      list = list.filter((p) => p.subCategory === subCategoryFilter)
    }
    if (lowStockOnly) {
      list = list.filter(isLowStock)
    }
    const sorted = [...list]
    if (sortBy === 'name') sorted.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th'))
    else if (sortBy === 'priceAsc') sorted.sort((a, b) => (a.levels?.at(-1)?.price ?? 0) - (b.levels?.at(-1)?.price ?? 0))
    else if (sortBy === 'priceDesc') sorted.sort((a, b) => (b.levels?.at(-1)?.price ?? 0) - (a.levels?.at(-1)?.price ?? 0))
    else if (sortBy === 'updated') {
      sorted.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0))
    }
    return sorted
  }, [products, search, mainCategoryFilter, subCategoryFilter, sortBy, lowStockOnly])

  // Pagination / virtualization: basic client-side pagination to limit rendered items
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(30) // tuneable: 20,30,50

  useEffect(() => {
    // reset to first page when filters/search change
    setPage(1)
  }, [filtered])

  const visibleProducts = filtered

  const scopedSelectionIds = useMemo(() => {
    const query = selectionSearch.trim().toLowerCase()
    const candidates = query
      ? visibleProducts.filter((product) => {
          const haystack = [product.name, product.code, product.category, product.subCategory, product.number]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          return haystack.includes(query)
        })
      : visibleProducts
    return candidates.map((product) => product.id)
  }, [selectionSearch, visibleProducts])

  const scopedSelectionAllSelected = scopedSelectionIds.length > 0 && scopedSelectionIds.every((id) => selectedIds.has(id))

  const totalItems = visibleProducts.length
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage))

  const paginated = useMemo(() => {
    const start = (page - 1) * perPage
    return visibleProducts.slice(start, start + perPage)
  }, [visibleProducts, page, perPage])

  // หน่วย/หมวดหมู่ใหม่ที่พิมพ์เข้ามาตอนเพิ่ม/แก้ไขสินค้าด้วยมือ (ไม่ได้เลือกจากรายการเดิม)
  // จะถูกเพิ่มเข้าคลังหน่วย/หมวดหมู่ให้อัตโนมัติ เหมือนตอนนำเข้าไฟล์ Excel/CSV
  const syncNewTaxonomy = async (data) => {
    const newUnitNames = collectNewNames([data], savedUnits?.map((u) => u.name), unitsOf)
    const newCategoryEntries = collectNewCategoryEntries([data], savedCategories)
    for (const name of newUnitNames) {
      await addDoc(collection(db, 'units'), { name, createdAt: serverTimestamp() })
    }
    for (const entry of newCategoryEntries) {
      await addDoc(collection(db, 'categories'), {
        name: entry.name,
        parentCategory: entry.parentCategory,
        createdAt: serverTimestamp()
      })
    }
  }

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
      const originalSplit = getStockSplit(editing)
      const requestedSplit = getStockSplit(data)
      const stockChanged =
        hasTrackedStock(editing) !== hasTrackedStock(data) ||
        originalSplit.stockShelf !== requestedSplit.stockShelf ||
        originalSplit.stockWarehouse !== requestedSplit.stockWarehouse
      const updates = { ...data }
      delete updates.stock
      delete updates.stockShelf
      delete updates.stockWarehouse
      delete updates.shelfStock
      delete updates.warehouseStock
      updates.updatedAt = serverTimestamp()
      if (stockChanged) {
        Object.assign(updates, hasTrackedStock(data)
          ? buildStockFields(requestedSplit.stockShelf, requestedSplit.stockWarehouse)
          : { stock: null, stockShelf: null, stockWarehouse: null, shelfStock: null, warehouseStock: null })
      }
      const productRef = doc(db, 'products', editing.id)
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(productRef)
        if (!snapshot.exists()) throw new Error('ไม่พบสินค้าในระบบ')
        transaction.update(productRef, updates)
      })
      await syncPublicProductMirror(editing.id, data)
      await syncNewTaxonomy(data)
      await logActivity({ action: 'update', entityType: 'product', entityName: data.name, profile })
    } else {
      const newProductSplit = getStockSplit(data)
      const newProductStock = hasTrackedStock(data)
        ? buildStockFields(newProductSplit.stockShelf, newProductSplit.stockWarehouse)
        : { stock: null, stockShelf: null, stockWarehouse: null, shelfStock: null, warehouseStock: null }
      const ref = await addDoc(collection(db, 'products'), {
        ...data,
        ...newProductStock,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
      await syncPublicProductMirror(ref.id, data)
      await syncNewTaxonomy(data)
      await logActivity({ action: 'create', entityType: 'product', entityName: data.name, profile })
    }
    setEditing(null)
  }

  const handleDelete = async (product) => {
    if (confirm(`ย้ายสินค้า "${product.name}" ไปถังขยะ (กู้คืนได้ภายใน 30 วัน) ใช่หรือไม่?`)) {
      setDeleteMessage('กำลังย้ายสินค้าไปถังขยะ...')
      setProducts((current) => current.filter((item) => item.id !== product.id))
      try {
      await updateDoc(doc(db, 'products', product.id), {
        deletedAt: serverTimestamp(),
        deletedBy: { name: profile?.name || '', role: profile?.role || '' },
        updatedAt: serverTimestamp()
      })
      await deleteDoc(doc(db, 'public_products', product.id)).catch(() => {})
      await logActivity({ action: 'delete', entityType: 'product', entityName: product.name, profile })
      setDeleteMessage(`ย้าย "${product.name}" ไปถังขยะแล้ว`)
      } catch (error) {
        setProducts((current) => [...current, product].sort((left, right) => (left.name || '').localeCompare(right.name || '', 'th')))
        setDeleteMessage(`ย้ายไปถังขยะไม่สำเร็จ: ${error.code === 'permission-denied' ? 'ไม่มีสิทธิ์ หรือ Firestore rules ยังไม่อัปเดต' : error.message}`)
      } finally {
      }
    }
  }

  const handleDuplicate = async (product) => {
    const { id, createdAt, updatedAt, ...rest } = product
    const ref = await addDoc(collection(db, 'products'), {
      ...rest,
      name: `${product.name} (สำเนา)`,
      shareEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    })
    await logActivity({ action: 'duplicate', entityType: 'product', entityName: product.name, profile })
    setEditing({ id: ref.id, ...rest, name: `${product.name} (สำเนา)`, shareEnabled: false })
  }

  const handleStockChange = async (product, delta) => {
    const productRef = doc(db, 'products', product.id)
    let previousStock = 0
    let nextStock = 0
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(productRef)
      if (!snapshot.exists()) throw new Error('ไม่พบสินค้าในระบบ')
      const current = snapshot.data()
      const split = getStockSplit(current)
      previousStock = getStockTotal(current)
      nextStock = Math.max(0, previousStock + delta)
      const stockShelf = Math.min(nextStock, Math.max(0, split.stockShelf))
      const stockWarehouse = nextStock - stockShelf
      transaction.update(productRef, {
        ...buildStockFields(stockShelf, stockWarehouse),
        updatedAt: serverTimestamp()
      })
    })
    await logActivity({
      action: 'stock_change',
      entityType: 'product',
      entityName: product.name,
      profile,
      details: `${previousStock} → ${nextStock}`
    })
  }

  const handleImagesChange = async (product, images) => {
    if (!canEdit) throw new Error('บัญชีนี้ไม่มีสิทธิ์ปรับภาพสินค้า')
    const nextProduct = { ...product, images, image: images[0] || null }
    await updateDoc(doc(db, 'products', product.id), {
      images,
      image: nextProduct.image,
      updatedAt: serverTimestamp()
    })
    await syncPublicProductMirror(product.id, nextProduct)
    await logActivity({ action: 'image_update', entityType: 'product', entityName: product.name, profile })
  }

  const toggleSelect = (id) => {
    setSelectedIds((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const cancelEditing = useCallback(() => setEditing(null), [])

  const toggleSelectionScope = () => {
    if (scopedSelectionIds.length === 0) return

    setSelectedIds((current) => {
      const next = new Set(current)
      const allSelected = scopedSelectionIds.every((id) => next.has(id))

      if (allSelected) {
        scopedSelectionIds.forEach((id) => next.delete(id))
        return next
      }

      const available = MAX_BULK_SELECTION - next.size
      scopedSelectionIds.filter((id) => !next.has(id)).slice(0, available).forEach((id) => next.add(id))
      return next
    })
  }

  const exitSelectionMode = () => {
    setSelectionMode(false)
    setSelectedIds(new Set())
    setBulkMainCategory('')
    setBulkSubCategory('')
    setSelectionSearch('')
  }

  const applyBulkCategory = async () => {
    if (!bulkMainCategory || selectedIds.size === 0) return
    setBulkBusy(true)
    try {
      const selectedSubCategory = savedCategories?.find((category) => category.id === bulkSubCategory)
      const category = bulkMainCategory
      const subCategory = selectedSubCategory?.name || ''
      const selected = [...selectedIds]
      for (let index = 0; index < selected.length; index += BULK_BATCH_SIZE) {
        const batch = writeBatch(db)
        selected.slice(index, index + BULK_BATCH_SIZE).forEach((id) => {
          batch.update(doc(db, 'products', id), { category, subCategory, updatedAt: serverTimestamp() })
        })
        await batch.commit()
      }
      await logActivity({
        action: 'bulk_category',
        entityType: 'product',
        entityName: `${selectedIds.size} รายการ`,
        profile,
        details: `กำหนดหมวดหมู่ "${subCategory ? `${category} / ${subCategory}` : category}"`
      })
      exitSelectionMode()
    } catch (e) {
      // เงียบไว้ก่อน ปุ่มจะกลับมากดใหม่ได้
    }
    setBulkBusy(false)
  }

  const moveSelectedToTrash = async () => {
    if (!selectedIds.size || !window.confirm(`ย้ายสินค้าที่เลือก ${selectedIds.size} รายการไปถังขยะหรือไม่?`)) return
    setBulkBusy(true)
    try {
      const selected = [...selectedIds]
      for (let index = 0; index < selected.length; index += BULK_BATCH_SIZE) {
        const batch = writeBatch(db)
        selected.slice(index, index + BULK_BATCH_SIZE).forEach((id) => batch.update(doc(db, 'products', id), { deletedAt: serverTimestamp(), deletedBy: { name: profile?.name || '', role: profile?.role || '' }, updatedAt: serverTimestamp() }))
        await batch.commit()
      }
      setProducts((current) => current.filter((product) => !selectedIds.has(product.id)))
      exitSelectionMode()
      setDeleteMessage(`ย้ายสินค้า ${selected.length} รายการไปถังขยะแล้ว`)
    } catch (error) {
      setDeleteMessage(`ย้ายสินค้าที่เลือกไม่สำเร็จ: ${error.message}`)
    } finally {
      setBulkBusy(false)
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
          onCancel={cancelEditing}
          onFormStateChange={onProductFormStateChange}
        />
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>สินค้าทั้งหมด</h2>
        {canEdit && <button className="btn btn-ghost product-category-header-btn" onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}>
          {selectionMode ? 'ยกเลิกจัดการหมวดหมู่' : 'จัดการหมวดหมู่'}
        </button>}
      </div>

      {selectionMode && (
        <div className="selection-bar">
          <span className="count">เลือกแล้ว {selectedIds.size} / {MAX_BULK_SELECTION} รายการ · {selectionSearch ? `ตรงคำค้น ${scopedSelectionIds.length} รายการ` : `สินค้าในรายการ ${visibleProducts.length} รายการ`}</span>
          <input
            className="search-input selection-search-input"
            type="search"
            placeholder="ค้นหาภายในรายการที่เลือก..."
            value={selectionSearch}
            onChange={(event) => setSelectionSearch(event.target.value)}
            aria-label="ค้นหาภายในรายการที่เลือก"
          />
          <button className="btn btn-ghost" type="button" onClick={toggleSelectionScope}>
            {scopedSelectionAllSelected ? (selectionSearch ? 'ยกเลิกการเลือกที่ค้นเจอ' : 'ยกเลิกการเลือกหน้านี้') : (selectionSearch ? 'เลือกทั้งหมดที่ค้นเจอ' : 'เลือกทั้งหมดในหน้านี้')}
          </button>
          <select
            value={bulkMainCategory}
            onChange={(e) => {
              setBulkMainCategory(e.target.value)
              setBulkSubCategory('')
            }}
            aria-label="เลือกหมวดหมู่หลัก"
          >
            <option value="">1. เลือกหมวดหมู่หลัก...</option>
            {mainCategories.map((category) => (
              <option key={category.id} value={category.name}>
                {category.name}
              </option>
            ))}
          </select>
          {bulkMainCategory && bulkSubCategories.length > 0 && (
            <select
              value={bulkSubCategory}
              onChange={(e) => setBulkSubCategory(e.target.value)}
              aria-label="เลือกหมวดหมู่ย่อย"
            >
              <option value="">2. ใช้หมวดหมู่หลักนี้โดยตรง</option>
              {bulkSubCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={applyBulkCategory}
            disabled={!bulkMainCategory || selectedIds.size === 0 || bulkBusy}
          >
            {bulkBusy ? 'กำลังบันทึก...' : 'กำหนดหมวดหมู่'}
          </button>
          <button type="button" className="btn btn-danger" onClick={moveSelectedToTrash} disabled={selectedIds.size === 0 || bulkBusy}>ลบรายการที่เลือก</button>
        </div>
      )}

      <div className="product-search-row">
        <input
          className="search-input"
          placeholder="ค้นหาสินค้า, รหัสสินค้า หรือ หมวดหมู่..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {canEdit && !selectionMode && <button className="btn product-add-btn" type="button" onClick={() => setEditing({})} aria-label="เพิ่มสินค้า" title="เพิ่มสินค้า">+</button>}
      </div>

      <div className="filter-row">
        <CategoryFilter
          categories={savedCategories}
          mainValue={mainCategoryFilter}
          subValue={subCategoryFilter}
          onMainChange={setMainCategoryFilter}
          onSubChange={setSubCategoryFilter}
        />
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="name">เรียง: ชื่อ ก-ฮ</option>
          <option value="priceAsc">เรียง: ราคาต่ำ-สูง</option>
          <option value="priceDesc">เรียง: ราคาสูง-ต่ำ</option>
          <option value="updated">เรียง: อัปเดตล่าสุด</option>
        </select>
      </div>

      {/* Pagination controls */}
      <div className="flex items-center justify-between gap-4 mt-3 mb-2">
        <div className="text-sm text-gray-600">
          แสดง {Math.min((page - 1) * perPage + 1, totalItems)} - {Math.min(page * perPage, totalItems)} จาก {totalItems} รายการ
        </div>
        <div className="flex items-center gap-2">
          <select className="text-sm" value={perPage} onChange={(e) => setPerPage(Number(e.target.value))}>
            <option value={20}>20/หน้า</option>
            <option value={30}>30/หน้า</option>
            <option value={50}>50/หน้า</option>
          </select>
          <button className="btn btn-ghost" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
            ‹ ก่อนหน้า
          </button>
          <span className="text-sm">{page} / {totalPages}</span>
          <button className="btn btn-ghost" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
            ถัดไป ›
          </button>
        </div>
      </div>

      {lowStockCount > 0 && (
        <button
          type="button"
          className={`low-stock-banner ${lowStockOnly ? 'active' : ''}`}
          onClick={() => setLowStockOnly((v) => !v)}
        >
          ⚠️ สินค้าใกล้หมด {lowStockCount} รายการ — {lowStockOnly ? 'แสดงทั้งหมด' : 'กดเพื่อดูเฉพาะรายการนี้'}
        </button>
      )}

      {loading && <p className="muted">กำลังโหลด...</p>}
      {deleteMessage && <p className="muted small">{deleteMessage}</p>}
      {!loading && filtered.length === 0 && (
        <div className="empty-state">
          <p>ยังไม่มีสินค้า{search ? 'ที่ตรงกับการค้นหา' : 'ในระบบ'}</p>
          {!search && canEdit && <p className="muted small">กดปุ่ม "+ เพิ่มสินค้า" เพื่อเริ่มต้น</p>}
        </div>
      )}

      <ProductListLayout viewMode={viewMode} onViewModeChange={setViewMode}>
        {paginated.map((p) =>
          viewMode === 'grid' ? (
            <ProductGridCard
              key={p.id}
              product={p}
              onOpen={(prod) => setDetailProductId(prod.id)}
              selectable={selectionMode}
              selected={selectedIds.has(p.id)}
              onToggleSelect={() => toggleSelect(p.id)}
            />
          ) : (
            <ProductCard
              key={p.id}
              product={p}
              onEdit={setEditing}
              onDelete={handleDelete}
              onDuplicate={handleDuplicate}
              onStockChange={handleStockChange}
              onAddToCart={onAddToCart}
              selectable={selectionMode}
              selected={selectedIds.has(p.id)}
              onToggleSelect={() => toggleSelect(p.id)}
            />
          )
        )}
      </ProductListLayout>

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          onClose={() => setDetailProductId(null)}
          onEdit={setEditing}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
          onStockChange={handleStockChange}
          onImagesChange={handleImagesChange}
          onAddToCart={onAddToCart}
        />
      )}
    </div>
  )
}
