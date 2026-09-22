import { useMemo, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'

function readFilesAsDataUrls(files) {
  return Promise.all(
    Array.from(files || []).map(
      (file) =>
        new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result || ''))
          reader.onerror = () => reject(new Error(`อ่านไฟล์ ${file.name} ไม่สำเร็จ`))
          reader.readAsDataURL(file)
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

  const handleApply = async () => {
    if (!selectedFiles.length) {
      setMessage('กรุณาเลือกไฟล์รูปภาพก่อน')
      return
    }
    if (matchedProducts.length === 0) {
      setMessage('ไม่มีสินค้าที่ตรงกับหมวดหมู่ที่เลือก')
      return
    }

    setBusy(true)
    setMessage('กำลังเชื่อมโยงรูปภาพ...')
    try {
      const dataUrls = await readFilesAsDataUrls(selectedFiles)
      const updates = matchedProducts.map((product) => {
        const existing = Array.isArray(product.images) ? product.images.filter(Boolean) : []
        const unique = [...existing, ...dataUrls].filter((value, index, array) => array.indexOf(value) === index)
        return updateDoc(doc(db, 'products', product.id), {
          images: unique,
          image: unique[0] || product.image || null,
          updatedAt: new Date()
        })
      })

      await Promise.all(updates)
      setMessage(`เพิ่มรูปภาพให้กับ ${matchedProducts.length} รายการเรียบร้อยแล้ว`)
      setSelectedFiles([])
    } catch (error) {
      setMessage(`เพิ่มรูปภาพไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
      <div className="flex items-center justify-between gap-3 mb-2">
        <h3 className="text-lg font-bold text-slate-800">🖼️ จัดการรูปภาพสินค้าแบบหลายรายการ</h3>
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

              <label className="field">
                <span>เลือกไฟล์รูปภาพหลายรายการ (มากกว่า 100 ได้)</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(event) => setSelectedFiles(Array.from(event.target.files || []))}
                />
              </label>

              <p className="muted small">
                {matchedProducts.length} รายการจะได้รับรูปภาพจากกลุ่มที่เลือก
              </p>

              {selectedFiles.length > 0 && (
                <div className="image-batch-preview">
                  {selectedFiles.slice(0, 8).map((file) => (
                    <div key={`${file.name}-${file.lastModified}`} className="image-batch-thumb">
                      {file.type.startsWith('image/') ? file.name : 'ไฟล์'}
                    </div>
                  ))}
                </div>
              )}

              {message && <p className="muted small">{message}</p>}

              <div className="form-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setIsOpen(false)}>ปิด</button>
                <button type="button" className="btn btn-primary" onClick={handleApply} disabled={busy || selectedFiles.length === 0}>
                  {busy ? 'กำลังบันทึก...' : 'เพิ่มรูปภาพให้สินค้าที่ตรงเงื่อนไข'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
