import { useEffect, useMemo, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { WORK_LOG_TYPES } from './workLog'
import StockExportDialog from './StockExportDialog'

function dateInputValue(date) {
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

function startOfPeriod(period) {
  const now = new Date()
  if (period === 'today') now.setHours(0, 0, 0, 0)
  if (period === 'week') {
    const day = (now.getDay() + 6) % 7
    now.setDate(now.getDate() - day)
    now.setHours(0, 0, 0, 0)
  }
  if (period === 'month') {
    now.setDate(1)
    now.setHours(0, 0, 0, 0)
  }
  return now
}

function logDate(log) {
  if (log.createdAt?.toDate) return log.createdAt.toDate()
  const date = new Date(log.createdAt || 0)
  return Number.isNaN(date.getTime()) ? null : date
}

export default function WorkStatsPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [logs, setLogs] = useState([])
  const [period, setPeriod] = useState('today')
  const [from, setFrom] = useState(dateInputValue(new Date()))
  const [to, setTo] = useState(dateInputValue(new Date()))
  const [selectedStaffPin, setSelectedStaffPin] = useState('')
  const [message, setMessage] = useState('')
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => onSnapshot(
    query(collection(db, 'work_logs'), orderBy('createdAt', 'desc'), limit(500)),
    (snapshot) => setLogs(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    (error) => setMessage(`โหลดสถิติการทำงานไม่สำเร็จ: ${error.message}`)
  ), [])

  const staffOptions = useMemo(
    () => [...new Map(logs.map((log) => [log.staffPin, log.staffName])).entries()]
      .map(([pin, name]) => ({ pin, name }))
      .filter((item) => item.pin),
    [logs]
  )

  const filteredLogs = useMemo(() => {
    const start = period === 'custom'
      ? new Date(`${from}T00:00:00`)
      : startOfPeriod(period)
    const end = period === 'custom'
      ? new Date(`${to}T23:59:59`)
      : new Date()
    return logs.filter((log) => {
      const date = logDate(log)
      if (!date || date < start || date > end) return false
      if (!isAdmin && log.staffPin !== profile?.pin) return false
      if (isAdmin && selectedStaffPin && log.staffPin !== selectedStaffPin) return false
      return true
    })
  }, [from, isAdmin, logs, period, profile?.pin, selectedStaffPin, to])

  const summary = useMemo(() => {
    const result = new Map()
    filteredLogs.forEach((log) => {
      const key = log.staffPin || 'unknown'
      if (!result.has(key)) {
        result.set(key, {
          pin: key,
          name: log.staffName || '-',
          proxyCount: 0,
          totalValue: 0,
          types: Object.fromEntries(Object.keys(WORK_LOG_TYPES).map((type) => [type, { count: 0, quantity: 0, value: 0 }]))
        })
      }
      const row = result.get(key)
      const type = row.types[log.type]
      if (!type) return
      const quantity = (log.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
      const value = Number(log.totalValue ?? log.allocationValue ?? 0) || 0
      type.count += 1
      type.quantity += quantity
      type.value += value
      row.proxyCount += log.proxy ? 1 : 0
      row.totalValue += value
    })
    return [...result.values()]
  }, [filteredLogs])

  const exportRows = summary.flatMap((row) => Object.entries(row.types).map(([type, value]) => [
    row.name,
    row.pin,
    WORK_LOG_TYPES[type],
    value.count,
    value.quantity,
    value.value,
    row.proxyCount
  ]))

  return (
    <section className="stock-section">
      <h3>สรุปสถิติงานพนักงาน</h3>
      <div className="stock-filters">
        <label className="field"><span>ช่วงเวลา</span>
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="today">วันนี้</option>
            <option value="week">สัปดาห์นี้</option>
            <option value="month">เดือนนี้</option>
            <option value="custom">กำหนดเอง</option>
          </select>
        </label>
        {period === 'custom' && (
          <>
            <label className="field"><span>ตั้งแต่วันที่</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
            <label className="field"><span>ถึงวันที่</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          </>
        )}
        {isAdmin && (
          <label className="field"><span>พนักงาน</span>
            <select value={selectedStaffPin} onChange={(event) => setSelectedStaffPin(event.target.value)}>
              <option value="">ทุกคน</option>
              {staffOptions.map((staff) => <option key={staff.pin} value={staff.pin}>{staff.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="stock-summary">
        <div><strong>{filteredLogs.length}</strong><span>งานทั้งหมด</span></div>
        <div><strong>{filteredLogs.filter((log) => log.proxy).length}</strong><span>งานที่ทำแทน</span></div>
        <div><strong>{summary.length}</strong><span>พนักงานที่มีงาน</span></div>
        <div><strong>{filteredLogs.reduce((sum, log) => sum + (Number(log.totalValue ?? log.allocationValue ?? 0) || 0), 0).toLocaleString('th-TH')}</strong><span>มูลค่ารวม</span></div>
      </div>
      <div className="stock-table-wrap">
        <table className="stock-table">
          <thead><tr><th>พนักงาน</th><th>งานขาด</th><th>สั่งซื้อ</th><th>เบิกขึ้นชั้น</th><th>จัด-ส่ง</th><th>ปิดการขาย</th><th>งานแทน</th><th>มูลค่ารวม</th></tr></thead>
          <tbody>
            {summary.map((row) => (
              <tr key={row.pin}>
                <td><strong>{row.name}</strong><small>{row.pin}</small></td>
                {Object.keys(WORK_LOG_TYPES).map((type) => <td key={type}>{row.types[type].count} ครั้ง<br /><small>{row.types[type].quantity} ชิ้น · {row.types[type].value.toLocaleString('th-TH')} บาท</small></td>)}
                <td>{row.proxyCount}</td><td>{row.totalValue.toLocaleString('th-TH')}</td>
              </tr>
            ))}
            {!summary.length && <tr><td colSpan="8" className="stock-empty">ไม่มีข้อมูลในช่วงเวลาที่เลือก</td></tr>}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-secondary" onClick={() => setExportOpen(true)}>ส่งออกสรุปสถิติ A4</button>
      {message && <p className="error-text">{message}</p>}
      <StockExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="สรุปสถิติงานพนักงาน"
        headers={['พนักงาน', 'PIN', 'ประเภทงาน', 'จำนวนครั้ง', 'จำนวนชิ้น', 'มูลค่า', 'งานแทนรวม']}
        rows={exportRows}
        meta={{ date: new Date().toLocaleString('th-TH'), docNo: `${period}-${from}-${to}` }}
        fileBase={`work-stats-${new Date().toISOString().slice(0, 10)}`}
      />
    </section>
  )
}
