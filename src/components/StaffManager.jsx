import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { showToast } from '../utils/toast'
import Icon from './Icon'
import PopupLayer from './PopupLayer'

const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว' }
const ROLE_OPTIONS = [
  { value: 'editor', label: 'คนปรับราคา', description: 'เพิ่มและแก้ไขสินค้า รวมถึงปรับราคาได้' },
  { value: 'guest', label: 'ดูอย่างเดียว', description: 'ดูข้อมูลสินค้าและราคาได้ แต่แก้ไขไม่ได้' }
]
const FILTERS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'editor', label: 'คนปรับราคา' },
  { value: 'guest', label: 'ดูอย่างเดียว' },
  { value: 'inactive', label: 'ปิดใช้งาน' }
]
const PAGE_SIZE = 30

const isActive = (staff) => staff.active !== false

function isWeakPin(pin) {
  if (/^(\d)\1+$/.test(pin) || pin === '1234' || pin === '0000') return true
  const digits = [...pin].map(Number)
  const ascending = digits.every((digit, index) => index === 0 || digit === digits[index - 1] + 1)
  const descending = digits.every((digit, index) => index === 0 || digit === digits[index - 1] - 1)
  return ascending || descending
}

function PopupInput({ label, value, onChange, error, ...props }) {
  return (
    <label className="field staff-field">
      <span>{label}</span>
      <input value={value} onChange={onChange} aria-invalid={Boolean(error)} {...props} />
      {error && <span className="staff-field-error">{error}</span>}
    </label>
  )
}

function RoleSelector({ value, onChange, disabled, disabledReason }) {
  return (
    <div className="staff-role-field">
      <span className="staff-field-label">สิทธิ์การใช้งาน</span>
      {value === 'admin' && <span className="staff-current-admin-role">สิทธิ์ปัจจุบัน: แอดมิน</span>}
      <div className="staff-segmented" role="group" aria-label="สิทธิ์การใช้งาน">
        {ROLE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`staff-segment${value === option.value ? ' selected' : ''}`}
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {disabledReason && <span className="staff-disabled-reason">{disabledReason}</span>}
      {ROLE_OPTIONS.find((option) => option.value === value) && (
        <span className="staff-role-description">{ROLE_OPTIONS.find((option) => option.value === value).description}</span>
      )}
    </div>
  )
}

