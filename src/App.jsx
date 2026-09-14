import { useEffect, useState } from 'react'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from './firebase'
import { useAuth } from './context/AuthContext'
import PinLogin from './components/PinLogin'
import NavBar from './components/NavBar'
import ProductList from './components/ProductList'
import SettingsPage from './components/SettingsPage'
import StaffManager from './components/StaffManager'
import PosPage from './components/PosPage'
import PublicPriceList from './components/PublicPriceList'
import ActivityLogPage from './components/ActivityLogPage'
import OrderDocumentsPage from './components/OrderDocumentsPage'

const TODAY = new Date().toLocaleDateString('th-TH', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric'
})

const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว (Guest)' }

const isPublicView =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('share') === '1'

export default function App() {
  const { user, profile, logout } = useAuth()
  const [tab, setTab] = useState('products')
  const [units, setUnits] = useState([])
  const [categories, setCategories] = useState([])
  const [addSignal, setAddSignal] = useState(0)
  const [dataError, setDataError] = useState('')

  useEffect(() => {
    if (!profile) return
    let unitsError = ''
    let categoriesError = ''
    const updateDataError = () => setDataError(unitsError || categoriesError)
    const unsubUnits = onSnapshot(
      query(collection(db, 'units'), orderBy('name')),
      (snap) => {
        setUnits(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        unitsError = ''
        updateDataError()
      },
      (error) => {
        unitsError = `โหลดหน่วยนับไม่สำเร็จ: ${error.message}`
        updateDataError()
      }
    )
    const unsubCats = onSnapshot(
      query(collection(db, 'categories'), orderBy('name')),
      (snap) => {
        setCategories(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        categoriesError = ''
        updateDataError()
      },
      (error) => {
        categoriesError = `โหลดหมวดหมู่ไม่สำเร็จ: ${error.message}`
        updateDataError()
      }
    )
    return () => {
      unsubUnits()
      unsubCats()
    }
  }, [profile])

  // ลิงก์แชร์ราคาสาธารณะ — ไม่ต้องล็อกอินด้วย PIN เลย ข้ามทุกด่านตรวจสอบไปเลย
  if (isPublicView) {
    return <PublicPriceList />
  }

  if (user === undefined || profile === undefined || user === null) {
    return (
      <div className="splash">
        <span className="brand-mark">฿</span>
      </div>
    )
  }

  if (!profile) {
    return <PinLogin />
  }

  const role = profile?.role || 'guest'
  const canEdit = role === 'admin' || role === 'editor'
  const isAdmin = role === 'admin'

  const navItems = [
    { id: 'products', label: 'สินค้า', icon: '🏷️' },
    { id: 'pos', label: 'คิดเงิน', icon: '🧮' },
    { id: 'documents', label: 'เอกสาร', icon: '📄' },
    { id: 'settings', label: 'ตั้งค่า', icon: '📐' },
    ...(isAdmin ? [{ id: 'staff', label: 'พนักงาน', icon: '🧑‍💼' }] : []),
    { id: 'account', label: 'บัญชี', icon: '👤' }
  ]

  const handleAdd = () => {
    setTab('products')
    setAddSignal((s) => s + 1)
  }

  return (
    <div className="app-shell">
      <NavBar tab={tab} setTab={setTab} onAdd={handleAdd} items={navItems} showAdd={canEdit} />

      <div className={`app-content ${tab === 'products' ? 'wide' : ''}`}>
        <header className="app-header">
          <div className="brand">
            <span className="brand-mark">฿</span>
            <div>
              <h1>ราคาสินค้า</h1>
              <p className="subtitle">บันทึกราคาและหน่วยสินค้าประจำร้าน</p>
            </div>
          </div>
          <span className="today">{TODAY}</span>
        </header>

        <main className="app-main">
          {dataError && <p className="error-text">{dataError}</p>}
          {tab === 'products' && (
            <ProductList savedUnits={units} savedCategories={categories} addSignal={addSignal} />
          )}
          {tab === 'pos' && <PosPage />}
          {tab === 'documents' && <OrderDocumentsPage />}
          {tab === 'settings' && <SettingsPage units={units} categories={categories} />}
          {tab === 'staff' && isAdmin && (
            <div className="stack">
              <StaffManager />
              <div className="page">
                <div className="page-head">
                  <h2>ประวัติกิจกรรม</h2>
                </div>
                <ActivityLogPage />
              </div>
            </div>
          )}
          {tab === 'account' && (
            <div className="page">
              <div className="page-head">
                <h2>บัญชีผู้ใช้</h2>
              </div>
              <p className="muted">
                เข้าสู่ระบบในสิทธิ์: <strong>{ROLE_LABEL[role] || role}</strong>
                {profile?.name ? ` (${profile.name})` : ''}
              </p>
              <button className="btn btn-danger" onClick={logout}>
                ออกจากระบบ
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
