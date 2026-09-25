import { lazy, Suspense, useEffect, useState } from 'react'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from './firebase'
import { useAuth } from './context/AuthContext'
import PinLogin from './components/PinLogin'
import NavBar from './components/NavBar'
import ProductList from './components/ProductList'
import { addProductToCart } from './utils/cart'
import { showToast } from './utils/toast'

const SettingsPage = lazy(() => import('./components/SettingsPage'))
const PosPage = lazy(() => import('./components/PosPage'))
const PublicPriceList = lazy(() => import('./components/PublicPriceList'))
const OrderDocumentsPage = lazy(() => import('./components/OrderDocumentsPage'))
const StaffManager = lazy(() => import('./components/StaffManager'))
const ActivityLogPage = lazy(() => import('./components/ActivityLogPage'))

const today = new Date()
const WEEKDAY = today.toLocaleDateString('th-TH', { weekday: 'long' })
const DATE = today.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' })

const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว (Guest)' }

const isPublicView =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('share') === '1'

export default function App() {
  const { user, profile, logout } = useAuth()
  const [tab, setTab] = useState('products')
  const [units, setUnits] = useState([])
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [addSignal, setAddSignal] = useState(0)
  const [dataError, setDataError] = useState('')
  const [showActivityLog, setShowActivityLog] = useState(false)
  const [cart, setCart] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('pricebook-cart') || '[]')
      return Array.isArray(stored) ? stored : []
    } catch { return [] }
  })
  const [cartCreatedAt, setCartCreatedAt] = useState(() => localStorage.getItem('pricebook-cart-created-at'))

  useEffect(() => {
    localStorage.setItem('pricebook-cart', JSON.stringify(cart))
    if (cartCreatedAt) localStorage.setItem('pricebook-cart-created-at', cartCreatedAt)
    else localStorage.removeItem('pricebook-cart-created-at')
  }, [cart, cartCreatedAt])

  const addToCart = (product, tier, qty = 1) => {
    const result = addProductToCart(cart, product, tier, qty)
    if (cart.length === 0 && result.cart.length > 0) setCartCreatedAt(new Date().toISOString())
    setCart(result.cart)
    if (result.error) setDataError(result.error)
  }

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
    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), orderBy('name')),
      (snap) => {
        setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      },
      (error) => {
        setDataError((prev) => prev || `โหลดสินค้าไม่สำเร็จ: ${error.message}`)
      }
    )
    return () => {
      unsubUnits()
      unsubCats()
      unsubProducts()
    }
  }, [profile])

  const showSplash = !isPublicView && (user === undefined || profile === undefined || user === null)
  const showPinLogin = !isPublicView && !showSplash && !profile

  const navItems = [
    { id: 'products', label: 'สินค้า', icon: '🏷️' },
    { id: 'pos', label: 'ตะกร้า', icon: '🛒', badge: cart.reduce((sum, item) => sum + item.qty, 0) },
    { id: 'documents', label: 'เอกสาร', icon: '📄' },
    { id: 'settings', label: 'ตั้งค่า', icon: '📐' },
    { id: 'account', label: 'บัญชี', icon: '👤' }
  ]

  const handleAdd = () => {
    setTab('products')
    setAddSignal((s) => s + 1)
  }

  const role = profile?.role || 'guest'
  const canEdit = role === 'admin' || role === 'editor'
  const isAdmin = role === 'admin'

  useEffect(() => {
    if (!dataError) return
    showToast(dataError, 'error', 3000)
  }, [dataError])

  if (isPublicView) {
    return <Suspense fallback={<div className="splash"><span className="brand-mark">฿</span></div>}><PublicPriceList /></Suspense>
  }

  if (showSplash) {
    return (
      <div className="splash">
        <span className="brand-mark">฿</span>
      </div>
    )
  }

  if (showPinLogin) {
    return <PinLogin />
  }

  return (
    <div className="app-shell">
      <NavBar tab={tab} setTab={setTab} onAdd={handleAdd} items={navItems} showAdd={false} />

      <div className={`app-content ${tab === 'products' ? 'wide' : ''}`}>
        <header className="app-header">
          <div className="brand">
            <span className="brand-mark">฿</span>
            <div>
              <h1>สีสกุลไชย</h1>
            </div>
          </div>
          <div className="header-meta">
            <strong>{profile?.name || 'ผู้ใช้งาน'}</strong>
            <span>{WEEKDAY} {DATE}</span>
          </div>
        </header>

        <main className="app-main">
          <Suspense fallback={<p className="muted">กำลังโหลดหน้า...</p>}>
            {tab === 'products' && (
              <ProductList savedUnits={units} savedCategories={categories} addSignal={addSignal} onAddToCart={addToCart} />
            )}
            {tab === 'pos' && <PosPage cart={cart} onCartChange={setCart} cartCreatedAt={cartCreatedAt} onCartCreatedAt={setCartCreatedAt} />}
            {tab === 'documents' && <OrderDocumentsPage />}
            {tab === 'settings' && <SettingsPage units={units} categories={categories} products={products} onProductsChange={setProducts} />}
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
              {isAdmin && <div className="account-admin-tools">
                <div className="settings-section-heading">
                  <h3>🧑‍💼 จัดการพนักงาน</h3>
                  <p>จัดการ PIN สิทธิ์การใช้งาน และตรวจสอบประวัติการทำงาน</p>
                </div>
                <StaffManager />
                <div className="settings-activity-section">
                  <button type="button" className="btn btn-primary" onClick={() => setShowActivityLog(true)}>
                    ประวัติกิจกรรม
                  </button>
                </div>
              </div>}
            </div>
            )}
          </Suspense>
          {showActivityLog && isAdmin && (
            <Suspense fallback={(
              <div className="modal-backdrop">
                <div className="modal-card">
                  <p className="muted small">กำลังโหลดประวัติกิจกรรม...</p>
                </div>
              </div>
            )}>
              <ActivityLogPage onClose={() => setShowActivityLog(false)} />
            </Suspense>
          )}
        </main>
      </div>
    </div>
  )
}
