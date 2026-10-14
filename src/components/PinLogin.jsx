import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { showToast } from '../utils/toast'
import BrandMark from './BrandMark'

const MAX_PIN = 6
const MIN_PIN = 4

export default function PinLogin() {
  const { loginWithPin, error } = useAuth()
  const [pin, setPin] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (error) showToast(error, 'error', 3000)
  }, [error])

  const press = (digit) => {
    if (loading || pin.length >= MAX_PIN) return
    setPin((p) => p + digit)
  }

  const backspace = () => {
    if (loading) return
    setPin((p) => p.slice(0, -1))
  }

  const submit = async () => {
    if (pin.length < MIN_PIN || loading) return
    setLoading(true)
    const ok = await loginWithPin(pin)
    setLoading(false)
    if (!ok) setPin('')
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand">
          <BrandMark size={56} />
          <div>
            <h1>สีสกุลไชย</h1>
            <p className="subtitle">ใส่รหัส PIN ของคุณเพื่อเข้าใช้งาน</p>
          </div>
        </div>

        <div className="pin-dots">
          {Array.from({ length: MAX_PIN }).map((_, i) => (
            <span key={i} className={`pin-dot ${i < pin.length ? 'filled' : ''}`} />
          ))}
        </div>

        <div className="pin-pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} type="button" className="pin-key" onClick={() => press(d)} disabled={loading}>
              {d}
            </button>
          ))}
          <button type="button" className="pin-key pin-key-ghost" onClick={() => setPin('')} disabled={loading}>
            ล้าง
          </button>
          <button type="button" className="pin-key" onClick={() => press('0')} disabled={loading}>
            0
          </button>
          <button type="button" className="pin-key pin-key-ghost" onClick={backspace} disabled={loading}>
            ⌫
          </button>
        </div>

        <button
          className="btn btn-primary pin-submit"
          onClick={submit}
          disabled={pin.length < MIN_PIN || loading}
        >
          {loading ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
        </button>

        <p className="hint">
          ยังไม่มี PIN? ติดต่อแอดมินร้านเพื่อขอรหัส — แอดมินเป็นผู้กำหนด PIN
          และสิทธิ์การใช้งานให้พนักงานแต่ละคนได้จากหน้า "พนักงาน" หลังล็อกอิน
        </p>
      </div>
    </div>
  )
}
