import { useEffect, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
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

export default function ActivityLogPage() {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)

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

  return (
    <div className="stack">
      <p className="muted small">ประวัติการทำรายการของพนักงานทุกคน (200 รายการล่าสุด) — เห็นได้เฉพาะแอดมิน</p>
      {loading && <p className="muted small">กำลังโหลด...</p>}
      {!loading && logs.length === 0 && <p className="muted small">ยังไม่มีประวัติกิจกรรม</p>}
      <div className="log-list">
        {logs.map((l) => (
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
}
