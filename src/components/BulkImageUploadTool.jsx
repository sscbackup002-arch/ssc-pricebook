import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'
import {
  autoDetectImageCrop,
  canvasToProductDataUrl,
  imageDocumentSize,
  loadImageCanvas,
  renderImageCrop
} from '../utils/image'
import ImageCropEditor from './ImageCropEditor'
import Icon from './Icon'
import { syncPublicProductMirror } from '../utils/publicProductMirror'

const MAX_IMAGES_PER_PRODUCT = 4
const MAX_DOCUMENT_BYTES = 900 * 1024
const PRODUCT_PAGE_SIZE = 50
const fileKey = (file) => `${file.name}-${file.lastModified}-${file.size}`
const normalizeCode = (value) => String(value || '').trim().toLocaleLowerCase()
const imageBaseName = (name) => name.replace(/\.[^.]+$/, '')

function pairedProduct(file, products) {
  const code = normalizeCode(imageBaseName(file.name))
  if (!code) return null
  const matches = products.filter((product) => normalizeCode(product.code) === code)
  return matches.length === 1 ? matches[0] : null
}

function highlightMatch(value, query) {
  const text = String(value || '')
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (!normalizedQuery) return text
  const matchIndex = text.toLocaleLowerCase().indexOf(normalizedQuery)
  if (matchIndex < 0) return text
  return (
    <>
      {text.slice(0, matchIndex)}
      <mark>{text.slice(matchIndex, matchIndex + normalizedQuery.length)}</mark>
      {text.slice(matchIndex + normalizedQuery.length)}
    </>
  )
}

function BulkCategoryPicker({ label, value, options, allLabel, disabled = false, onChange }) {
  const [search, setSearch] = useState('')
  const searchable = options.length > 10
  const filteredOptions = useMemo(() => {
    const query = normalizeCode(search)
    return query
      ? options.filter((option) => normalizeCode(option).includes(query))
      : options
  }, [options, search])

  return (
    <label className="field bulk-category-picker">
      <span>{label}</span>
      {searchable && (
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={`ค้นหา${label}`}
          aria-label={`ค้นหา${label}`}
          enterKeyHint="search"
          disabled={disabled}
        />
      )}
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        <option value="">{allLabel}</option>
        {filteredOptions.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      {searchable && !filteredOptions.length && <span className="muted small">ไม่พบรายการ</span>}
    </label>
  )
}

const BulkProductResult = memo(function BulkProductResult({
  product,
  query,
  selected,
  fileStatus,
  onToggle
}) {
  const statusIcon = fileStatus === 'matched' ? 'check' : fileStatus === 'skipped' ? 'close' : 'info'
  const statusLabel = fileStatus === 'matched'
    ? 'จับคู่แล้ว'
    : fileStatus === 'skipped'
      ? 'ข้าม (ไม่ได้เลือก)'
      : 'ไม่มีไฟล์'
  return (
    <li>
      <label className={`bulk-image-product-result ${selected ? 'is-selected' : ''}`}>
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggle(product.id)}
          aria-label={`เลือก ${product.code || ''}${product.code && product.name ? ' ' : ''}${product.name || 'สินค้า'}`}
        />
        <span className="bulk-image-product-result-copy">
          <span className="bulk-image-product-result-heading">
            {product.code && <strong>{highlightMatch(product.code, query)}</strong>}
            {fileStatus && (
              <span className={`bulk-image-product-result-status is-${fileStatus}`}>
                <Icon name={statusIcon} size={14} />
                {statusLabel}
              </span>
            )}
          </span>
          <span className="bulk-image-product-result-name">{highlightMatch(product.name, query)}</span>
        </span>
      </label>
    </li>
  )
})

