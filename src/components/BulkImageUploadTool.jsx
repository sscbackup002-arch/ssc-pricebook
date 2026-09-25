import { useEffect, useMemo, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { compressImageFile } from '../utils/image'

function readFilesAsDataUrls(files) {
  return Promise.all(
    Array.from(files || []).map((file) =>
      compressImageFile(file, {
        maxDimension: 1200,
        startQuality: 0.78,
        maxBytes: 360000
      })
    )
  )
}

export default function BulkImageUploadTool({ categories = [], products = [] }) {
  const [isOpen, setIsOpen] = useState(false)
  const [mainCategory, setMainCategory] = useState('')
  const [subCategory, setSubCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [selectedFiles, setSelectedFiles] = useState([])
  const [reviewOpen, setReviewOpen] = useState(false)
  const [includedProductIds, setIncludedProductIds] = useState(new Set())
  const [reviewSearch, setReviewSearch] = useState('')

  const mainCategories = useMemo(
    () => Array.from(new Set((categories || []).filter((category) => !category.parentCategory).map((category) => category.name))).filter(Boolean),
    [categories]
  )

  const subCategories = useMemo(() => {
    const parent = mainCategory
    return Array.from(
      new Set(
        (categories || [])
          .filter((category) => category.parentCategory && (category.parentCategory === parent || category.parentCategory === mainCategory))
          .map((category) => category.name)
      )
    ).filter(Boolean)
  }, [categories, mainCategory])

  const matchedProducts = useMemo(() => {
    const targetMain = mainCategory
    const targetSub = subCategory
    return (products || []).filter((product) => {
      if (!targetMain) return true
      if (product.category !== targetMain) return false
      if (targetSub && product.subCategory !== targetSub) return false
      return true
    })
  }, [mainCategory, products, subCategory])

  useEffect(() => {
    setIncludedProductIds(new Set((matchedProducts || []).map((product) => product.id)))
  }, [matchedProducts])

  const selectedProducts = useMemo(
    () => matchedProducts.filter((product) => includedProductIds.has(product.id)),
    [includedProductIds, matchedProducts]
  )

  const displayedReviewProducts = useMemo(() => {
    const term = reviewSearch.trim().toLowerCase()
    if (!term) return matchedProducts
    return matchedProducts.filter((product) => {
      const haystack = [product.name, product.code, product.category, product.subCategory, product.number]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
  }, [matchedProducts, reviewSearch])

  const handleReviewSelectAll = () => {
    setIncludedProductIds((current) => {
      const next = new Set(current)
      displayedReviewProducts.forEach((product) => next.add(product.id))
      return next
    })
  }

  const handleReviewClearAll = () => {
    setIncludedProductIds((current) => {
      const next = new Set(current)
      displayedReviewProducts.forEach((product) => next.delete(product.id))
      return next
    })
  }

  const toggleProductSelection = (productId) => {
    setIncludedProductIds((current) => {
      const next = new Set(current)
      if (next.has(productId)) next.delete(productId)
      else next.add(productId)
      return next
    })
  }

  const handleApply = async () => {
    if (!selectedFiles.length) {
      setMessage('กรุณาเลือกไฟล์รูปภาพก่อน')
      return
    }
    if (!selectedProducts.length) {
      setMessage('ยังไม่มีสินค้าในรายการที่เลือกไว้สำหรับอัปโหลดรูปภาพ')
      return
    }

    setBusy(true)
    setMessage('กำลังเชื่อมโยงรูปภาพ...')
    try {
      const dataUrls = await readFilesAsDataUrls(selectedFiles)
      const updates = selectedProducts.map((product) => {
        const existing = Array.isArray(product.images) ? product.images.filter(Boolean) : []
        const unique = [...existing, ...dataUrls].filter((value, index, array) => array.indexOf(value) === index)
        return updateDoc(doc(db, 'products', product.id), {
          images: unique,
          image: unique[0] || product.image || null,
          updatedAt: new Date()
        })
      })

      await Promise.all(updates)
      setMessage(`เพิ่มรูปภาพให้กับ ${selectedProducts.length} รายการเรียบร้อยแล้ว`)
      setSelectedFiles([])
      setIncludedProductIds(new Set(matchedProducts.map((product) => product.id)))
    } catch (error) {
      setMessage(`เพิ่มรูปภาพไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bulk-image-tool">
      <div className="bulk-image-header">
        <h3>🖼️ จัดการรูปภาพสินค้าแบบหลายรายการ</h3>
        <button type="button" className="btn btn-ghost" onClick={() => setIsOpen((value) => !value)}>
          {isOpen ? 'ซ่อน Popup' : 'เปิด Popup'}
        </button>
      </div>

      {isOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setIsOpen(false)}>
          <div className="modal-card settings-manager" role="dialog" aria-modal="true">
            <div className="page-head settings-manager-head">
              <div>
                <span className="eyebrow">Bulk image upload</span>
                <h2>อัปโหลดและจับคู่รูปภาพสินค้า</h2>
              </div>
              <button className="icon-btn" type="button" onClick={() => setIsOpen(false)} aria-label="ปิด">✕</button>
            </div>

            <div className="stack">
              <div className="field-row">
                <label className="field">
                  <span>หมวดหมู่หลัก</span>
                  <select value={mainCategory} onChange={(event) => { setMainCategory(event.target.value); setSubCategory('') }}>
                    <option value="">ทุกหมวดหมู่</option>
                    {mainCategories.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>
                {subCategories.length > 0 && (
                  <label className="field">
                    <span>หมวดหมู่ย่อย</span>
                    <select value={subCategory} onChange={(event) => setSubCategory(event.target.value)}>
                      <option value="">ทุกหมวดหมู่ย่อย</option>
                      {subCategories.map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="bulk-image-summary">
                <div>
                  <span className="summary-label">รายการที่ตรงเงื่อนไข</span>
                  <strong>{matchedProducts.length}</strong>
                </div>
                <div>
                  <span className="summary-label">จะอัปโหลด</span>
                  <strong>{selectedProducts.length}</strong>
                </div>
                <button type="button" className="btn btn-ghost" onClick={() => setReviewOpen(true)} disabled={!matchedProducts.length}>
                  จัดการสินค้า
                </button>
              </div>

              <label className="field">
                <span>เลือกไฟล์รูปภาพหลายรายการ (มากกว่า 100 ได้)</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(event) => setSelectedFiles(Array.from(event.target.files || []))}
                />
              </label>

              {selectedFiles.length > 0 && (
                <div className="image-batch-preview">
                  {selectedFiles.slice(0, 8).map((file) => (
                    <div key={`${file.name}-${file.lastModified}`} className="image-batch-thumb">
                      <span>{file.type.startsWith('image/') ? 'IMG' : 'FILE'}</span>
                      <small>{file.name}</small>
                    </div>
                  ))}
                </div>
              )}

              {message && <p className="muted small">{message}</p>}

              <div className="form-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setIsOpen(false)}>ปิด</button>
                <button type="button" className="btn btn-primary" onClick={handleApply} disabled={busy || selectedFiles.length === 0 || !selectedProducts.length}>
                  {busy ? 'กำลังบันทึก...' : 'ยืนยันอัปโหลดภาพ'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {reviewOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setReviewOpen(false)}>
          <div className="modal-card settings-manager" role="dialog" aria-modal="true">
            <div className="page-head settings-manager-head">
              <div>
                <span className="eyebrow">Review selection</span>
                <h2>เลือกสินค้าไม่ให้รับรูปภาพ</h2>
              </div>
              <button className="icon-btn" type="button" onClick={() => setReviewOpen(false)} aria-label="ปิด">✕</button>
            </div>

            <div className="stack">
              <div className="review-toolbar">
                <input
                  type="search"
                  className="review-search-input"
                  placeholder="ค้นหาสินค้าในรายการที่เลือก..."
                  value={reviewSearch}
                  onChange={(event) => setReviewSearch(event.target.value)}
                  aria-label="ค้นหาสินค้าในรายการที่เลือก"
                />
                <div className="review-actions">
                  <button type="button" className="btn btn-ghost" onClick={handleReviewSelectAll}>
                    เลือกทั้งหมด
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleReviewClearAll}>
                    เลือกไม่มี
                  </button>
                </div>
              </div>

              {displayedReviewProducts.length === 0 ? (
                <p className="muted small">{matchedProducts.length === 0 ? 'ไม่มีสินค้าที่ตรงเงื่อนไขในตอนนี้' : 'ไม่พบสินค้าที่ตรงกับคำค้นนี้ในรายการที่เลือก'}</p>
              ) : (
                <div className="review-list">
                  {displayedReviewProducts.map((product) => (
                    <label key={product.id} className="selection-item">
                      <input
                        type="checkbox"
                        checked={includedProductIds.has(product.id)}
                        onChange={() => toggleProductSelection(product.id)}
                      />
                      <div className="selection-item-body">
                        <strong>{product.name || 'สินค้าไม่มีชื่อ'}</strong>
                        <span className="muted small">
                          {product.code || 'ไม่มีรหัส'}
                          {product.category ? ` • ${product.category}` : ''}
                          {product.subCategory ? ` / ${product.subCategory}` : ''}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              )}

              <div className="form-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setReviewOpen(false)}>
                  ปิด
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setReviewOpen(false)}>
                  ยืนยันการเลือก
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
