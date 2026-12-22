import { useEffect, useState } from 'react'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { WORK_LOG_TYPES } from './workLog'

export default function CommissionSettings() {
  const { profile } = useAuth()
  const [rates, setRates] = useState({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    getDoc(doc(db, 'settings', 'commission_rates')).then((snapshot) => {
      setRates(snapshot.exists() ? snapshot.data().rates || {} : {})
    }).catch((error) => setMessage(`โหลดเรตค่าคอมไม่สำเร็จ: ${error.message}`))
  }, [])

  const save = async (event) => {
    event.preventDefault()
    if (profile?.role !== 'admin') return
    setBusy(true)
    setMessage('')
    try {
      await setDoc(doc(db, 'settings', 'commission_rates'), {
        rates,
        mode: 'placeholder',
        updatedAt: serverTimestamp(),
        updatedByName: profile?.name || ''
      })
      setMessage('บันทึกเรต placeholder แล้ว')
    } catch (error) {
      setMessage(`บันทึกเรตค่าคอมไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section">
      <h3>ตั้งค่าเรตค่าคอมมิชชั่น (placeholder)</h3>
      <p className="muted small">ยังไม่คำนวณค่าคอมจริง ส่วนนี้เก็บเรตสำหรับเชื่อมระบบภายหลัง</p>
      <form className="stock-order-form" onSubmit={save}>
        {Object.entries(WORK_LOG_TYPES).map(([type, label]) => (
          <label className="field" key={type}><span>{label}</span>
            <input
              type="number"
              min="0"
              step="any"
              value={rates[type] ?? ''}
              onChange={(event) => setRates((current) => ({ ...current, [type]: event.target.value === '' ? '' : Number(event.target.value) }))}
              placeholder="0"
            />
          </label>
        ))}
        <button type="submit" className="btn btn-primary" disabled={busy || profile?.role !== 'admin'}>{busy ? 'กำลังบันทึก...' : 'บันทึกเรตค่าคอม'}</button>
      </form>
      {message && <p className="muted small" role="status">{message}</p>}
    </section>
  )
}
