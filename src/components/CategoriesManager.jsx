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

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal-card settings-manager category-manager" role="dialog" aria-modal="true" aria-labelledby="categories-title">
        <div className="page-head settings-manager-head"><div><span className="eyebrow">จัดการข้อมูล</span><h2 id="categories-title">หมวดหมู่สินค้า</h2></div><button className="icon-btn" type="button" onClick={onClose} aria-label="ปิด">✕</button></div>
        <div className="category-layout">
          <aside className="category-mains"><div className="category-section-head"><strong>หมวดหมู่หลัก</strong><button className="btn btn-primary" type="button" onClick={startAddMain}>+ เพิ่ม</button></div>{mainCategories.map((category) => { const id = categoryId(category); const active = id === selectedMain || categoryName(category) === selectedMain; return <button className={`category-main-option ${active ? 'active' : ''}`} type="button" key={id || categoryName(category)} onClick={() => { setSelectedMain(id || categoryName(category)); resetForm() }}>{categoryName(category)}</button> })}{mainCategories.length === 0 && <p className="empty-state">ยังไม่มีหมวดหลัก</p>}</aside>
          <section className="category-subs"><div className="category-section-head"><div><strong>{selectedMainName || 'หมวดย่อย'}</strong><p className="muted small">{selectedMainName ? 'เลือกหมวดหลักเพื่อจัดการหมวดย่อย' : 'กรุณาเลือกหมวดหมู่หลักก่อน'}</p></div>{selectedMainName && <button className="btn btn-primary" type="button" onClick={startAddSub}>+ เพิ่มหมวดย่อย</button>}</div>{selectedMainName && <input className="search-input" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="ค้นหาหมวดย่อย..." />}{formOpen && <div className="settings-form"><input className="search-input" value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder={draftParent ? 'ชื่อหมวดย่อย' : 'ชื่อหมวดหมู่หลัก'} autoFocus />{!editingId && <select className="search-input" value={draftParent} onChange={(event) => setDraftParent(event.target.value)}><option value="">หมวดหมู่หลัก</option>{mainCategories.map((category) => <option key={categoryId(category)} value={categoryName(category)}>{categoryName(category)}</option>)}</select>}<div className="form-actions"><button className="btn btn-primary" type="button" onClick={handleSave} disabled={saving}>{saving ? 'กำลังบันทึก...' : 'บันทึก'}</button><button className="btn btn-ghost" type="button" onClick={resetForm}>ยกเลิก</button></div>{error && <p className="error-text">{error}</p>}</div>}{selectedMainName ? <div className="settings-list">{subCategories.length === 0 ? <p className="empty-state">ยังไม่มีหมวดย่อยในหมวดนี้</p> : subCategories.map((category) => <div className="settings-list-row" key={categoryId(category)}><strong>{categoryName(category)}</strong><div className="row-actions"><button className="btn btn-ghost" type="button" onClick={() => startEdit(category)}>แก้ไข</button><button className="btn btn-danger-soft" type="button" onClick={() => handleDelete(category)}>ลบ</button></div></div>)}</div> : <div className="category-placeholder">เลือกหมวดหมู่หลักทางซ้ายเพื่อดูหมวดย่อย</div>}</section>
        </div>
      </div>
    </div>,
    document.body
  )
}