export default function StaffManager({ onOpenActivityLog }) {
  const { profile } = useAuth()
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [form, setForm] = useState({ name: '', pin: '', role: 'editor', active: true, warehouseAccess: false, canProxy: false })
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [showPin, setShowPin] = useState(false)
  const [dangerOpen, setDangerOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const staffQuery = query(collection(db, 'staff'), orderBy('createdAt', 'desc'))
      const snapshot = await getDocs(staffQuery)
      setStaff(snapshot.docs.map((item) => ({ pin: item.id, ...item.data() })))
    } catch (error) {
      setLoadError(`โหลดรายชื่อพนักงานไม่สำเร็จ: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const activeCount = useMemo(() => staff.filter(isActive).length, [staff])
  const activeAdminCount = useMemo(
    () => staff.filter((item) => item.role === 'admin' && isActive(item)).length,
    [staff]
  )
  const filteredStaff = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('th')
    return staff
      .filter((item) => {
        if (filter === 'inactive' && isActive(item)) return false
        if ((filter === 'editor' || filter === 'guest') && item.role !== filter) return false
        return !keyword || String(item.name || '').toLocaleLowerCase('th').includes(keyword)
      })
      .sort((left, right) => {
        const roleOrder = Number(right.role === 'admin') - Number(left.role === 'admin')
        return roleOrder || String(left.name || '').localeCompare(String(right.name || ''), 'th')
      })
  }, [filter, search, staff])

  const openCreate = () => {
    setForm({ name: '', pin: '', role: 'editor', active: true, warehouseAccess: false, canProxy: false })
    setFormErrors({})
    setShowPin(false)
    setDialog({ type: 'create' })
  }

  const openEdit = (item) => {
    setForm({ name: item.name || '', pin: '', role: item.role, active: isActive(item), warehouseAccess: item.warehouseAccess === true, canProxy: item.canProxy === true })
    setFormErrors({})
    setShowPin(false)
    setDangerOpen(false)
    setDialog({ type: 'edit', staff: item })
  }

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setFormErrors((current) => ({ ...current, [field]: '', general: '' }))
  }

  const isSelf = dialog?.type === 'edit' && dialog.staff.pin === profile?.pin
  const editingIsActiveAdmin = dialog?.type === 'edit' &&
    dialog.staff.role === 'admin' && isActive(dialog.staff)
  const protectsLastAdmin = editingIsActiveAdmin && activeAdminCount <= 1

  const save = async (event) => {
    event.preventDefault()
    const name = form.name.trim()
    const isEditing = dialog?.type === 'edit'
    const selected = isEditing ? dialog.staff : null
    const pinChanged = isEditing && Boolean(form.pin)
    const newPin = form.pin.trim()
    const nextActive = isEditing ? form.active : true
    const errors = {}

    if (!name) errors.name = 'กรุณากรอกชื่อพนักงาน'
    if (!isEditing || pinChanged) {
      if (!/^\d{4,6}$/.test(newPin)) errors.pin = 'PIN ต้องเป็นตัวเลข 4–6 หลัก'
      else if (isWeakPin(newPin)) errors.pin = 'PIN นี้เดาง่ายเกินไป กรุณาเลือกชุดตัวเลขอื่น'
    }
    if (isSelf && (form.role !== selected.role || !form.active)) {
      errors.general = 'ป้องกันการเปลี่ยนสิทธิ์หรือปิดใช้งานบัญชีที่กำลังใช้งาน'
    }
    if (protectsLastAdmin && (form.role !== 'admin' || !nextActive)) {
      errors.general = 'ต้องมีผู้ดูแลระบบที่ใช้งานอยู่อย่างน้อย 1 คน'
    }
    if (Object.values(errors).some(Boolean)) {
      setFormErrors(errors)
      return
    }

    setSaving(true)
    try {
      if (!isEditing || pinChanged) {
        const duplicate = await getDoc(doc(db, 'staff', newPin))
        if (duplicate.exists()) {
          setFormErrors({ pin: 'PIN นี้ถูกใช้งานอยู่แล้ว กรุณาใช้ PIN อื่น' })
          return
        }
      }

      const changes = []
      if (isEditing && selected.role === 'admin' && isActive(selected) &&
          (form.role !== 'admin' || !nextActive)) {
        const currentStaff = await getDocs(collection(db, 'staff'))
        const remainingActiveAdmins = currentStaff.docs.filter((item) =>
          item.id !== selected.pin &&
          item.data().role === 'admin' &&
          item.data().active !== false
        )
        if (remainingActiveAdmins.length === 0) {
          setFormErrors({ general: 'ต้องมีผู้ดูแลระบบที่ใช้งานอยู่อย่างน้อย 1 คน' })
          return
        }
      }

      if (isEditing) {
        if (selected.name !== name) changes.push('เปลี่ยนชื่อ')
        if (selected.role !== form.role) changes.push(`สิทธิ์ ${ROLE_LABEL[form.role] || form.role}`)
        if (isActive(selected) !== nextActive) changes.push(nextActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน')
        if ((selected.warehouseAccess === true) !== form.warehouseAccess) changes.push(form.warehouseAccess ? 'อนุญาตจัดการคลังสินค้า' : 'ยกเลิกสิทธิ์จัดการคลังสินค้า')
        if ((selected.canProxy === true) !== form.canProxy) changes.push(form.canProxy ? 'อนุญาตทำรายการแทนพนักงาน' : 'ยกเลิกสิทธิ์ทำรายการแทนพนักงาน')

        if (pinChanged) {
          await setDoc(doc(db, 'staff', newPin), {
            name,
            role: form.role,
            warehouseAccess: form.warehouseAccess,
            canProxy: form.canProxy,
            active: true,
            createdAt: serverTimestamp()
          })
          await deleteDoc(doc(db, 'staff', selected.pin))
          changes.push(`เปลี่ยน PIN เป็น ${newPin}`)
        } else {
          await updateDoc(doc(db, 'staff', selected.pin), {
            name,
            role: form.role,
            active: nextActive,
            warehouseAccess: form.warehouseAccess,
            canProxy: form.canProxy
          })
        }
        await logActivity({
          action: 'staff_update',
          entityType: 'staff',
          entityName: name || newPin,
          profile,
          details: changes.join(', ') || 'แก้ไขข้อมูล'
        })
      } else {
        await setDoc(doc(db, 'staff', newPin), {
          name,
          role: form.role,
          warehouseAccess: form.warehouseAccess,
          canProxy: form.canProxy,
          active: true,
          createdAt: serverTimestamp()
        })
        await logActivity({
          action: 'staff_create',
          entityType: 'staff',
          entityName: name || newPin,
          profile,
          details: `สิทธิ์ ${ROLE_LABEL[form.role]}, PIN ${newPin}`
        })
      }

      await load()
      setDialog(null)
      showToast(isEditing ? 'บันทึกการแก้ไขพนักงานแล้ว' : 'เพิ่มพนักงานแล้ว', 'success')
    } catch (error) {
      setFormErrors({ general: `บันทึกไม่สำเร็จ: ${error.message}` })
      showToast(`บันทึกข้อมูลพนักงานไม่สำเร็จ: ${error.message}`, 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    const selected = dialog?.staff
    if (!selected) return
    if (selected.pin === profile?.pin) {
      setFormErrors({ general: 'ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้' })
      return
    }

    setSaving(true)
    try {
      if (selected.role === 'admin' && isActive(selected)) {
        const currentStaff = await getDocs(collection(db, 'staff'))
        const remainingActiveAdmins = currentStaff.docs.filter((item) =>
          item.id !== selected.pin &&
          item.data().role === 'admin' &&
          item.data().active !== false
        )
        if (remainingActiveAdmins.length === 0) {
          setFormErrors({ general: 'ต้องมีผู้ดูแลระบบที่ใช้งานอยู่อย่างน้อย 1 คน' })
          return
        }
      }
      await deleteDoc(doc(db, 'staff', selected.pin))
      await logActivity({
        action: 'staff_delete',
        entityType: 'staff',
        entityName: selected.name || selected.pin,
        profile
      })
      setDialog(null)
      setDangerOpen(false)
      showToast('ลบพนักงานแล้ว', 'success')
      await load()
    } catch (error) {
      setFormErrors({ general: `ลบพนักงานไม่สำเร็จ: ${error.message}` })
      showToast(`ลบพนักงานไม่สำเร็จ: ${error.message}`, 'error')
    } finally {
      setSaving(false)
    }
  }

  const closeDetail = () => {
    setDialog(null)
    setFormErrors({})
    setDangerOpen(false)
  }

  const selectedStaff = dialog?.type === 'edit' ? dialog.staff : null

  return (
    <>
      <div className="account-admin-links">
        <button type="button" className="settings-row account-admin-row" onClick={() => setListOpen(true)}>
          <span className="settings-row-copy">
            <span className="settings-row-title">จัดการพนักงาน</span>
            <span className="settings-row-subtitle">{staff.length} คน · ใช้งานอยู่ {activeCount}</span>
          </span>
          <Icon name="chevron-right" size={18} className="settings-row-chevron" />
        </button>
        <button type="button" className="settings-row account-admin-row" onClick={onOpenActivityLog}>
          <span className="settings-row-copy">
            <span className="settings-row-title">ประวัติกิจกรรม</span>
            <span className="settings-row-subtitle">ตรวจสอบการเพิ่ม แก้ไข และลบข้อมูล</span>
          </span>
          <Icon name="chevron-right" size={18} className="settings-row-chevron" />
        </button>
      </div>

      {listOpen && (
        <PopupLayer
          title="จัดการพนักงาน"
          description={`${staff.length} คน · ใช้งานอยู่ ${activeCount}`}
          onClose={() => setListOpen(false)}
          className="staff-popup"
          headerContent={(
            <div className="staff-list-controls">
              <label className="staff-search">
                <Icon name="search" size={18} />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setVisibleCount(PAGE_SIZE)
                  }}
                  placeholder="ค้นหาชื่อพนักงาน"
                  aria-label="ค้นหาชื่อพนักงาน"
                />
              </label>
              <div className="staff-filter-line">
                <div className="staff-filter-chips" role="group" aria-label="กรองพนักงาน">
                  {FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      className={`staff-filter-chip${filter === item.value ? ' selected' : ''}`}
                      aria-pressed={filter === item.value}
                      onClick={() => {
                        setFilter(item.value)
                        setVisibleCount(PAGE_SIZE)
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="icon-btn staff-info-button"
                  aria-label="ข้อมูล PIN และสิทธิ์"
                  title="ข้อมูล PIN และสิทธิ์"
                  onClick={() => setDialog({ type: 'info' })}
                >
                  <Icon name="info" />
                </button>
              </div>
            </div>
          )}
          footer={(
            <button type="button" className="btn btn-primary staff-add-button" onClick={openCreate}>
              <Icon name="plus" size={18} />
              เพิ่มพนักงาน
            </button>
          )}
        >
          {loadError && <p className="staff-inline-error" role="alert">{loadError}</p>}
          {loading && <p className="muted small">กำลังโหลดรายชื่อพนักงาน...</p>}
          {!loading && loadError && (
            <button type="button" className="btn btn-secondary staff-retry-button" onClick={load}>
              ลองโหลดอีกครั้ง
            </button>
          )}
          {!loading && filteredStaff.length === 0 && (
            <p className="staff-empty">{search || filter !== 'all' ? 'ไม่พบพนักงานตามเงื่อนไขที่เลือก' : 'ยังไม่มีพนักงานในระบบ'}</p>
          )}
          <div className="staff-list">
            {filteredStaff.slice(0, visibleCount).map((item) => {
              const ownAccount = item.pin === profile?.pin
              return (
                <button key={item.pin} type="button" className="staff-row" onClick={() => openEdit(item)}>
                  <span className="staff-avatar" aria-hidden="true">{(item.name || '?').trim().charAt(0).toLocaleUpperCase('th')}</span>
                  <span className="staff-row-name">{item.name || '(ไม่มีชื่อ)'}{ownAccount ? ' (คุณ)' : ''}</span>
                  <span className={`staff-role-chip staff-role-${item.role}`}>{ROLE_LABEL[item.role] || item.role}</span>
                  {item.warehouseAccess === true && <span className="staff-role-chip">จัดการคลัง</span>}
                  <span className={`staff-status-dot${isActive(item) ? ' active' : ''}`} aria-label={isActive(item) ? 'ใช้งานอยู่' : 'ปิดใช้งาน'} />
                  {!isActive(item) && <span className="staff-inactive-label">ปิดใช้งาน</span>}
                  <Icon name="chevron-right" size={18} className="staff-row-chevron" />
                </button>
              )
            })}
          </div>
          {filteredStaff.length > visibleCount && (
            <button type="button" className="btn btn-secondary staff-show-more" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
              แสดงเพิ่ม ({filteredStaff.length - visibleCount})
            </button>
          )}
        </PopupLayer>
      )}

      {(dialog?.type === 'create' || dialog?.type === 'edit') && (
        <PopupLayer
          title={dialog.type === 'create' ? 'เพิ่มพนักงาน' : 'แก้ไขพนักงาน'}
          description={dialog.type === 'create' ? 'เพิ่มบัญชีสำหรับเข้าใช้งานด้วย PIN' : `แก้ไขข้อมูล ${selectedStaff?.name || 'พนักงาน'}`}
          onClose={closeDetail}
          className="staff-form-popup"
          footer={(
            <button
              type="submit"
              form="staff-form"
              className={`btn btn-primary staff-save-button${saving ? ' btn-loading' : ''}`}
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? 'กำลังบันทึก...' : dialog.type === 'create' ? 'เพิ่มพนักงาน' : 'บันทึกการแก้ไข'}
            </button>
          )}
        >
          <form id="staff-form" className="staff-form" onSubmit={save} noValidate>
            <PopupInput
              label="ชื่อพนักงาน"
              value={form.name}
              onChange={(event) => updateForm('name', event.target.value)}
              error={formErrors.name}
              placeholder="เช่น น้องมิ้น"
              autoComplete="off"
            />

            <div className="staff-pin-field">
              <PopupInput
                label={dialog.type === 'create' ? 'PIN' : 'PIN ใหม่'}
                value={form.pin}
                onChange={(event) => updateForm('pin', event.target.value.replace(/\D/g, '').slice(0, 6))}
                error={formErrors.pin}
                placeholder={dialog.type === 'create' ? 'PIN 4–6 หลัก' : 'เว้นว่างหากไม่เปลี่ยน PIN'}
                inputMode="numeric"
                autoComplete="new-password"
                type={showPin ? 'text' : 'password'}
                maxLength={6}
                required={dialog.type === 'create'}
                aria-describedby="staff-pin-hint"
              />
              <button type="button" className="btn btn-secondary staff-pin-toggle" onClick={() => setShowPin((visible) => !visible)}>
                {showPin ? 'ซ่อน' : 'แสดง'}
              </button>
              <span id="staff-pin-hint" className="staff-pin-hint">แนะนำ PIN 6 หลักที่จำได้และเดายาก</span>
            </div>

            <RoleSelector
              value={form.role}
              onChange={(role) => updateForm('role', role)}
              disabled={Boolean(isSelf || protectsLastAdmin)}
              disabledReason={isSelf ? 'เปลี่ยนสิทธิ์บัญชีที่กำลังใช้งานไม่ได้' : protectsLastAdmin ? 'ต้องเหลือผู้ดูแลระบบที่ใช้งานอยู่อย่างน้อย 1 คน' : ''}
            />

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={form.warehouseAccess}
                onChange={(event) => updateForm('warehouseAccess', event.target.checked)}
              />
              <span>อนุญาตให้จัดการคลังสินค้าและบันทึกรายการแทนพนักงาน</span>
            </label>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={form.canProxy}
                onChange={(event) => updateForm('canProxy', event.target.checked)}
              />
              <span>อนุญาตทำรายการแทนพนักงานคนอื่นและบันทึกเครดิตให้ผู้ทำจริง</span>
            </label>

            {dialog.type === 'edit' && (
              <>
                <div className="staff-switch-field">
                  <div className="staff-switch-copy">
                    <strong>ใช้งานอยู่</strong>
                    <span>{form.active ? 'บัญชีนี้เข้าสู่ระบบได้' : 'บัญชีนี้เข้าสู่ระบบไม่ได้'}</span>
                  </div>
                  <button
                    type="button"
                    className={`staff-switch${form.active ? ' on' : ''}`}
                    role="switch"
                    aria-checked={form.active}
                    aria-label="ใช้งานอยู่"
                    disabled={Boolean(isSelf || protectsLastAdmin)}
                    onClick={() => updateForm('active', !form.active)}
                  >
                    <span />
                  </button>
                </div>
                {(isSelf || protectsLastAdmin) && (
                  <span className="staff-disabled-reason">
                    {isSelf ? 'ไม่สามารถปิดใช้งานบัญชีที่กำลังใช้จัดการพนักงานได้' : 'ไม่สามารถปิดใช้งานผู้ดูแลระบบคนสุดท้ายได้'}
                  </span>
                )}
                {selectedStaff.role === 'admin' && (
                  <p className="staff-admin-role-note">สิทธิ์แอดมินกำหนดผ่าน Firestore Console และไม่สามารถเพิ่มจากฟอร์มนี้ได้</p>
                )}
                <section className="staff-danger-zone">
                  <button type="button" className="staff-danger-toggle" aria-expanded={dangerOpen} onClick={() => setDangerOpen((open) => !open)}>
                    <span>โซนอันตราย</span>
                    <span>{dangerOpen ? '−' : '+'}</span>
                  </button>
                  {dangerOpen && (
                    <div className="staff-danger-content">
                      <p>ลบบัญชีพนักงานนี้ออกจากระบบอย่างถาวร</p>
                      <button
                        type="button"
                        className="btn btn-danger-soft"
                        disabled={Boolean(isSelf || protectsLastAdmin)}
                        onClick={() => {
                          setFormErrors({})
                          setDialog({ type: 'delete', staff: selectedStaff })
                        }}
                      >
                        <Icon name="delete" size={17} />
                        ลบพนักงาน
                      </button>
                      {(isSelf || protectsLastAdmin) && (
                        <span className="staff-disabled-reason">
                          {isSelf ? 'ไม่สามารถลบบัญชีที่กำลังใช้งานได้' : 'ไม่สามารถลบผู้ดูแลระบบคนสุดท้ายได้'}
                        </span>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}
            {formErrors.general && <p className="staff-inline-error" role="alert">{formErrors.general}</p>}
          </form>
        </PopupLayer>
      )}

      {dialog?.type === 'delete' && (
        <PopupLayer
          title="ยืนยันการลบพนักงาน"
          description="การลบนี้ไม่สามารถย้อนกลับได้"
          onClose={() => setDialog({ type: 'edit', staff: dialog.staff })}
          className="staff-confirm-popup"
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDialog({ type: 'edit', staff: dialog.staff })} disabled={saving}>ยกเลิก</button>
              <button
                type="button"
                className={`btn btn-danger${saving ? ' btn-loading' : ''}`}
                onClick={remove}
                disabled={saving}
                aria-busy={saving}
              >
                {saving ? 'กำลังลบ...' : 'ยืนยันลบ'}
              </button>
            </>
          )}
        >
          <p className="staff-confirm-copy">ต้องการลบบัญชีของ <strong>{dialog.staff.name || '(ไม่มีชื่อ)'}</strong> ใช่หรือไม่?</p>
          {formErrors.general && <p className="staff-inline-error" role="alert">{formErrors.general}</p>}
        </PopupLayer>
      )}

      {dialog?.type === 'info' && (
        <PopupLayer
          title="ข้อมูล PIN และสิทธิ์"
          description="ข้อควรรู้ก่อนจัดการบัญชีพนักงาน"
          onClose={() => setDialog(null)}
          className="staff-info-popup"
        >
          <ul className="staff-info-list">
            <li>พนักงานเข้าสู่ระบบด้วย PIN 4–6 หลัก แนะนำให้ตั้ง 6 หลักและหลีกเลี่ยงเลขที่เดาง่าย</li>
            <li>คนปรับราคาแก้ไขข้อมูลสินค้าได้ ส่วนดูอย่างเดียวใช้ดูข้อมูลโดยไม่แก้ไข</li>
            <li>การกำหนดสิทธิ์แอดมินทำผ่าน Firestore Console เท่านั้น</li>
            <li>เมื่อปิดใช้งานพนักงาน ระบบจะปฏิเสธการเข้าสู่ระบบและตรวจ session อีกครั้งเมื่อ session มีการเปลี่ยนแปลง</li>
          </ul>
        </PopupLayer>
      )}
    </>
  )
}
