import { useEffect, useMemo, useRef, useState } from 'react'
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'
import { publicProductDocument } from '../utils/publicProductMirror'
import {
  autoDetectImageCrop,
  canvasToProductDataUrl,
  imageDocumentSize,
  loadImageCanvas,
  renderImageCrop
} from '../utils/image'
import ImageCropEditor from './ImageCropEditor'
import Icon from './Icon'

const PRODUCTS_PER_GROUP = 20
const MAX_WRITE_OPERATIONS = 400
const MAX_DOCUMENT_BYTES = 900 * 1024

function productImages(product) {
  if (Array.isArray(product.images) && product.images.length) return product.images.filter(Boolean)
  return product.image ? [product.image] : []
}

function getFitRatio(crop, source) {
  const content = crop.contentRect || crop.sourceRect
  return Math.max(content.width, content.height) / Math.max(source.width, source.height)
}

export default function LegacyImageFitTool({ categories = [], products = [], onPrimaryAction }) {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [category, setCategory] = useState('')
  const [backupReady, setBackupReady] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [records, setRecords] = useState([])
  const [editingImage, setEditingImage] = useState(null)
  const [progress, setProgress] = useState(0)
  const [updatedCount, setUpdatedCount] = useState(0)
  const [skippedCount, setSkippedCount] = useState(0)
  const [issueCount, setIssueCount] = useState(0)
  const [message, setMessage] = useState('')

  const categoryOptions = useMemo(() => [...new Set(
    categories.map((item) => item.name).filter(Boolean)
  )].sort((left, right) => left.localeCompare(right, 'th')), [categories])

  const targets = useMemo(() => products.filter((product) =>
    !product.deletedAt &&
    (!category || product.category === category || product.subCategory === category) &&
    productImages(product).length > 0
  ), [category, products])

  const downloadBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      category: category || null,
      products: targets.map((product) => ({
        id: product.id,
        name: product.name,
        category: product.category || '',
        subCategory: product.subCategory || '',
        image: product.image || null,
        images: productImages(product)
      }))
    }
    const blobUrl = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = `product-image-backup-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    setBackupReady(true)
    setMessage('ไฟล์สำรองพร้อมแล้ว — ดาวน์โหลดก่อนเริ่มประมวลผล')
  }

  const processNextGroup = async () => {
    if (!isAdmin || !backupReady || processing || cursor >= targets.length) return
    setProcessing(true)
    setMessage('')
    const group = targets.slice(cursor, cursor + PRODUCTS_PER_GROUP)
    const nextRecords = []
    try {
      for (const product of group) {
        const originalImages = productImages(product)
        const nextImages = [...originalImages]
        const imageRows = []
        let productError = originalImages.length > 4 ? 'สินค้าเกิน 4 รูป ต้องแก้จำนวนรูปก่อนบันทึก' : ''

        for (let index = 0; index < originalImages.length; index += 1) {
          let source
          let output
          try {
            source = await loadImageCanvas(originalImages[index])
            const crop = autoDetectImageCrop(source)
            const fitRatio = getFitRatio(crop, source)
            if (crop.reason === 'already-full' || (crop.trimmed && fitRatio >= 0.88)) {
              imageRows.push({ index, before: originalImages[index], after: originalImages[index], status: 'skip', error: '' })
              continue
            }
            if (!crop.trimmed) {
              imageRows.push({
                index,
                before: originalImages[index],
                after: originalImages[index],
                status: 'error',
                error: crop.reason === 'too-small' ? 'ตรวจพบวัตถุเล็กกว่า 10% — ตรวจและแก้ด้วยตนเอง' : 'ตรวจขอบภาพไม่ได้ — แก้ภาพด้วยตนเอง'
              })
              continue
            }
            output = renderImageCrop(source, crop)
            const dataUrl = canvasToProductDataUrl(output)
            nextImages[index] = dataUrl
            imageRows.push({ index, before: originalImages[index], after: dataUrl, status: 'ready', error: '' })
          } catch (error) {
            imageRows.push({
              index,
              before: originalImages[index],
              after: originalImages[index],
              status: 'error',
              error: `จัดรูปไม่สำเร็จ: ${error.message}`
            })
          } finally {
            if (source) {
              source.width = 0
              source.height = 0
            }
            if (output) {
              output.width = 0
              output.height = 0
            }
          }
        }

        const changed = imageRows.some((row) => row.status === 'ready')
        const nextProduct = { ...product, images: nextImages, image: nextImages[0] || null }
        if (changed && imageDocumentSize(nextProduct) > MAX_DOCUMENT_BYTES) productError = 'ขนาดเอกสารเกิน 900 KB'
        nextRecords.push({ product, images: nextImages, rows: imageRows, changed, error: productError })
        setProgress(cursor + nextRecords.length)
      }
      setRecords(nextRecords)
      setProgress(Math.min(cursor + group.length, targets.length))
      setMessage(group.length
        ? `พรีวิวชุดนี้พร้อมแล้ว (${cursor + 1}–${cursor + group.length} จาก ${targets.length})`
        : 'ไม่มีรายการให้ประมวลผล')
    } catch (error) {
      setMessage(`ประมวลผลไม่สำเร็จ: ${error.message}`)
    } finally {
      setProcessing(false)
    }
  }

  const updateRecordImage = (recordId, imageIndex, dataUrl, makeCover = false) => {
    setRecords((current) => current.map((record) => {
      if (record.product.id !== recordId) return record
      const images = [...record.images]
      const rows = [...record.rows]
      images[imageIndex] = dataUrl
      rows[imageIndex] = { ...rows[imageIndex], after: dataUrl, status: 'ready', error: '' }
      if (makeCover && imageIndex > 0) {
        const [mainImage] = images.splice(imageIndex, 1)
        images.unshift(mainImage)
        const [mainRow] = rows.splice(imageIndex, 1)
        rows.unshift(mainRow)
      }
      const indexedRows = rows.map((row, index) => ({ ...row, index }))
      const size = imageDocumentSize({ ...record.product, images, image: images[0] || null })
      return {
        ...record,
        images,
        rows: indexedRows,
        changed: true,
        error: record.images.length > 4 ? record.error : size > MAX_DOCUMENT_BYTES ? 'ขนาดเอกสารเกิน 900 KB' : ''
      }
    }))
    setEditingImage(null)
  }

  const saveGroup = async () => {
    if (!isAdmin || saving || processing) return
    const ready = records.filter((record) =>
      record.changed &&
      !record.error &&
      !record.rows.some((row) => row.status === 'error')
    )
    setSaving(true)
    setMessage('')
    try {
      for (let start = 0; start < ready.length; start += Math.floor(MAX_WRITE_OPERATIONS / 2)) {
        const batch = writeBatch(db)
        ready.slice(start, start + Math.floor(MAX_WRITE_OPERATIONS / 2)).forEach((record) => {
          const images = record.images
          const updatedProduct = { ...record.product, images, image: images[0] || null }
          batch.update(doc(db, 'products', record.product.id), {
            images,
            image: updatedProduct.image,
            updatedAt: serverTimestamp()
          })
          if (updatedProduct.shareEnabled) {
            batch.set(doc(db, 'public_products', record.product.id), publicProductDocument(updatedProduct))
          }
        })
        await batch.commit()
      }

      const totalUpdated = updatedCount + ready.length
      const skippedNow = records.reduce((sum, record) => sum + record.rows.filter((row) => row.status === 'skip').length, 0)
      const issuesNow = records.reduce((sum, record) => sum + record.rows.filter((row) => row.status === 'error').length + (record.error ? 1 : 0), 0)
      const totalSkipped = skippedCount + skippedNow
      const totalIssues = issueCount + issuesNow
      setUpdatedCount(totalUpdated)
      setSkippedCount(totalSkipped)
      setIssueCount(totalIssues)
      const nextCursor = Math.min(cursor + records.length, targets.length)
      setCursor(nextCursor)
      setRecords([])

      if (nextCursor >= targets.length) {
        if (totalUpdated) {
          await logActivity({
            action: 'bulk_image_fit',
            entityType: 'product',
            entityName: `${totalUpdated} รายการ`,
            profile,
            details: `จัดรูปเดิมให้พอดีกรอบ · ข้ามรูปพอดีแล้ว ${totalSkipped} รูป · พบปัญหา ${totalIssues} รายการ`
          })
        }
        setMessage(`เสร็จแล้ว · ปรับ ${totalUpdated} รายการจากทั้งหมด ${targets.length}`)
      } else {
        setMessage(`บันทึก ${ready.length} รายการแล้ว · กดเตรียมชุดถัดไป`)
      }
    } catch (error) {
      setMessage(`บันทึกไม่สำเร็จ: ${error.code === 'permission-denied' ? 'ไม่มีสิทธิ์ตาม Firestore rules' : error.message}`)
    } finally {
      setSaving(false)
    }
  }

  const processNextGroupRef = useRef(processNextGroup)
  const saveGroupRef = useRef(saveGroup)
  processNextGroupRef.current = processNextGroup
  saveGroupRef.current = saveGroup

  useEffect(() => {
    if (!onPrimaryAction || editingImage) return
    if (records.length > 0) {
      onPrimaryAction('image-fit', {
        label: saving ? 'กำลังบันทึก...' : 'บันทึกภาพที่พร้อมและไปต่อ',
        disabled: saving || processing,
        onClick: () => saveGroupRef.current()
      })
    } else if (cursor < targets.length) {
      onPrimaryAction('image-fit', {
        label: processing ? 'กำลังจัดรูป...' : 'พรีวิว 20 รายการ',
        disabled: !backupReady || processing || saving,
        onClick: () => processNextGroupRef.current()
      })
    } else {
      onPrimaryAction('image-fit', null)
    }
  }, [onPrimaryAction, editingImage, records.length, cursor, targets.length, backupReady, processing, saving])

  if (!isAdmin) return null

  return (
    <div className="legacy-image-tool">
      <label className="field">
        <span>หมวดหมู่</span>
        <select value={category} onChange={(event) => {
          setCategory(event.target.value)
          setBackupReady(false)
          setCursor(0)
          setProgress(0)
          setUpdatedCount(0)
          setSkippedCount(0)
          setIssueCount(0)
          setRecords([])
          setMessage('')
        }} disabled={processing || saving}>
          <option value="">ทุกหมวดหมู่</option>
          {categoryOptions.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>

      <div className="bulk-image-summary">
        <div><span className="summary-label">สินค้ามีรูป</span><strong>{targets.length}</strong></div>
        <div><span className="summary-label">ประมวลผลแล้ว</span><strong>{progress}/{targets.length}</strong></div>
        <div><span className="summary-label">บันทึกแล้ว</span><strong>{updatedCount}</strong></div>
      </div>

      {!editingImage && <div className={`legacy-image-actions ${!onPrimaryAction && records.length === 0 && cursor < targets.length ? 'has-primary-action' : ''}`}>
        <button type="button" className="btn btn-secondary" onClick={downloadBackup} disabled={!targets.length || processing || saving}>
          <Icon name="download" size={16} /> ดาวน์โหลดสำรอง JSON
        </button>
        {!onPrimaryAction && records.length === 0 && cursor < targets.length && (
          <button type="button" className="btn btn-primary" onClick={processNextGroup} disabled={!backupReady || processing || saving}>
            {processing ? 'กำลังจัดรูป...' : 'พรีวิว 20 รายการ'}
          </button>
        )}
      </div>}

      {(processing || saving) && (
        <div className="image-batch-progress" role="status">
          <span>{processing ? `กำลังประมวลผล ${progress}/${targets.length}` : `กำลังบันทึก ${records.length} รายการ`}</span>
          <progress max={targets.length || 1} value={processing ? progress : cursor} />
        </div>
      )}

      {records.length > 0 && !editingImage && !onPrimaryAction && (
        <div className="legacy-image-records">
          {records.map((record) => (
            <article key={record.product.id} className={`legacy-image-record ${record.error ? 'has-error' : ''}`}>
              <h4>{record.product.name}{record.product.code ? ` · ${record.product.code}` : ''}</h4>
              {record.error && <p className="error-text">{record.error}</p>}
              {record.rows.map((row) => (
                <div key={`${record.product.id}-${row.index}`} className="legacy-image-row">
                  <div className="legacy-image-pair">
                    <img src={row.before} alt={`${record.product.name} ภาพเดิม ${row.index + 1}`} width="72" height="72" loading="lazy" decoding="async" />
                    <span aria-hidden="true">›</span>
                    <img src={row.after} alt={`${record.product.name} ภาพใหม่ ${row.index + 1}`} width="72" height="72" loading="lazy" decoding="async" />
                  </div>
                  <span className={`legacy-image-status legacy-image-status--${row.status}`}>
                    {row.status === 'skip' ? 'พอดีแล้ว' : row.status === 'error' ? row.error : 'พร้อม'}
                  </span>
                  <button type="button" className="btn btn-secondary" onClick={() => {
                    setEditingImage({
                      productId: record.product.id,
                      index: row.index,
                      source: row.before,
                      isCover: row.index === 0
                    })
                    onPrimaryAction?.('image-fit', null)
                  }}>แก้</button>
                </div>
              ))}
            </article>
          ))}
        </div>
      )}

      {message && <p className={message.includes('ไม่สำเร็จ') ? 'error-text' : 'muted small'} role="status">{message}</p>}

      {records.length > 0 && (
        <div className="form-actions">
          <button type="button" className="btn btn-primary" onClick={saveGroup} disabled={saving || processing}>
            {saving ? 'กำลังบันทึก...' : 'บันทึกภาพที่พร้อมและไปต่อ'}
          </button>
        </div>
      )}

      {editingImage && (
        <ImageCropEditor
          file={editingImage.source}
          initialMode="auto"
          isCover={editingImage.isCover}
          onSetCover={editingImage.isCover ? undefined : (canvas) => {
            updateRecordImage(editingImage.productId, editingImage.index, canvasToProductDataUrl(canvas), true)
          }}
          onCancel={() => setEditingImage(null)}
          onConfirm={(canvas) => updateRecordImage(editingImage.productId, editingImage.index, canvasToProductDataUrl(canvas))}
          onPrimaryAction={onPrimaryAction}
          primaryActionId="image-fit"
          inline
        />
      )}
    </div>
  )
}
