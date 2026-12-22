import { lazy, Suspense, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import StockMigration from './StockMigration'
import SupplierManager from './SupplierManager'
import ShortagePage from './ShortagePage'
import OrdersPage from './OrdersPage'
import TransferPage from './TransferPage'
import DeliveryPage from './DeliveryPage'
import WorkStatsPage from './WorkStatsPage'
import CommissionSettings from './CommissionSettings'

const StockManagement = lazy(() => import('../components/StockManagement'))

export default function StockHub() {
  const { profile } = useAuth()
  const [tab, setTab] = useState('operations')
  const [pendingOrder, setPendingOrder] = useState(null)
  const isAdmin = profile?.role === 'admin'

  return (
    <div className="page stock-hub-page">
      <div className="stock-tabs" role="tablist" aria-label="เมนูบริหารงาน Stock">
        <button type="button" className={tab === 'operations' ? 'active' : ''} onClick={() => setTab('operations')}>งานคลัง</button>
        <button type="button" className={tab === 'shortage' ? 'active' : ''} onClick={() => setTab('shortage')}>ของขาด/ใกล้หมด</button>
        <button type="button" className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>ใบสั่งซื้อ</button>
        <button type="button" className={tab === 'transfer' ? 'active' : ''} onClick={() => setTab('transfer')}>เบิกขึ้นชั้น</button>
        <button type="button" className={tab === 'delivery' ? 'active' : ''} onClick={() => setTab('delivery')}>จัด-ส่งสินค้า</button>
        <button type="button" className={tab === 'stats' ? 'active' : ''} onClick={() => setTab('stats')}>สถิติพนักงาน</button>
        {isAdmin && <button type="button" className={tab === 'commission' ? 'active' : ''} onClick={() => setTab('commission')}>เรตค่าคอม</button>}
        <button type="button" className={tab === 'suppliers' ? 'active' : ''} onClick={() => setTab('suppliers')}>ผู้จัดจำหน่าย</button>
        {isAdmin && <button type="button" className={tab === 'migration' ? 'active' : ''} onClick={() => setTab('migration')}>Migration สต็อก</button>}
      </div>
      {tab === 'operations' && (
        <Suspense fallback={<p className="muted">กำลังโหลดระบบคลัง...</p>}>
          <StockManagement />
        </Suspense>
      )}
      {tab === 'shortage' && <ShortagePage onSendToOrders={(pending) => { setPendingOrder(pending); setTab('orders') }} />}
      {tab === 'orders' && <OrdersPage pendingOrder={pendingOrder} onPendingConsumed={() => setPendingOrder(null)} />}
      {tab === 'transfer' && <TransferPage />}
      {tab === 'delivery' && <DeliveryPage />}
      {tab === 'stats' && <WorkStatsPage />}
      {tab === 'commission' && isAdmin && <CommissionSettings />}
      {tab === 'suppliers' && <SupplierManager />}
      {tab === 'migration' && isAdmin && <StockMigration />}
    </div>
  )
}
