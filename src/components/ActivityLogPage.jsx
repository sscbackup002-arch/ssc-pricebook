import { useEffect, useMemo, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { createPortal } from 'react-dom'
import { db } from '../firebase'

const ACTION_LABEL = {
  create: 'เพิ่ม',
  update: 'แก้ไข',
  delete: 'ลบ (ย้ายไปถังขยะ)',
  restore: 'กู้คืน',
  purge: 'ลบถาวร',
  duplicate: 'ทำสำเนา',
  stock_change: 'ปรับสต็อก',
  bulk_price: 'ปรับราคายกแผง',
  bulk_category: 'กำหนดหมวดหมู่หลายรายการ',
  staff_create: 'เพิ่มพนักงาน',
  staff_update: 'แก้ไขพนักงาน',
  staff_delete: 'ลบพนักงาน',
  backup_restore: 'กู้คืนข้อมูลจากไฟล์สำรอง'
}

const ENTITY_LABEL = { product: 'สินค้า', staff: 'พนักงาน', system: 'ระบบ' }
const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว' }

export default function ActivityLogPage({ onClose } = {}) {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [dateFilter, setDateFilter] = useState('')
  const [userFilter, setUserFilter] = useState('all')

  useEffect(() => {
    const q = query(collection(db, 'activity_log'), orderBy('at', 'desc'), limit(200))
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoading(false)
      },
      () => setLoading(false)
    )
    return unsub
  }, [])

  const uniqueUsers = useMemo(() => [...new Set(logs.map((log) => log.byName).filter(Boolean))], [logs])

  const filteredLogs = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return logs.filter((log) => {
      const actionText = (ACTION_LABEL[log.action] || log.action || '').toLowerCase()
      const entityText = (ENTITY_LABEL[log.entityType] || log.entityType || '').toLowerCase()
      const byName = (log.byName || '').toLowerCase()
      const details = (log.details || '').toLowerCase()
      const entityName = (log.entityName || '').toLowerCase()
      const createdAt = log.at?.toDate ? log.at.toDate() : new Date(log.at || 0)
      const dateValue = Number.isNaN(createdAt.getTime()) ? '' : createdAt.toISOString().slice(0, 10)

      const matchesSearch = !keyword || [actionText, entityText, byName, entityName, details].some((value) => value.includes(keyword))
      const matchesType = typeFilter === 'all' || log.action === typeFilter
      const matchesDate = !dateFilter || dateValue === dateFilter
      const matchesUser = userFilter === 'all' || log.byName === userFilter

      return matchesSearch && matchesType && matchesDate && matchesUser
    })
  }, [logs, search, typeFilter, dateFilter, userFilter])

  const body = (
    <div className="stack activity-log-panel">
      <div className="page-head activity-log-head">
        <div>
          <span className="eyebrow">ประวัติการทำงาน</span>
          <h2 id="activity-log-title">ประวัติกิจกรรม</h2>
        </div>
        {onClose && (
          <button type="button" className="icon-btn" onClick={onClose} aria-label="ปิด">✕</button>
        )}
      </div>
      <p className="muted small">ติดตามการทำงานของระบบและผู้ใช้งานทั้งหมด (200 รายการล่าสุด)</p>
      <div className="history-filter-row activity-log-filters">
        <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ค้นหารายชื่อ / ประเภท / รายละเอียด" />
        <select className="search-input" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
          <option value="all">ทุกประเภทการแก้ไข</option>
          {Object.entries(ACTION_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <input className="search-input" type="date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} />
        <select className="search-input" value={userFilter} onChange={(event) => setUserFilter(event.target.value)}>
          <option value="all">ทุกผู้ใช้งาน</option>
          {uniqueUsers.map((user) => <option key={user} value={user}>{user}</option>)}
        </select>
      </div>
      {loading && <p className="muted small">กำลังโหลด...</p>}
      {!loading && filteredLogs.length === 0 && <p className="muted small">ไม่พบประวัติกิจกรรมตามเงื่อนไขที่เลือก</p>}
      <div className="log-list">
        {filteredLogs.map((l) => (
          <div key={l.id} className="log-item">
            <div className="log-item-head">
              <span>
                <strong>{ACTION_LABEL[l.action] || l.action}</strong>
                {l.entityType && ` ${ENTITY_LABEL[l.entityType] || l.entityType}`}
                {l.entityName && `: ${l.entityName}`}
              </span>
              <span className="muted small">{l.at?.toDate ? l.at.toDate().toLocaleString('th-TH') : ''}</span>
            </div>
            <p className="muted small">
              โดย {l.byName || 'ไม่ทราบชื่อ'} ({ROLE_LABEL[l.byRole] || l.byRole})
              {l.details && ` · ${l.details}`}
            </p>
          </div>
        ))}
      </div>
    </div>
  )

  if (onClose) {
    return createPortal(
      <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
        <div className="modal-card settings-manager activity-log-modal" role="dialog" aria-modal="true" aria-labelledby="activity-log-title">
          {body}
        </div>
      </div>,
      document.body
    )
  }

  return body
}
