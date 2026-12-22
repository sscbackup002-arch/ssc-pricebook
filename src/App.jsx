import { lazy, Suspense, useEffect, useState } from 'react'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from './firebase'
import { useAuth } from './context/AuthContext'
import BrandMark from './components/BrandMark'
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
const StockManagement = lazy(() => import('./stock/StockHub'))

const today = new Date()
const WEEKDAY = today.toLocaleDateString('th-TH', { weekday: 'long' })
const DATE = today.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' })

const ROLE_LABEL = { admin: 'แอดมิน', editor: 'คนปรับราคา', guest: 'ดูอย่างเดียว (Guest)' }

const isPublicView =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('share') === '1'

export default function App() {
  const { user, profile, logout } = useAuth()
  const [tab, setTab] = useState('products')
  const [productFormState, setProductFormState] = useState(null)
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
    if (result.errorCode === 'price-not-set') showToast(result.error, 'error', 3000)
    else if (result.error) setDataError(result.error)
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
  const role = profile?.role || 'guest'
  const canEdit = role === 'admin' || role === 'editor'
  const isAdmin = role === 'admin'
  const canManageStock = canEdit || profile?.warehouseAccess === true

  const navItems = [
    { id: 'products', label: 'สินค้า', icon: 'tag' },
    { id: 'pos', label: 'ตะกร้า', icon: 'shopping-cart', badge: cart.reduce((sum, item) => sum + item.qty, 0) },
    { id: 'documents', label: 'เอกสาร', icon: 'file-text' },
    { id: 'settings', label: 'ตั้งค่า', icon: 'sliders' },
    { id: 'account', label: 'บัญชี', icon: 'user' }
  ]
  if (canManageStock) navItems.splice(3, 0, { id: 'stock', label: 'คลังสินค้า', icon: 'store' })

  const handleAdd = () => {
    setTab('products')
    setAddSignal((s) => s + 1)
  }

  useEffect(() => {
    if (!canManageStock && tab === 'stock') setTab('products')
  }, [canManageStock, tab])

  useEffect(() => {
    if (!dataError) return
    showToast(dataError, 'error', 3000)
  }, [dataError])

  if (isPublicView) {
    return <Suspense fallback={<div className="splash"><BrandMark size={56} /></div>}><PublicPriceList /></Suspense>
  }

  if (showSplash) {
    return (
      <div className="splash">
        <BrandMark size={56} />
      </div>
    )
  }

  if (showPinLogin) {
    return <PinLogin />
  }

  return (
    <div className="app-shell">
      <NavBar tab={tab} setTab={setTab} onAdd={handleAdd} items={navItems} showAdd={false} />

      <div className={`app-content ${tab === 'products' || tab === 'pos' ? 'wide' : ''}`}>
        <header className="app-header">
          <div className="brand">
            <BrandMark />
            <div>
              <h1>SSC Product</h1>
            </div>
          </div>
          {productFormState && (
            <div className="header-form-actions">
              <button type="button" className="btn btn-ghost" onClick={productFormState.onCancel}>
                ยกเลิก
              </button>
              <button type="submit" className="btn btn-primary" form="product-edit-form" disabled={productFormState.saving}>
                {productFormState.saving ? 'กำลังบันทึก...' : 'บันทึก'}
              </button>
            </div>
          )}
          <div className="header-meta">
            <strong>{profile?.name || 'ผู้ใช้งาน'}</strong>
            <span>{WEEKDAY} {DATE}</span>
          </div>
        </header>

        <main className="app-main">
          <Suspense fallback={<p className="muted">กำลังโหลดหน้า...</p>}>
            {tab === 'products' && (
              <ProductList
                savedUnits={units}
                savedCategories={categories}
                addSignal={addSignal}
                onAddToCart={addToCart}
                onProductFormStateChange={setProductFormState}
              />
            )}
            {tab === 'pos' && <PosPage cart={cart} onCartChange={setCart} cartCreatedAt={cartCreatedAt} onCartCreatedAt={setCartCreatedAt} onOpenSettings={() => setTab('settings')} />}
            {tab === 'documents' && <OrderDocumentsPage />}
            {tab === 'stock' && canManageStock && <StockManagement />}
            {tab === 'settings' && <SettingsPage units={units} categories={categories} products={products} onProductsChange={setProducts} />}
            {tab === 'account' && (
                <div className="page account-page">
                  <div className="page-head">
                    <h2>บัญชีผู้ใช้</h2>
                  </div>
                  <section className="account-card" aria-labelledby="account-card-title">
                    <div className="account-card-copy">
                      <h3 id="account-card-title">บัญชีของฉัน</h3>
                      <strong>{profile?.name || 'ผู้ใช้งาน'}</strong>
                    </div>
                    <span className="account-role-chip">{ROLE_LABEL[role] || role}</span>
                    <button type="button" className="btn btn-danger-soft" onClick={logout}>
                      ออกจากระบบ
                    </button>
                  </section>
                  {isAdmin && (
                    <section className="account-admin-section" aria-labelledby="account-admin-title">
                      <h3 id="account-admin-title">ผู้ดูแลระบบ</h3>
                      <StaffManager onOpenActivityLog={() => setShowActivityLog(true)} />
                    </section>
                  )}
                  {showActivityLog && isAdmin && (
                    <Suspense fallback={(
                      <div className="pdm-popup-backdrop">
                        <div className="pdm-popup activity-log-popup" role="dialog" aria-modal="true">
                          <div className="pdm-popup-head"><h3>ประวัติกิจกรรม</h3></div>
                          <div className="pdm-popup-body"><p className="muted small">กำลังโหลดประวัติกิจกรรม...</p></div>
                        </div>
                      </div>
                    )}>
                      <ActivityLogPage onClose={() => setShowActivityLog(false)} />
                    </Suspense>
                  )}
                </div>
            )}
          </Suspense>
        </main>
      </div>
    </div>
  )
}
