import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { createPortal } from 'react-dom'
import { db } from '../firebase'

export default function UnitsManager({ units = [], onClose }) {
  const [searchTerm, setSearchTerm] = useState('')
  const [draftName, setDraftName] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const safeUnits = Array.isArray(units) ? units : []
  const filteredUnits = safeUnits.filter((unit) => (typeof unit === 'string' ? unit : unit?.name || '').toLowerCase().includes(searchTerm.toLowerCase()))

  useEffect(() => {
    const closeOnEscape = (event) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  const resetForm = () => { setDraftName(''); setEditingId(null); setFormOpen(false); setError('') }
  const startEdit = (unit) => { setEditingId(typeof unit === 'string' ? unit : unit?.id || null); setDraftName(typeof unit === 'string' ? unit : unit?.name || ''); setFormOpen(true); setError('') }

  const handleSave = async () => {
    const name = draftName.trim()
    if (!name) { setError('กรุณากรอกชื่อหน่วยนับ'); return }
    setSaving(true)
    try {
      if (editingId) await updateDoc(doc(db, 'units', editingId), { name, updatedAt: serverTimestamp() })
      else await addDoc(collection(db, 'units'), { name, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      resetForm()
    } catch (saveError) { setError(`บันทึกหน่วยนับไม่สำเร็จ: ${saveError.message}`) } finally { setSaving(false) }
  }

  const handleDelete = async (id) => {
    if (!id || !window.confirm('ต้องการลบหน่วยนับนี้ใช่หรือไม่')) return
    try { await deleteDoc(doc(db, 'units', id)); if (editingId === id) resetForm() }
    catch (deleteError) { setError(`ลบหน่วยนับไม่สำเร็จ: ${deleteError.message}`) }
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal-card settings-manager" role="dialog" aria-modal="true" aria-labelledby="units-title">
        <div className="page-head settings-manager-head"><div><span className="eyebrow">จัดการข้อมูล</span><h2 id="units-title">หน่วยนับ</h2></div><button className="icon-btn" type="button" onClick={onClose} aria-label="ปิด">✕</button></div>
        <div className="settings-toolbar"><input className="search-input" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="ค้นหาหน่วยนับ..." autoFocus /><button className="btn btn-primary" type="button" onClick={() => { resetForm(); setFormOpen(true) }}>+ เพิ่มหน่วย</button></div>
        <p className="muted small">พบ {filteredUnits.length} รายการ</p>
        {formOpen && <div className="settings-form"><div className="field-row"><input className="search-input" value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="ชื่อหน่วยนับ" autoFocus /><button className="btn btn-primary" type="button" onClick={handleSave} disabled={saving}>{saving ? 'กำลังบันทึก...' : 'บันทึก'}</button><button className="btn btn-ghost" type="button" onClick={resetForm}>ยกเลิก</button></div>{error && <p className="error-text">{error}</p>}</div>}
        <div className="settings-list">{filteredUnits.length === 0 ? <p className="empty-state">ไม่พบหน่วยนับ</p> : filteredUnits.map((unit, index) => { const name = typeof unit === 'string' ? unit : unit?.name || 'ไม่มีชื่อ'; const id = typeof unit === 'string' ? unit : unit?.id || index; return <div className="settings-list-row" key={id}><strong>{name}</strong><div className="row-actions"><button className="btn btn-ghost" type="button" onClick={() => startEdit(unit)}>แก้ไข</button><button className="btn btn-danger-soft" type="button" onClick={() => handleDelete(id)}>ลบ</button></div></div> })}</div>
      </div>
    </div>,
    document.body
  )
}