import { useEffect, useMemo, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { createPortal } from 'react-dom'
import { db } from '../firebase'

export default function CategoriesManager({ categories = [], onClose }) {
  const safeCategories = Array.isArray(categories) ? categories : []
  const [selectedMain, setSelectedMain] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [draftName, setDraftName] = useState('')
  const [draftParent, setDraftParent] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const categoryName = (category) => typeof category === 'string' ? category : category?.name || ''
  const categoryId = (category) => typeof category === 'string' ? category : category?.id || ''
  const uniqueByName = (list) => list.filter((category, index, source) => source.findIndex((candidate) => categoryName(candidate) === categoryName(category)) === index)
  const mainCategories = useMemo(() => uniqueByName(safeCategories.filter((category) => !(typeof category !== 'string' && category.parentCategory))), [safeCategories])
  const selectedMainCategory = mainCategories.find((category) => categoryId(category) === selectedMain || categoryName(category) === selectedMain)
  const selectedMainName = selectedMainCategory ? categoryName(selectedMainCategory) : ''
  const subCategories = uniqueByName(safeCategories.filter((category) => {
    if (typeof category === 'string' || !category.parentCategory || !selectedMainName) return false
    const parent = safeCategories.find((candidate) => categoryId(candidate) === category.parentCategory)
    return category.parentCategory === selectedMain || category.parentCategory === selectedMainName || categoryName(parent) === selectedMainName
  }).filter((category) => categoryName(category).toLowerCase().includes(searchTerm.toLowerCase())))

  useEffect(() => {
    const closeOnEscape = (event) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  const resetForm = () => { setDraftName(''); setDraftParent(selectedMainName); setEditingId(null); setFormOpen(false); setError('') }
  const startAddMain = () => { setDraftName(''); setDraftParent(''); setEditingId(null); setFormOpen(true); setError('') }
  const startAddSub = () => { setDraftName(''); setDraftParent(selectedMainName); setEditingId(null); setFormOpen(true); setError('') }
  const startEdit = (category) => { setEditingId(categoryId(category)); setDraftName(categoryName(category)); setDraftParent(category.parentCategory || selectedMainName); setFormOpen(true); setError('') }
  const startEditMain = (category) => { setEditingId(categoryId(category)); setDraftName(categoryName(category)); setDraftParent(''); setFormOpen(true); setError('') }

  const hasSubCategories = (category) => {
    const id = categoryId(category)
    const name = categoryName(category)
    return safeCategories.some((candidate) => {
      if (typeof candidate === 'string' || !candidate.parentCategory) return false
      if (candidate.parentCategory === id || candidate.parentCategory === name) return true
      const parent = safeCategories.find((c) => categoryId(c) === candidate.parentCategory)
      return categoryName(parent) === name
    })
  }

  const handleSave = async () => {
    const name = draftName.trim()
    if (!name) { setError('กรุณากรอกชื่อหมวดหมู่'); return }
    setSaving(true)
    try {
      const payload = { name, parentCategory: draftParent || null, updatedAt: serverTimestamp() }
      if (editingId) await updateDoc(doc(db, 'categories', editingId), payload)
      else await addDoc(collection(db, 'categories'), { ...payload, createdAt: serverTimestamp() })
      resetForm()
    } catch (saveError) { setError(`บันทึกหมวดหมู่ไม่สำเร็จ: ${saveError.message}`) } finally { setSaving(false) }
  }

  const handleDelete = async (category) => {
    const id = categoryId(category)
    if (!id || !window.confirm(`ต้องการลบหมวดหมู่ "${categoryName(category)}" ใช่หรือไม่`)) return
    try { await deleteDoc(doc(db, 'categories', id)); if (editingId === id) resetForm() }
    catch (deleteError) { setError(`ลบหมวดหมู่ไม่สำเร็จ: ${deleteError.message}`) }
  }

  const handleDeleteMain = async (category) => {
    if (hasSubCategories(category)) {
      alert(`ไม่สามารถลบ "${categoryName(category)}" ได้ เนื่องจากยังมีหมวดหมู่ย่อยอยู่ภายใน กรุณาลบหรือย้ายหมวดหมู่ย่อยออกก่อน`)
      return
    }
    const id = categoryId(category)
    if (!id || !window.confirm(`ต้องการลบหมวดหมู่หลัก "${categoryName(category)}" ใช่หรือไม่`)) return
    try {
      await deleteDoc(doc(db, 'categories', id))
      if (selectedMain === id || selectedMain === categoryName(category)) setSelectedMain('')
      if (editingId === id) resetForm()
    } catch (deleteError) { setError(`ลบหมวดหมู่ไม่สำเร็จ: ${deleteError.message}`) }
  }

  const mainIcon = (name) => {
    const first = (name || '').trim().charAt(0) || '#'
    return first.toUpperCase()
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal-card settings-manager category-manager" role="dialog" aria-modal="true" aria-labelledby="categories-title">
        <div className="page-head settings-manager-head">
          <div>
            <span className="eyebrow">จัดการข้อมูล</span>
            <h2 id="categories-title">หมวดหมู่สินค้า</h2>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="ปิด">✕</button>
        </div>

        <div className="category-layout">
          <aside className="category-mains">
            <div className="category-section-head">
              <strong>หมวดหมู่หลัก</strong>
              <button className="btn btn-primary" type="button" onClick={startAddMain}>+ เพิ่ม</button>
            </div>

            {mainCategories.length === 0 ? (
              <p className="empty-state">ยังไม่มีหมวดหลัก</p>
            ) : (
              <div className="category-main-grid">
                {mainCategories.map((category) => {
                  const id = categoryId(category)
                  const name = categoryName(category)
                  const active = id === selectedMain || name === selectedMain
                  return (
                    <div className="category-main-card" key={id || name}>
                      <button
                        className={`category-main-option ${active ? 'active' : ''}`}
                        type="button"
                        onClick={() => {
                          setSelectedMain(id || name)
                          resetForm()
                        }}
                      >
                        <span className="category-main-badge">{mainIcon(name)}</span>
                        <span>{name}</span>
                      </button>
                      <div className="row-actions">
                        <button className="icon-btn" type="button" onClick={() => startEditMain(category)} title="แก้ไขหมวดหมู่หลัก">✎</button>
                        <button className="icon-btn danger" type="button" onClick={() => handleDeleteMain(category)} title="ลบหมวดหมู่หลัก">✕</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          <section className="category-subs">
            <div className="category-section-head category-sub-head">
              <div className="category-sub-title-wrap">
                {selectedMainName && (
                  <button className="btn btn-ghost btn-back" type="button" onClick={() => setSelectedMain('')}>← กลับ</button>
                )}
                <div>
                  <strong>{selectedMainName || 'หมวดย่อย'}</strong>
                  <p className="muted small">
                    {selectedMainName ? 'จัดการหมวดหมู่ย่อยภายใต้หมวดหลักที่เลือก' : 'กรุณาเลือกหมวดหมู่หลักก่อน'}
                  </p>
                </div>
              </div>
              {selectedMainName && <button className="btn btn-primary" type="button" onClick={startAddSub}>+ เพิ่มหมวดย่อย</button>}
            </div>

            {selectedMainName && (
              <>
                <input className="search-input" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="ค้นหาหมวดย่อย..." />
                {formOpen && (
                  <div className="settings-form">
                    <input className="search-input" value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder={draftParent ? 'ชื่อหมวดย่อย' : 'ชื่อหมวดหมู่หลัก'} autoFocus />
                    {!editingId && (
                      <select className="search-input" value={draftParent} onChange={(event) => setDraftParent(event.target.value)}>
                        <option value="">หมวดหมู่หลัก</option>
                        {mainCategories.map((category) => <option key={categoryId(category)} value={categoryName(category)}>{categoryName(category)}</option>)}
                      </select>
                    )}
                    <div className="form-actions">
                      <button className="btn btn-primary" type="button" onClick={handleSave} disabled={saving}>{saving ? 'กำลังบันทึก...' : 'บันทึก'}</button>
                      <button className="btn btn-ghost" type="button" onClick={resetForm}>ยกเลิก</button>
                    </div>
                    {error && <p className="error-text">{error}</p>}
                  </div>
                )}

                <div className="settings-list">
                  {subCategories.length === 0 ? (
                    <p className="empty-state">ยังไม่มีหมวดย่อยในหมวดนี้</p>
                  ) : (
                    subCategories.map((category) => (
                      <div className="settings-list-row" key={categoryId(category)}>
                        <strong>{categoryName(category)}</strong>
                        <div className="row-actions">
                          <button className="btn btn-ghost" type="button" onClick={() => startEdit(category)}>แก้ไข</button>
                          <button className="btn btn-danger-soft" type="button" onClick={() => handleDelete(category)}>ลบ</button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {!selectedMainName && <div className="category-placeholder">เลือกหมวดหมู่หลักทางซ้ายเพื่อดูหมวดย่อย</div>}
          </section>
        </div>
      </div>
    </div>,
    document.body
  )
}