export default function BulkImageUploadTool({ categories = [], products = [], embedded = false, onPrimaryAction }) {
  const fileRef = useRef(null)
  const cameraRef = useRef(null)
  const headerCheckboxRef = useRef(null)
  const [isOpen, setIsOpen] = useState(embedded)
  const [mainCategory, setMainCategory] = useState('')
  const [subCategory, setSubCategory] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [selection, setSelection] = useState(null)
  const [resultPage, setResultPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [rawFiles, setRawFiles] = useState([])
  const [preparedImages, setPreparedImages] = useState([])
  const [processingProgress, setProcessingProgress] = useState({ current: 0, total: 0 })
  const [savingProgress, setSavingProgress] = useState({ current: 0, total: 0 })
  const [editImage, setEditImage] = useState(null)

  const mainCategories = useMemo(
    () => Array.from(new Set((categories || []).filter((category) => !category.parentCategory).map((category) => category.name))).filter(Boolean),
    [categories]
  )

  const subCategories = useMemo(() => Array.from(new Set(
    (categories || [])
      .filter((category) => category.parentCategory && category.parentCategory === mainCategory)
      .map((category) => category.name)
  )).filter(Boolean), [categories, mainCategory])

  const categoryProducts = useMemo(() => (products || []).filter((product) => {
    if (mainCategory && product.category !== mainCategory) return false
    if (subCategory && product.subCategory !== subCategory) return false
    return true
  }), [mainCategory, products, subCategory])

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250)
    return () => window.clearTimeout(timeout)
  }, [searchInput])

  const matchedProducts = useMemo(() => {
    const query = normalizeCode(searchQuery)
    if (!query) return categoryProducts
    return categoryProducts.filter((product) =>
      normalizeCode(product.code).includes(query) ||
      normalizeCode(product.name).includes(query)
    )
  }, [categoryProducts, searchQuery])

  const categoryScopeKey = useMemo(
    () => categoryProducts.map((product) => product.id).join('\u001f'),
    [categoryProducts]
  )
  const selectedIds = useMemo(() => (
    selection?.scopeKey === categoryScopeKey
      ? selection.ids
      : new Set(categoryProducts.map((product) => product.id))
  ), [categoryProducts, categoryScopeKey, selection])
  const selectedProducts = useMemo(
    () => categoryProducts.filter((product) => selectedIds.has(product.id)),
    [categoryProducts, selectedIds]
  )
  const categorySelectionCount = selectedProducts.length
  const selectedVisibleCount = matchedProducts.reduce(
    (count, product) => count + Number(selectedIds.has(product.id)),
    0
  )
  const resultPageCount = Math.max(1, Math.ceil(matchedProducts.length / PRODUCT_PAGE_SIZE))
  const paginatedResults = matchedProducts.length > 200
  const pageStart = paginatedResults ? resultPage * PRODUCT_PAGE_SIZE : 0
  const pageProducts = useMemo(
    () => matchedProducts.slice(pageStart, paginatedResults ? pageStart + PRODUCT_PAGE_SIZE : undefined),
    [matchedProducts, pageStart, paginatedResults]
  )
  const allPageSelected = pageProducts.length > 0 && pageProducts.every((product) => selectedIds.has(product.id))
  const somePageSelected = pageProducts.some((product) => selectedIds.has(product.id))

  useEffect(() => {
    setSelection({ scopeKey: categoryScopeKey, ids: new Set(categoryProducts.map((product) => product.id)) })
  }, [categoryScopeKey])

  useEffect(() => {
    setResultPage(0)
  }, [matchedProducts])

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = somePageSelected && !allPageSelected
    }
  }, [allPageSelected, somePageSelected])

  useEffect(() => {
    let active = true
    const previewUrls = []
    const prepareFiles = async () => {
      setPreparedImages([])
      setMessage('')
      setProcessingProgress({ current: 0, total: rawFiles.length })
      const prepared = []

      for (let start = 0; start < rawFiles.length; start += MAX_IMAGES_PER_PRODUCT) {
        const batch = rawFiles.slice(start, start + MAX_IMAGES_PER_PRODUCT)
        const processed = await Promise.all(batch.map(async (file, batchIndex) => {
          let source
          let preview
          try {
            source = await loadImageCanvas(file)
            const crop = autoDetectImageCrop(source)
            preview = renderImageCrop(source, crop)
            const originalPreviewUrl = URL.createObjectURL(file)
            previewUrls.push(originalPreviewUrl)
            return {
              key: `${fileKey(file)}-${start + batchIndex}`,
              file,
              originalPreviewUrl,
              crop,
              dataUrl: canvasToProductDataUrl(preview),
              product: pairedProduct(file, categoryProducts),
              error: ''
            }
          } catch (error) {
            return {
              key: `${fileKey(file)}-${start + batchIndex}`,
              file,
              originalPreviewUrl: '',
              dataUrl: '',
              product: pairedProduct(file, categoryProducts),
              error: error.message || 'จัดรูปไม่สำเร็จ'
            }
          } finally {
            if (source) {
              source.width = 0
              source.height = 0
            }
            if (preview) {
              preview.width = 0
              preview.height = 0
            }
          }
        }))
        if (!active) {
          previewUrls.forEach((url) => URL.revokeObjectURL(url))
          previewUrls.length = 0
          return
        }
        prepared.push(...processed)
        setPreparedImages([...prepared])
        setProcessingProgress({ current: Math.min(start + batch.length, rawFiles.length), total: rawFiles.length })
      }
    }

    if (rawFiles.length) prepareFiles()
    else {
      setPreparedImages([])
      setProcessingProgress({ current: 0, total: 0 })
    }

    return () => {
      active = false
      previewUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [rawFiles, categoryProducts])

  const plan = useMemo(() => selectedProducts.map((product) => {
    const existing = Array.isArray(product.images) && product.images.length
      ? product.images.filter(Boolean)
      : product.image ? [product.image] : []
    const additions = preparedImages
      .filter((image) => image.product?.id === product.id && image.dataUrl)
      .map((image) => image.dataUrl)
    let images = [...existing, ...additions.filter((image) => !existing.includes(image))]
    const chosenCover = preparedImages.find((image) => image.product?.id === product.id && image.makeCover && image.dataUrl)?.dataUrl
    if (chosenCover) images = [chosenCover, ...images.filter((image) => image !== chosenCover)]
    const updated = { ...product, images, image: images[0] || null }
    return {
      product,
      images,
      imageCount: images.length,
      documentBytes: imageDocumentSize(updated)
    }
  }).filter(({ product }) => preparedImages.some((image) => image.product?.id === product.id)), [preparedImages, selectedProducts])

  const planErrors = useMemo(() => plan.flatMap(({ product, imageCount, documentBytes }) => [
    ...(imageCount > MAX_IMAGES_PER_PRODUCT ? [`${product.name}: เกิน ${MAX_IMAGES_PER_PRODUCT} รูปต่อสินค้า`] : []),
    ...(documentBytes > MAX_DOCUMENT_BYTES ? [`${product.name}: ขนาดเอกสารเกิน 900 KB`] : [])
  ]), [plan])

  const unmatchedImages = preparedImages.filter((image) => !image.product)
  const processing = processingProgress.current < processingProgress.total
  const unmatchedList = unmatchedImages.map((image) => image.file.name).join(', ')
  const matchedProductIds = useMemo(
    () => new Set(preparedImages.filter((image) => image.product).map((image) => image.product.id)),
    [preparedImages]
  )
  const selectedMatchedImages = useMemo(
    () => preparedImages.filter((image) => image.product && selectedIds.has(image.product.id)),
    [preparedImages, selectedIds]
  )
  const visibleMatchedImageCount = selectedMatchedImages.length
  const matchedSelectedProductIds = useMemo(
    () => new Set(selectedMatchedImages.map((image) => image.product.id)),
    [selectedMatchedImages]
  )
  const toggleProductSelection = useCallback((productId) => {
    setSelection((current) => {
      const ids = current?.scopeKey === categoryScopeKey
        ? new Set(current.ids)
        : new Set(categoryProducts.map((product) => product.id))
      if (ids.has(productId)) ids.delete(productId)
      else ids.add(productId)
      return { scopeKey: categoryScopeKey, ids }
    })
  }, [categoryProducts, categoryScopeKey])
  const setPageSelection = useCallback((select) => {
    setSelection((current) => {
      const ids = current?.scopeKey === categoryScopeKey
        ? new Set(current.ids)
        : new Set(categoryProducts.map((product) => product.id))
      pageProducts.forEach((product) => {
        if (select) ids.add(product.id)
        else ids.delete(product.id)
      })
      return { scopeKey: categoryScopeKey, ids }
    })
  }, [categoryProducts, categoryScopeKey, pageProducts])
  const selectAllMatching = useCallback(() => {
    setSelection((current) => {
      const ids = current?.scopeKey === categoryScopeKey
        ? new Set(current.ids)
        : new Set(categoryProducts.map((product) => product.id))
      matchedProducts.forEach((product) => ids.add(product.id))
      return { scopeKey: categoryScopeKey, ids }
    })
  }, [categoryProducts, categoryScopeKey, matchedProducts])
  const clearCategorySelection = useCallback(() => {
    setSelection((current) => {
      const ids = current?.scopeKey === categoryScopeKey
        ? new Set(current.ids)
        : new Set(categoryProducts.map((product) => product.id))
      categoryProducts.forEach((product) => ids.delete(product.id))
      return { scopeKey: categoryScopeKey, ids }
    })
  }, [categoryProducts, categoryScopeKey])
  const productResultRows = useMemo(() => pageProducts.map((product) => {
    const fileStatus = rawFiles.length === 0
      ? null
      : matchedProductIds.has(product.id)
        ? selectedIds.has(product.id) ? 'matched' : 'skipped'
        : 'none'
    return (
      <BulkProductResult
        key={product.id}
        product={product}
        query={searchQuery}
        selected={selectedIds.has(product.id)}
        fileStatus={fileStatus}
        onToggle={toggleProductSelection}
      />
    )
  }), [matchedProductIds, pageProducts, rawFiles.length, searchQuery, selectedIds, toggleProductSelection])
  const uploadImageCount = useMemo(() => plan.reduce((count, entry) => {
    const originalImages = Array.isArray(entry.product.images) && entry.product.images.length
      ? entry.product.images.filter(Boolean)
      : entry.product.image ? [entry.product.image] : []
    return count + Math.max(0, entry.images.length - originalImages.length)
  }, 0), [plan])
  const readyProductCount = matchedSelectedProductIds.size
  const submitReason = busy
    ? 'กำลังบันทึก...'
    : processing
      ? 'รอให้จัดรูปภาพเสร็จก่อน'
      : rawFiles.length === 0
        ? 'เลือกไฟล์รูปก่อน'
        : selectedProducts.length === 0
          ? 'ยังไม่ได้เลือกสินค้า'
          : selectedMatchedImages.length === 0
            ? 'ยังไม่มีรูปที่จับคู่กับสินค้าที่เลือก'
            : unmatchedImages.length > 0
              ? `ไฟล์ยังจับคู่ไม่ได้: ${unmatchedList}`
              : planErrors.length > 0
                ? planErrors[0]
                : preparedImages.some((image) => image.error)
                  ? 'มีรูปที่จัดไม่สำเร็จ กรุณาเลือกไฟล์ใหม่'
                  : ''
  const submitDisabled = Boolean(submitReason)

  const handleFiles = (event) => {
    const files = Array.from(event.target.files || [])
    setRawFiles(files)
    setMessage('')
    event.target.value = ''
  }

  const clearFiles = () => {
    setRawFiles([])
    setPreparedImages([])
    setMessage('')
    if (fileRef.current) fileRef.current.value = ''
    if (cameraRef.current) cameraRef.current.value = ''
  }

  const handleApply = async () => {
    if (!preparedImages.length || processing) {
      setMessage('รอจัดรูปภาพให้เสร็จก่อนยืนยัน')
      return
    }
    if (unmatchedImages.length) {
      setMessage(`จับคู่ไฟล์ไม่ได้: ${unmatchedList}`)
      return
    }
    if (!selectedProducts.length) {
      setMessage('ยังไม่มีสินค้าที่เลือกรับรูปภาพ')
      return
    }
    if (!selectedMatchedImages.length) {
      setMessage('ยังไม่มีรูปที่จับคู่กับสินค้าที่เลือก')
      return
    }
    if (planErrors.length) {
      setMessage(planErrors.join(' · '))
      return
    }
    if (preparedImages.some((image) => image.error)) {
      setMessage('มีรูปที่จัดไม่สำเร็จ กรุณาเลือกไฟล์ใหม่')
      return
    }

    setBusy(true)
    setMessage('')
    setSavingProgress({ current: 0, total: plan.length })
    try {
      for (let start = 0; start < plan.length; start += 4) {
        const batch = plan.slice(start, start + 4)
        await Promise.all(batch.map(async ({ product, images }) => {
          const nextProduct = { ...product, images, image: images[0] || null }
          await updateDoc(doc(db, 'products', product.id), {
            images,
            image: nextProduct.image,
            updatedAt: new Date()
          })
          await syncPublicProductMirror(product.id, nextProduct)
        }))
        setSavingProgress({ current: Math.min(start + batch.length, plan.length), total: plan.length })
      }
      setMessage(`อัปโหลด ${uploadImageCount} รูปให้ ${readyProductCount} สินค้าเรียบร้อยแล้ว`)
      setRawFiles([])
      setPreparedImages([])
      if (fileRef.current) fileRef.current.value = ''
    } catch (error) {
      setMessage(`เพิ่มรูปภาพไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleApplyRef = useRef(handleApply)
  handleApplyRef.current = handleApply
  useEffect(() => {
    if (!onPrimaryAction || editImage) return
    onPrimaryAction('images', {
      label: busy ? 'กำลังบันทึก...' : 'ยืนยันอัปโหลดภาพ',
      disabled: submitDisabled,
      description: `เลือก ${categorySelectionCount} · จับคู่ได้ ${visibleMatchedImageCount}`,
      hint: submitDisabled ? submitReason : '',
      onClick: () => handleApplyRef.current()
    })
  }, [onPrimaryAction, editImage, busy, submitDisabled, submitReason, categorySelectionCount, visibleMatchedImageCount])

  const confirmEditedImage = (canvas, crop, makeCover = false) => {
    setPreparedImages((current) => current.map((image) =>
      image.key === editImage.key ? { ...image, crop: null, dataUrl: canvasToProductDataUrl(canvas), error: '', makeCover: makeCover || image.makeCover } : image
    ))
    setEditImage(null)
  }

  const content = (
    <div className="bulk-image-content">
      <div className="field-row">
        <label className="field">
          <span>หมวดหมู่หลัก</span>
          <BulkCategoryPicker
            label="หมวดหมู่หลัก"
            value={mainCategory}
            options={mainCategories}
            allLabel="ทุกหมวดหมู่"
            onChange={(value) => { setMainCategory(value); setSubCategory('') }}
          />
        </label>
        <label className="field">
          <span>หมวดหมู่ย่อย</span>
          <BulkCategoryPicker
            label="หมวดหมู่ย่อย"
            value={subCategory}
            options={subCategories}
            allLabel="ทุกหมวดหมู่ย่อย"
            disabled={!mainCategory}
            onChange={setSubCategory}
          />
        </label>
      </div>

      <form className="bulk-image-search" onSubmit={(event) => {
        event.preventDefault()
        setSearchQuery(searchInput.trim())
      }}>
        <label className="bulk-image-search-field">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="ค้นหารหัสสินค้า หรือชื่อสินค้า..."
            aria-label="ค้นหารหัสสินค้า หรือชื่อสินค้า"
            enterKeyHint="search"
          />
          {searchInput && (
            <button type="button" className="bulk-image-search-clear" onClick={() => {
              setSearchInput('')
              setSearchQuery('')
            }} aria-label="ล้างคำค้นหา">
              ×
            </button>
          )}
        </label>
        <button type="submit" className="btn btn-secondary bulk-image-search-submit" aria-label="ค้นหา">
          <Icon name="search" size={18} />
          <span>ค้นหา</span>
        </button>
      </form>

      <div className="bulk-image-summary">
        <div><span className="summary-label"><span className="bulk-summary-mobile">ตรงเงื่อนไข</span><span className="bulk-summary-desktop">สินค้าที่ตรงเงื่อนไข</span></span><strong>{matchedProducts.length}</strong></div>
        <div><span className="summary-label"><span className="bulk-summary-mobile">ไฟล์รูป</span><span className="bulk-summary-desktop">ไฟล์รูป</span></span><strong>{rawFiles.length}</strong></div>
        <div><span className="summary-label"><span className="bulk-summary-mobile">จับคู่ได้</span><span className="bulk-summary-desktop">รูปที่จับคู่ได้</span></span><strong>{visibleMatchedImageCount}</strong></div>
        <div><span className="summary-label"><span className="bulk-summary-mobile">เลือกแล้ว</span><span className="bulk-summary-desktop">เลือกแล้ว</span></span><strong>{categorySelectionCount}</strong></div>
      </div>

      <div className="bulk-image-file-picker">
        <input
          ref={fileRef}
          className="bulk-image-file-input"
          type="file"
          multiple
          accept="image/*"
          onChange={handleFiles}
          disabled={busy}
          aria-label="เลือกรูปภาพ เลือกได้หลายไฟล์"
        />
        <input
          ref={cameraRef}
          className="bulk-image-file-input"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFiles}
          disabled={busy}
          aria-label="ถ่ายรูปสินค้า"
        />
        <div className="bulk-image-file-buttons">
          <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Icon name="image" size={18} /> เลือกรูปภาพ (เลือกได้หลายไฟล์)
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => cameraRef.current?.click()} disabled={busy}>
            <Icon name="camera" size={18} /> ถ่ายรูป
          </button>
        </div>
        {rawFiles.length > 0 && (
          <div className="bulk-image-file-selection">
            <span>เลือกแล้ว {rawFiles.length} ไฟล์</span>
            <button type="button" className="btn btn-ghost" onClick={clearFiles} disabled={busy} aria-label="ล้างไฟล์ที่เลือก">ล้างไฟล์</button>
          </div>
        )}
      </div>

      {processing && (
        <div className="image-batch-progress" role="status">
          <span>กำลังจัดรูปภาพ {processingProgress.current}/{processingProgress.total}</span>
          <progress max={processingProgress.total} value={processingProgress.current} />
        </div>
      )}

      {matchedProducts.length > 0 ? (
        <>
          <div className="bulk-image-selection-toolbar">
            <label className="bulk-image-select-all">
              <input
                ref={headerCheckboxRef}
                type="checkbox"
                checked={allPageSelected}
                onChange={() => setPageSelection(!allPageSelected)}
                aria-label="เลือกสินค้าทั้งหมดในรายการนี้"
              />
              <span>เลือกแล้ว {selectedVisibleCount} จาก {matchedProducts.length} รายการ</span>
            </label>
            <div className="bulk-image-selection-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setPageSelection(true)} disabled={!pageProducts.length}>
                เลือกทั้งหมดในหน้านี้
              </button>
              <button type="button" className="btn btn-secondary" onClick={clearCategorySelection} disabled={!categorySelectionCount}>
                ยกเลิกการเลือก
              </button>
            </div>
            {matchedProducts.length > 200 && (
              <button type="button" className="btn btn-ghost bulk-image-select-all-matches" onClick={selectAllMatching}>
                เลือกทั้งหมดที่ตรงเงื่อนไข ({matchedProducts.length} รายการ)
              </button>
            )}
          </div>
          {paginatedResults && (
            <div className="bulk-image-pagination" aria-label="แบ่งหน้ารายการสินค้า">
              <button type="button" className="btn btn-secondary" onClick={() => setResultPage((page) => Math.max(0, page - 1))} disabled={resultPage === 0}>ก่อนหน้า</button>
              <span>หน้า {resultPage + 1} จาก {resultPageCount}</span>
              <button type="button" className="btn btn-secondary" onClick={() => setResultPage((page) => Math.min(resultPageCount - 1, page + 1))} disabled={resultPage >= resultPageCount - 1}>ถัดไป</button>
            </div>
          )}
          <ul className="bulk-image-product-results" aria-label="ผลการค้นหาสินค้า">
            {productResultRows}
          </ul>
        </>
      ) : (
        <div className="bulk-image-no-results" role="status">
          <span>{searchQuery
            ? `ไม่พบสินค้าที่ตรงกับ '${searchQuery}'`
            : 'ไม่พบสินค้าที่ตรงกับเงื่อนไขหมวดหมู่'}</span>
          {searchQuery && (
            <button type="button" className="btn btn-secondary" onClick={() => {
              setSearchInput('')
              setSearchQuery('')
            }}>ล้างการค้นหา</button>
          )}
        </div>
      )}

      {busy && (
        <div className="image-batch-progress" role="status">
          <span>กำลังบันทึก {savingProgress.current}/{savingProgress.total}</span>
          <progress max={savingProgress.total} value={savingProgress.current} />
        </div>
      )}

      {preparedImages.length > 0 && (
        <div className="bulk-image-review">
          {preparedImages.map((image) => {
            const productPlan = plan.find((entry) => entry.product.id === image.product?.id)
            const atLimit = Boolean(productPlan && productPlan.imageCount > MAX_IMAGES_PER_PRODUCT)
            const isCover = Boolean(productPlan && productPlan.images[0] === image.dataUrl)
            return (
              <article key={image.key} className={`bulk-image-review-row ${image.error || !image.product || atLimit ? 'has-error' : ''}`}>
                <div className="bulk-image-review-pair">
                  {image.originalPreviewUrl
                    ? <img src={image.originalPreviewUrl} alt={`ก่อนจัด ${image.file.name}`} width="72" height="72" loading="lazy" decoding="async" />
                    : <span className="bulk-image-review-empty"><Icon name="image" /></span>}
                  <span aria-hidden="true">›</span>
                  {image.dataUrl
                    ? <img src={image.dataUrl} alt={`หลังจัด ${image.file.name}`} width="72" height="72" loading="lazy" decoding="async" />
                    : <span className="bulk-image-review-empty"><Icon name="image" /></span>}
                </div>
                <div className="bulk-image-review-details">
                  <strong>{image.file.name}</strong>
                  <span>{image.product
                    ? `${image.product.name}${image.product.code ? ` · ${image.product.code}` : ''}${isCover ? ' · ภาพหลัก' : ''}${selectedIds.has(image.product.id) ? '' : ' · ข้าม (ไม่ได้เลือก)'}`
                    : 'จับคู่สินค้าไม่ได้'}</span>
                  {image.error && <span className="error-text">{image.error}</span>}
                  {atLimit && <span className="error-text">สินค้าเกิน {MAX_IMAGES_PER_PRODUCT} รูป</span>}
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => {
                  setEditImage(image)
                  onPrimaryAction?.('images', null)
                }} disabled={busy || !image.dataUrl}>แก้</button>
              </article>
            )
          })}
        </div>
      )}

      {unmatchedImages.length > 0 && <p className="error-text" role="alert">ไฟล์ที่จับคู่ไม่ได้: {unmatchedList}</p>}
      {planErrors.length > 0 && <p className="error-text" role="alert">{planErrors.join(' · ')}</p>}
      {message && <p className={message.includes('ไม่สำเร็จ') || message.includes('จับคู่') || message.includes('เกิน') ? 'error-text' : 'muted small'} role="status">{message}</p>}

      {!editImage && !onPrimaryAction && (
        <div className="bulk-image-footer">
          <div className="bulk-image-footer-summary">เลือก {categorySelectionCount} · จับคู่ได้ {visibleMatchedImageCount}</div>
          <div className="bulk-image-footer-actions">
            {!embedded && <button type="button" className="btn btn-secondary" onClick={() => setIsOpen(false)}>ปิด</button>}
            <div className="bulk-image-submit-wrap">
              <button
                type="button"
                className="btn btn-primary bulk-image-submit"
                onClick={handleApply}
                disabled={submitDisabled}
              >
                {busy ? 'กำลังบันทึก...' : 'ยืนยันอัปโหลดภาพ'}
              </button>
              {submitDisabled && <span className="bulk-image-submit-reason" role="status">{submitReason}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="bulk-image-tool">
      {!embedded && (
        <div className="bulk-image-header">
          <h3>จัดการรูปภาพสินค้าหลายรายการ</h3>
          <button type="button" className="btn btn-secondary" onClick={() => setIsOpen((value) => !value)}>
            {isOpen ? 'ซ่อน' : 'เปิด'}
          </button>
        </div>
      )}
      {isOpen && content}
      {editImage && (
        <ImageCropEditor
          file={editImage.file}
          initialCrop={editImage.crop}
          title={`จัดภาพ: ${editImage.file.name}`}
          isCover={plan.find((entry) => entry.product.id === editImage.product?.id)?.images[0] === editImage.dataUrl}
          onSetCover={editImage.product ? (canvas) => confirmEditedImage(canvas, null, true) : undefined}
          onCancel={() => setEditImage(null)}
          onConfirm={(canvas, crop) => confirmEditedImage(canvas, crop)}
          onPrimaryAction={onPrimaryAction}
          primaryActionId="images"
          inline
        />
      )}
    </div>
  )
}
