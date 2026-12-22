import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { appendWorkLog } from './workLog'
import StockExportDialog from './StockExportDialog'
import { getStockSplit } from './stockModel'

const FILTERS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'threshold', label: 'ต่ำกว่าเกณฑ์' },
  { value: 'zero', label: 'หมดพอดี (0)' },
  { value: 'negative', label: 'ติดลบ' },
  { value: 'shelf', label: 'เหลือเฉพาะหน้าชั้น' },
  { value: 'warehouse', label: 'เหลือเฉพาะโกดัง' },
  { value: 'available', label: 'ยังมีของ' }
]

function splitStock(product) {
  const split = getStockSplit(product)
  return { shelf: split.stockShelf, warehouse: split.stockWarehouse }
}

function stockStatus(product) {
  const stock = splitStock(product)
  const total = stock.shelf + stock.warehouse
  if (total < 0) return 'ติดลบ'
  if (total === 0) return 'หมดพอดี'
  const threshold = product.lowStockThreshold
  if (threshold !== null && threshold !== undefined && total <= Number(threshold)) return 'ต่ำกว่าเกณฑ์'
  return 'ปกติ'
}

export default function ShortagePage({ onSendToOrders }) {
  const { profile } = useAuth()
  const [products, setProducts] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [categories, setCategories] = useState([])
  const [supplierId, setSupplierId] = useState('')
  const [supplierSearch, setSupplierSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    const unsubscribeProducts = onSnapshot(
      query(collection(db, 'products'), orderBy('name')),
      (snap) => setProducts(snap.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => !item.deletedAt)),
      (error) => setMessage(`โหลดสินค้าไม่สำเร็จ: ${error.message}`)
    )
    const unsubscribeSuppliers = onSnapshot(
      query(collection(db, 'suppliers'), orderBy('name')),
      (snap) => setSuppliers(snap.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.active !== false)),
      (error) => setMessage(`โหลดผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
    )
    const unsubscribeCategories = onSnapshot(
      query(collection(db, 'categories'), orderBy('name')),
      (snap) => setCategories(snap.docs.map((item) => ({ id: item.id, ...item.data() }))),
      (error) => setMessage(`โหลดหมวดหมู่ไม่สำเร็จ: ${error.message}`)
    )
    const unsubscribers = [unsubscribeProducts, unsubscribeSuppliers, unsubscribeCategories]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [])

  const supplierMatches = useMemo(() => {
    const keyword = supplierSearch.trim().toLocaleLowerCase('th')
    return suppliers.filter((supplier) =>
      !keyword || [supplier.name, supplier.code].some((value) =>
        String(value || '').toLocaleLowerCase('th').includes(keyword)
      )
    )
  }, [supplierSearch, suppliers])

  const selectedSupplier = suppliers.find((supplier) => supplier.id === supplierId)

  const filteredProducts = useMemo(() => {
    const selectedSupplierName = selectedSupplier?.name || ''
    const selectedSupplierCode = selectedSupplier?.code || ''
    const list = products.filter((product) => {
      if (supplierId) {
        if (product.supplierId && product.supplierId !== supplierId) return false
        if (!product.supplierId) {
          if (selectedSupplierName && product.supplierName !== selectedSupplierName) return false
          if (selectedSupplierCode && product.supplierCode !== selectedSupplierCode) return false
        }
      }
      if (category && product.category !== category) return false
      const split = splitStock(product)
      const total = split.shelf + split.warehouse
      if (filter === 'threshold') {
        if (product.lowStockThreshold === null || product.lowStockThreshold === undefined) return false
        if (total > Number(product.lowStockThreshold)) return false
      } else if (filter === 'zero' && total !== 0) return false
      else if (filter === 'negative' && total >= 0) return false
      else if (filter === 'shelf' && !(split.shelf > 0 && split.warehouse === 0)) return false
      else if (filter === 'warehouse' && !(split.warehouse > 0 && split.shelf === 0)) return false
      else if (filter === 'available' && total <= 0) return false
      return true
    })
    return list.sort((left, right) => {
      const leftSplit = splitStock(left)
      const rightSplit = splitStock(right)
      return (leftSplit.shelf + leftSplit.warehouse) - (rightSplit.shelf + rightSplit.warehouse)
    })
  }, [category, filter, products, selectedSupplier, supplierId])

  const selectedItems = useMemo(
    () => filteredProducts.filter((product) => selected[product.id]),
    [filteredProducts, selected]
  )

  const sendToOrders = () => {
    if (!selectedItems.length) return
    onSendToOrders({
      supplierId: selectedSupplier?.id || '',
      supplierName: selectedSupplier?.name || '',
      supplierCode: selectedSupplier?.code || '',
      items: selectedItems.map((product) => {
        const stock = splitStock(product)
        const threshold = Number(product.lowStockThreshold ?? 0)
        return {
          productId: product.id,
          name: product.name || '',
          code: product.code || '',
          quantity: Math.max(1, threshold - stock.shelf - stock.warehouse),
          unitName: product.levels?.at?.(-1)?.unitName || 'หน่วย',
          stockShelf: stock.shelf,
          stockWarehouse: stock.warehouse
        }
      })
    })
  }

  const reportShortage = async () => {
    if (!selectedItems.length) return
    setBusy(true)
    setMessage('')
    try {
      await appendWorkLog(profile, null, 'shortage_report', {
        supplierId: selectedSupplier?.id || '',
        supplierName: selectedSupplier?.name || '',
        supplierCode: selectedSupplier?.code || '',
        items: selectedItems.map((product) => {
          const stock = splitStock(product)
          return {
            productId: product.id,
            name: product.name || '',
            quantity: stock.shelf + stock.warehouse,
            unit: product.levels?.at?.(-1)?.unitName || 'หน่วย',
            value: 0
          }
        }),
        totalValue: 0,
        docNo: ''
      })
      setMessage(`บันทึกรายงานของขาด ${selectedItems.length} รายการแล้ว`)
      setSelected({})
    } catch (error) {
      setMessage(`บันทึกรายงานของขาดไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section">
      <h3>ค้นหาสินค้าขาดและใกล้หมด</h3>
      <div className="stock-filters">
        <label className="field">
          <span>บริษัทผู้จำหน่าย / รหัสบริษัท</span>
          <input list="shortage-supplier-options" value={supplierSearch} onChange={(event) => setSupplierSearch(event.target.value)} placeholder="ค้นหาและเลือกบริษัท" />
          <datalist id="shortage-supplier-options">
            {supplierMatches.map((supplier) => <option key={supplier.id} value={supplier.code ? `${supplier.name} (${supplier.code})` : supplier.name} />)}
          </datalist>
          <select value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
            <option value="">ทุกผู้จัดจำหน่าย</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.code ? ` (${supplier.code})` : ''}</option>)}
          </select>
        </label>
        <label className="field">
          <span>ตัวกรองสต็อก</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            {FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>หมวดหมู่</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">ทุกหมวดหมู่</option>
            {[...new Set(categories.map((item) => item.name).filter(Boolean))].map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <div className="stock-table-wrap">
        <table className="stock-table">
          <thead><tr><th>เลือก</th><th>สินค้า</th><th>หน้าชั้นเรียง</th><th>โกดัง</th><th>รวม</th><th>เกณฑ์</th><th>สถานะ</th></tr></thead>
          <tbody>
            {filteredProducts.map((product) => {
              const stock = splitStock(product)
              const total = stock.shelf + stock.warehouse
              return (
                <tr key={product.id}>
                  <td><input type="checkbox" checked={Boolean(selected[product.id])} onChange={(event) => setSelected((current) => ({ ...current, [product.id]: event.target.checked }))} /></td>
                  <td><strong>{product.name}</strong><small>{product.code || 'ไม่มีรหัสสินค้า'}</small></td>
                  <td>{stock.shelf}</td><td>{stock.warehouse}</td><td>{total}</td>
                  <td>{product.lowStockThreshold ?? '-'}</td>
                  <td><span className={`stock-status stock-status-${stockStatus(product) === 'ติดลบ' ? 'out' : stockStatus(product) === 'ปกติ' ? 'ok' : 'low'}`}>{stockStatus(product)}</span></td>
                </tr>
              )
            })}
            {!filteredProducts.length && <tr><td colSpan="7" className="stock-empty">ไม่พบสินค้าตามเงื่อนไข</td></tr>}
          </tbody>
        </table>
      </div>
      {selectedItems.length > 0 && (
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={reportShortage}>บันทึกรายงานของขาด</button>
          <button type="button" className="btn btn-primary" onClick={sendToOrders}>สร้างรายการรอสั่ง ({selectedItems.length})</button>
        </div>
      )}
      <button type="button" className="btn btn-secondary" onClick={() => setExportOpen(true)}>ส่งออก A4</button>
      {message && <p className="muted small" role="status">{message}</p>}
      <StockExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="รายงานสินค้าขาด/ต่ำกว่าเกณฑ์"
        headers={['สินค้า', 'รหัสสินค้า', 'หน้าชั้นเรียง', 'โกดัง', 'รวม', 'เกณฑ์', 'สถานะ']}
        rows={filteredProducts.map((product) => {
          const stock = splitStock(product)
          return [product.name || '-', product.code || '-', stock.shelf, stock.warehouse, stock.shelf + stock.warehouse, product.lowStockThreshold ?? '-', stockStatus(product)]
        })}
        meta={{ date: new Date().toLocaleString('th-TH'), docNo: `SH-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}` }}
        fileBase={`shortage-${new Date().toISOString().slice(0, 10)}`}
      />
    </section>
  )
}
