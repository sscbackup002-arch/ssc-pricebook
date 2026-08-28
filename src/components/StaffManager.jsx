import { useEffect, useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import { functions } from '../firebase'

const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว' }
const call = httpsCallable(functions, 'manageStaff')

export default function StaffManager() {
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ name: '', pin: '', role: 'editor' })
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const res = await call({ action: 'list' })
      setStaff(res.data.staff)
    } catch (e) {
      setErr(e.message)
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  const resetForm = () => {
    setForm({ name: '', pin: '', role: 'editor' })
    setEditingId(null)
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
      if (editingId) {
        await call({ action: 'update', staffId: editingId, name: form.name, pin: form.pin, role: form.role })
      } else {
        await call({ action: 'create', name: form.name, pin: form.pin, role: form.role })
      }
      resetForm()
      await load()
    } catch (e) {
      setErr(e.message)
    }
    setSaving(false)
  }

  const edit = (s) => {
    setForm({ name: s.name || '', pin: s.pin || '', role: s.role })
    setEditingId(s.id)
    setErr('')
  }

  const toggleActive = async (s) => {
    await call({ action: 'update', staffId: s.id, active: !s.active })
    load()
  }

  const remove = async (s) => {
    if (confirm(`ลบพนักงาน "${s.name || 'ไม่มีชื่อ'}" ใช่หรือไม่?`)) {
      await call({ action: 'delete', staffId: s.id })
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
          {editingId && (
            <button type="button" className="btn btn-ghost" onClick={resetForm}>
              ยกเลิก
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'กำลังบันทึก...' : editingId ? 'บันทึกการแก้ไข' : '+ เพิ่มพนักงาน'}
          </button>
        </div>
      </form>

      {loading && <p className="muted">กำลังโหลด...</p>}

      <div className="product-list">
        {staff.map((s) => (
          <div key={s.id} className={`product-card ${s.active ? '' : 'pending'}`}>
            <div className="product-card-head" style={{ cursor: 'default' }}>
              <div>
                <h3>{s.name || '(ไม่มีชื่อ)'}</h3>
                <span className="tag">{ROLE_LABEL[s.role] || s.role}</span>
              </div>
              <div className="head-right">
                <span className={`status-pill ${s.active ? 'ready' : 'pending'}`}>
                  {s.active ? `PIN: ${s.pin}` : 'ปิดใช้งาน'}
                </span>
              </div>
            </div>
            <div className="product-card-body">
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
            </div>
          </div>
        ))}
        {!loading && staff.length === 0 && <p className="muted small">ยังไม่มีพนักงานในระบบ</p>}
      </div>
    </div>
  )
}
