import { useEffect, useRef, useState } from 'react'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc
} from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'

const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว' }

export default function StaffManager() {
  const { profile } = useAuth()
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ name: '', pin: '', role: 'editor' })
  const [editingPin, setEditingPin] = useState(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [expandedPin, setExpandedPin] = useState(null)
  const staffListRef = useRef(null)

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (staffListRef.current && !staffListRef.current.contains(event.target)) setExpandedPin(null)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const q = query(collection(db, 'staff'), orderBy('createdAt', 'desc'))
      const snap = await getDocs(q)
      setStaff(snap.docs.map((d) => ({ pin: d.id, ...d.data() })))
    } catch (e) {
      setErr('โหลดรายชื่อพนักงานไม่สำเร็จ: ' + e.message)
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  const resetForm = () => {
    setForm({ name: '', pin: '', role: 'editor' })
    setEditingPin(null)
    setErr('')
  }

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    if (!/^\d{4,6}$/.test(form.pin)) {
      setErr('PIN ต้องเป็นตัวเลข 4-6 หลัก')
      return
    }
    setSaving(true)
    try {
      const pinChanged = editingPin && editingPin !== form.pin

      if (!editingPin || pinChanged) {
        const dup = await getDoc(doc(db, 'staff', form.pin))
        if (dup.exists()) {
          setErr('PIN นี้ถูกใช้งานอยู่แล้ว กรุณาใช้ PIN อื่น')
          setSaving(false)
          return
        }
      }

      if (pinChanged) {
        // PIN คือ document id เอง ถ้าเปลี่ยน PIN ต้องสร้างเอกสารใหม่แล้วลบของเดิม
        await setDoc(doc(db, 'staff', form.pin), {
          name: form.name,
          role: form.role,
          active: true,
          createdAt: serverTimestamp()
        })
        await deleteDoc(doc(db, 'staff', editingPin))
        await logActivity({
          action: 'staff_update',
          entityType: 'staff',
          entityName: form.name || form.pin,
          profile,
          details: `เปลี่ยน PIN เป็น ${form.pin}, สิทธิ์ ${ROLE_LABEL[form.role]}`
        })
      } else if (editingPin) {
        await updateDoc(doc(db, 'staff', editingPin), { name: form.name, role: form.role })
        await logActivity({
          action: 'staff_update',
          entityType: 'staff',
          entityName: form.name || form.pin,
          profile,
          details: `สิทธิ์ ${ROLE_LABEL[form.role]}`
        })
      } else {
        await setDoc(doc(db, 'staff', form.pin), {
          name: form.name,
          role: form.role,
          active: true,
          createdAt: serverTimestamp()
        })
        await logActivity({
          action: 'staff_create',
          entityType: 'staff',
          entityName: form.name || form.pin,
          profile,
          details: `สิทธิ์ ${ROLE_LABEL[form.role]}, PIN ${form.pin}`
        })
      }
      resetForm()
      await load()
    } catch (e) {
      setErr('บันทึกไม่สำเร็จ: ' + e.message)
    }
    setSaving(false)
  }

  const edit = (s) => {
    setExpandedPin(s.pin)
    setForm({ name: s.name || '', pin: s.pin, role: s.role })
    setEditingPin(s.pin)
    setErr('')
  }

  const toggleActive = async (s) => {
    await updateDoc(doc(db, 'staff', s.pin), { active: !s.active })
    await logActivity({
      action: 'staff_update',
      entityType: 'staff',
      entityName: s.name || s.pin,
      profile,
      details: s.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'
    })
    load()
  }

  const remove = async (s) => {
    if (confirm(`ลบพนักงาน "${s.name || 'ไม่มีชื่อ'}" ใช่หรือไม่?`)) {
      await deleteDoc(doc(db, 'staff', s.pin))
      await logActivity({ action: 'staff_delete', entityType: 'staff', entityName: s.name || s.pin, profile })
      load()
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>จัดการพนักงาน</h2>
      </div>
      <p className="muted small">
        กำหนด PIN และสิทธิ์ให้พนักงาน — เพิ่มได้เฉพาะสิทธิ์ "คนปรับราคา" กับ "ดูอย่างเดียว"
        ส่วนสิทธิ์แอดมิน (คนแรก) ต้องตั้งเองที่ Firestore Console ตามขั้นตอนใน README
      </p>

      <form onSubmit={submit} className="stack form-card">
        <label className="field">
          <span>ชื่อพนักงาน</span>
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="เช่น น้องมิ้น"
          />
        </label>
        <label className="field">
          <span>PIN (4-6 หลัก)</span>
          <input
            value={form.pin}
            onChange={(e) => setForm((f) => ({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
            placeholder="เช่น 1234"
            inputMode="numeric"
          />
        </label>
        <label className="field">
          <span>สิทธิ์การใช้งาน</span>
          <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>
            <option value="editor">คนปรับราคา (เพิ่ม/แก้ไข/ลบสินค้าได้)</option>
            <option value="guest">ดูอย่างเดียว (Guest)</option>
          </select>
        </label>
        {err && <p className="error-text">{err}</p>}
        <div className="form-actions">
          {editingPin && (
            <button type="button" className="btn btn-ghost" onClick={resetForm}>
              ยกเลิก
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'กำลังบันทึก...' : editingPin ? 'บันทึกการแก้ไข' : '+ เพิ่มพนักงาน'}
          </button>
        </div>
      </form>

      {loading && <p className="muted">กำลังโหลด...</p>}

      <div className="product-list staff-list" ref={staffListRef}>
        {staff.map((s) => (
          <div
            key={s.pin}
            className={`product-card staff-card ${s.active ? '' : 'pending'} ${expandedPin === s.pin ? 'staff-card-expanded' : ''}`}
            onClick={() => setExpandedPin((current) => current === s.pin ? null : s.pin)}
          >
            <div className="product-card-head staff-card-head">
              <div>
                <h3>{s.name || '(ไม่มีชื่อ)'}</h3>
                <span className="tag">{ROLE_LABEL[s.role] || s.role}</span>
              </div>
              <div className="head-right">
                <span className={`status-pill ${s.active ? 'ready' : 'pending'}`}>
                  {s.active ? 'ใช้งานอยู่' : 'ปิดใช้งาน'}
                </span>
                <span className="chevron">{expandedPin === s.pin ? '▴' : '▾'}</span>
              </div>
            </div>
            {expandedPin === s.pin && <div className="product-card-body staff-card-actions" onClick={(event) => event.stopPropagation()}>
              <p className="muted small">PIN: {s.pin}</p>
              <div className="form-actions">
                <button className="btn btn-ghost" onClick={() => edit(s)}>
                  แก้ไข
                </button>
                <button className="btn btn-ghost" onClick={() => toggleActive(s)}>
                  {s.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                </button>
                <button className="btn btn-danger" onClick={() => remove(s)}>
                  ลบ
                </button>
              </div>
            </div>}
          </div>
        ))}
        {!loading && staff.length === 0 && <p className="muted small">ยังไม่มีพนักงานในระบบ</p>}
      </div>
    </div>
  )
}
