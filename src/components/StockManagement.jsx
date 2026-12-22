import { useEffect, useMemo, useRef, useState } from 'react'
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import JSZip from 'jszip'
import * as XLSX from 'xlsx'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { formatBaht } from '../utils/format'
import { showToast } from '../utils/toast'
import { buildStockFields, getStockSplit, getStockTotal, hasTrackedStock, receiveStockIntoWarehouse } from '../stock/stockModel'

const REPORTS = [
  { value: 'products', label: 'สต็อกสินค้า' },
  { value: 'orders', label: 'รายการสั่งสินค้า' },
  { value: 'movements', label: 'ประวัติย้ายขึ้นชั้น' },
  { value: 'deliveries', label: 'ประวัติจัด-ส่ง' }
]

const TABS = [
  { value: 'products', label: 'สินค้าและแจ้งเตือน' },
  { value: 'orders', label: 'รายการสั่งสินค้า' },
  { value: 'movement', label: 'เบิกจากคลังขึ้นชั้น' }
]
const STOCK_PAGE_SIZE = 30
const STOCK_ORDER_STATUS_LABEL = {
  pending: 'รอดำเนินการ',
  ordered: 'สั่งแล้ว',
  received: 'รับของแล้ว'
}

function trackedStock(product) {
  return hasTrackedStock(product) ? getStockTotal(product) : null
}

function warehouseCount(product) {
  return getStockSplit(product).stockWarehouse
}

function shelfCount(product) {
  return getStockSplit(product).stockShelf
}

function stockStatus(product) {
  const stock = trackedStock(product)
  if (stock === null) return 'ไม่ติดตาม'
  if (stock <= 0) return 'ขาด'
  const threshold = Number(product.lowStockThreshold)
  if (product.lowStockThreshold !== null && product.lowStockThreshold !== undefined && stock <= threshold) return 'ใกล้หมด'
  return 'ปกติ'
}

function toDate(value) {
  if (!value) return null
  const date = value?.toDate ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDate(value) {
  const date = toDate(value)
  return date ? date.toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-'
}

function defaultOrderNumber() {
  const now = new Date()
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  return `PO-${date}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`
}

function StockExportSheet({ title, headers, rows, orientation, page, pages, sheetRef }) {
  const landscape = orientation === 'landscape'
  return (
    <article
      className={`stock-export-sheet${landscape ? ' landscape' : ''}`}
      ref={sheetRef}
      aria-hidden="true"
      style={{ width: landscape ? 1123 : 794, height: landscape ? 794 : 1123 }}
    >
      <header className="stock-export-header">
        <div><strong>SSC Product</strong><span>ระบบบริหารจัดการคลังสินค้า</span></div>
        <div className="stock-export-title"><h1>{title}</h1><span>พิมพ์เมื่อ {formatDate(new Date())}</span></div>
      </header>
      <table className="stock-export-table">
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row, index) => (
            <tr key={`${page}-${index}`}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell ?? '-'}</td>)}</tr>
          )) : <tr><td className="stock-export-empty" colSpan={headers.length}>ไม่มีข้อมูล</td></tr>}
        </tbody>
      </table>
      <footer className="stock-export-footer">
        <span>เอกสารสำหรับการบริหารงานภายใน</span>
        <span>หน้า {page} / {pages}</span>
      </footer>
    </article>
  )
}

function reportData(report, products, orders, movements, deliveries) {
  if (report === 'orders') {
    return {
      title: 'รายการสั่งสินค้า',
      headers: ['เลขที่', 'บริษัทผู้จำหน่าย', 'สินค้า', 'จำนวน', 'ผู้บันทึก', 'สถานะ', 'วันที่'],
      rows: orders.flatMap((order) => (order.items || []).map((item) => [
        order.orderNumber || '-',
        order.supplierName || '-',
        item.name || '-',
        item.quantity ?? 0,
        order.createdByName || '-',
        STOCK_ORDER_STATUS_LABEL[order.status] || order.status,
        formatDate(order.createdAt)
      ]))
    }
  }
  if (report === 'movements') {
    return {
      title: 'ประวัติย้ายสินค้าจากคลังขึ้นชั้น',
      headers: ['สินค้า', 'จำนวน', 'จาก', 'ไปยัง', 'ผู้ปฏิบัติงาน', 'ผู้บันทึก', 'วันที่'],
      rows: movements.map((movement) => [
        movement.productName || '-',
        movement.quantity ?? 0,
        'โกดัง',
        'หน้าชั้น',
        movement.performedByName || '-',
        movement.createdByName || '-',
        formatDate(movement.createdAt)
      ])
    }
  }
  if (report === 'deliveries') {
    return {
      title: 'ประวัติจัด-ส่งสินค้าภายในร้าน',
      headers: ['อ้างอิงออร์เดอร์', 'ผู้รับออร์เดอร์', 'ผู้จัด-ส่ง', 'สินค้า', 'มูลค่ารวม', 'ผู้บันทึก', 'วันที่'],
      rows: deliveries.map((delivery) => [
        delivery.orderReference || '-',
        delivery.orderedByName || '-',
        (delivery.assignedWorkers || []).join(', ') || '-',
        (delivery.items || []).map((item) => `${item.name || '-'} x ${item.quantity ?? 0}`).join(', '),
        formatBaht(delivery.totalValue),
        delivery.createdByName || '-',
        formatDate(delivery.createdAt)
      ])
    }
  }
  return {
    title: 'รายงานสต็อกสินค้า',
    headers: ['สินค้า', 'รหัสสินค้า', 'บริษัทผู้จำหน่าย', 'รหัสบริษัท', 'หน้าชั้น', 'โกดัง', 'รวม', 'เกณฑ์ขั้นต่ำ', 'สถานะ'],
    rows: products.map((product) => [
      product.name || '-',
      product.code || '-',
      product.supplierName || '-',
      product.supplierCode || '-',
      shelfCount(product),
      warehouseCount(product),
      trackedStock(product) ?? '-',
      product.lowStockThreshold ?? '-',
      stockStatus(product)
    ])
  }
}

export default function StockManagement() {
  const { profile } = useAuth()
  const [products, setProducts] = useState([])
  const [staff, setStaff] = useState([])
  const [orders, setOrders] = useState([])
  const [movements, setMovements] = useState([])
  const [deliveries, setDeliveries] = useState([])
  const [activeTab, setActiveTab] = useState('products')
  const [stockFilter, setStockFilter] = useState('all')
  const [supplierSearch, setSupplierSearch] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [productPage, setProductPage] = useState(1)
  const [selectedProducts, setSelectedProducts] = useState([])
  const [supplierEdits, setSupplierEdits] = useState({})
  const [orderQuantities, setOrderQuantities] = useState({})
  const [supplierName, setSupplierName] = useState('')
  const [supplierCode, setSupplierCode] = useState('')
  const [orderNumber, setOrderNumber] = useState(defaultOrderNumber)
  const [orderNote, setOrderNote] = useState('')
  const [movementProductId, setMovementProductId] = useState('')
  const [movementQuantity, setMovementQuantity] = useState('')
  const [movementWorkerPin, setMovementWorkerPin] = useState(profile?.pin || '')
  const [busy, setBusy] = useState(false)
  const [loadErrors, setLoadErrors] = useState({})
  const [message, setMessage] = useState('')
  const [exportReport, setExportReport] = useState('products')
  const [exportOrientation, setExportOrientation] = useState('portrait')
  const [exportJob, setExportJob] = useState(null)
  const [exporting, setExporting] = useState(false)
  const exportNodes = useRef([])
  const loadError = Object.values(loadErrors).filter(Boolean).join(' · ')
  const movementWorker = staff.find((item) => item.pin === movementWorkerPin) ||
    (movementWorkerPin === profile?.pin ? { pin: profile?.pin || '', name: profile?.name || '' } : null)

  useEffect(() => {
    const unsubscribers = []
    const subscribe = (collectionName, setter, label, recentOnly = true) => {
      const source = collection(db, collectionName)
      const sourceQuery = recentOnly ? query(source, orderBy('createdAt', 'desc'), limit(200)) : source
      unsubscribers.push(onSnapshot(
        sourceQuery,
        (snapshot) => {
          setter(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() })))
          setLoadErrors((current) => {
            if (!current[label]) return current
            const next = { ...current }
            delete next[label]
            return next
          })
        },
        (error) => setLoadErrors((current) => ({ ...current, [label]: `โหลด${label}ไม่สำเร็จ: ${error.message}` }))
      ))
    }
    subscribe('products', (items) => setProducts(items.filter((item) => !item.deletedAt)), 'สินค้า', false)
    subscribe('stock_orders', setOrders, 'รายการสั่งสินค้า')
    subscribe('stock_movements', setMovements, 'ประวัติการย้ายสินค้า')
    subscribe('internal_deliveries', setDeliveries, 'ประวัติจัด-ส่งสินค้า')
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [])

  useEffect(() => {
    if (profile?.canProxy !== true) {
      setStaff(profile?.pin ? [{ pin: profile.pin, name: profile.name || '' }] : [])
      setMovementWorkerPin(profile?.pin || '')
      return
    }
    getDocs(query(collection(db, 'staff'), orderBy('name')))
      .then((snapshot) => {
        const activeStaff = snapshot.docs
          .map((item) => ({ pin: item.id, ...item.data() }))
          .filter((item) => item.active !== false)
        setStaff(activeStaff)
        if (!activeStaff.some((item) => item.pin === movementWorkerPin)) {
          setMovementWorkerPin(profile?.pin || activeStaff[0]?.pin || '')
        }
      })
      .catch((error) => setMessage(`โหลดรายชื่อพนักงานไม่สำเร็จ: ${error.message}`))
  }, [profile?.canProxy, profile?.pin, profile?.name])

  const filteredProducts = useMemo(() => {
    const supplierKeyword = supplierSearch.trim().toLocaleLowerCase('th')
    const productKeyword = productSearch.trim().toLocaleLowerCase('th')
    return products.filter((product) => {
      const status = stockStatus(product)
      const matchesStatus = stockFilter === 'all' ||
        (stockFilter === 'low' && status === 'ใกล้หมด') ||
        (stockFilter === 'out' && status === 'ขาด')
      const matchesSupplier = !supplierKeyword ||
        [product.supplierName, product.supplierCode].some((value) => String(value || '').toLocaleLowerCase('th').includes(supplierKeyword))
      const matchesProduct = !productKeyword ||
        [product.name, product.code].some((value) => String(value || '').toLocaleLowerCase('th').includes(productKeyword))
      return matchesStatus && matchesSupplier && matchesProduct
    })
  }, [products, productSearch, stockFilter, supplierSearch])

  const totalProductPages = Math.max(1, Math.ceil(filteredProducts.length / STOCK_PAGE_SIZE))
  const currentProductPage = Math.min(productPage, totalProductPages)
  const pageProducts = useMemo(() => {
    const start = (currentProductPage - 1) * STOCK_PAGE_SIZE
    return filteredProducts.slice(start, start + STOCK_PAGE_SIZE)
  }, [currentProductPage, filteredProducts])

  useEffect(() => {
    setProductPage(1)
  }, [productSearch, stockFilter, supplierSearch])

  useEffect(() => {
    if (productPage > totalProductPages) setProductPage(totalProductPages)
  }, [productPage, totalProductPages])

  const supplierOptions = useMemo(
    () => [...new Set(products.flatMap((product) => [product.supplierName, product.supplierCode]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')),
    [products]
  )

  const selectedItems = useMemo(
    () => products.filter((product) => selectedProducts.includes(product.id)),
    [products, selectedProducts]
  )

  const updateSupplierDraft = (product, field, value) => {
    setSupplierEdits((current) => ({
      ...current,
      [product.id]: {
        supplierName: current[product.id]?.supplierName ?? product.supplierName ?? '',
        supplierCode: current[product.id]?.supplierCode ?? product.supplierCode ?? '',
        [field]: value
      }
    }))
  }

  const saveSupplier = async (product) => {
    const changes = supplierEdits[product.id]
    if (!changes) return
    setBusy(true)
    try {
      const supplierNameValue = String(changes.supplierName ?? '').trim()
      const supplierCodeValue = String(changes.supplierCode ?? '').trim()
      let supplierId = ''
      let supplierToCreate = null
      if (supplierNameValue) {
        const snapshot = await getDocs(collection(db, 'suppliers'))
        const normalize = (value) => String(value || '').trim().toLocaleLowerCase('th')
        const existing = snapshot.docs
          .map((item) => ({ id: item.id, ...item.data() }))
          .find((item) =>
            (supplierCodeValue && normalize(item.code) === normalize(supplierCodeValue)) ||
            (!supplierCodeValue && normalize(item.name) === normalize(supplierNameValue))
          )
        if (existing) {
          supplierId = existing.id
        } else if (profile?.role === 'admin' || profile?.role === 'editor') {
          const supplierRef = doc(collection(db, 'suppliers'))
          supplierId = supplierRef.id
          supplierToCreate = {
            ref: supplierRef,
            data: {
              name: supplierNameValue,
              code: supplierCodeValue,
              phone: '',
              note: '',
              active: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            }
          }
        }
      }

      const batch = writeBatch(db)
      if (supplierToCreate) batch.set(supplierToCreate.ref, supplierToCreate.data)
      batch.update(doc(db, 'products', product.id), {
        supplierId,
        supplierName: supplierNameValue,
        supplierCode: supplierCodeValue,
        updatedAt: serverTimestamp()
      })
      await batch.commit()
      setSupplierEdits((current) => {
        const next = { ...current }
        delete next[product.id]
        return next
      })
      showToast(
        supplierNameValue && !supplierId
          ? 'บันทึกข้อมูลบริษัทบนสินค้าแล้ว แต่การเพิ่มทะเบียนผู้จำหน่ายต้องใช้สิทธิ์แอดมินหรือคนปรับราคา'
          : 'บันทึกข้อมูลบริษัทผู้จำหน่ายแล้ว',
        'success'
      )
    } catch (error) {
      setMessage(`บันทึกบริษัทผู้จำหน่ายไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const createStockOrder = async (event) => {
    event.preventDefault()
    if (!selectedItems.length || !supplierName.trim() || !orderNumber.trim()) return
    if (!profile?.pin) {
      setMessage('ไม่พบข้อมูลพนักงานสำหรับบันทึกใบสั่งสินค้า')
      return
    }
    const normalize = (value) => String(value || '').trim().toLocaleLowerCase('th')
    const supplierMismatch = selectedItems.some((product) =>
      (product.supplierName && normalize(supplierName) !== normalize(product.supplierName)) ||
      (product.supplierCode && supplierCode && normalize(supplierCode) !== normalize(product.supplierCode))
    )
    if (supplierMismatch) {
      setMessage('สินค้าที่เลือกมาจากคนละบริษัทผู้จำหน่าย กรุณาแยกบันทึกเป็นคนละรายการสั่งซื้อ')
      return
    }
    const items = selectedItems.map((product) => ({
      productId: product.id,
      name: product.name || '',
      code: product.code || '',
      quantity: Math.max(1, Number(orderQuantities[product.id] ?? Math.max(1, Number(product.lowStockThreshold ?? 1) - (trackedStock(product) ?? 0))) || 1),
      unitName: product.levels?.[product.levels.length - 1]?.unitName || 'หน่วย'
    }))
    setBusy(true)
    setMessage('')
    try {
      const orderRef = doc(collection(db, 'stock_orders'))
      const workLogRef = doc(db, 'work_logs', `order_placed-${orderRef.id}`)
      const batch = writeBatch(db)
      batch.set(orderRef, {
        orderNumber: orderNumber.trim(),
        supplierName: supplierName.trim(),
        supplierCode: supplierCode.trim(),
        items,
        note: orderNote.trim(),
        status: 'pending',
        createdByName: profile?.name || 'ผู้ใช้งาน',
        createdByPin: profile?.pin || '',
        createdAt: serverTimestamp()
      })
      batch.set(workLogRef, {
        type: 'order_placed',
        staffPin: profile.pin,
        staffName: profile.name || '',
        recordedByPin: profile.pin,
        recordedByName: profile.name || '',
        proxy: false,
        supplierId: selectedItems[0]?.supplierId || '',
        supplierName: supplierName.trim(),
        supplierCode: supplierCode.trim(),
        items: items.map((item) => ({
          productId: item.productId,
          name: item.name,
          quantity: item.quantity,
          unit: item.unitName || 'หน่วย',
          value: 0
        })),
        totalValue: 0,
        docNo: orderNumber.trim(),
        status: 'waiting',
        createdAt: serverTimestamp()
      })
      await batch.commit()
      setSelectedProducts([])
      setSupplierName('')
      setSupplierCode('')
      setOrderNote('')
      setOrderNumber(defaultOrderNumber())
      setOrderQuantities({})
      showToast('บันทึกรายการสั่งสินค้าแล้ว', 'success')
    } catch (error) {
      setMessage(`บันทึกรายการสั่งสินค้าไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const markOrderAsOrdered = async (order) => {
    setBusy(true)
    setMessage('')
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, 'stock_orders', order.id)
        const snapshot = await transaction.get(orderRef)
        if (!snapshot.exists()) throw new Error('ไม่พบรายการสั่งสินค้า')
        const current = snapshot.data()
        if (current.status === 'ordered' || current.status === 'received') return
        if (current.status !== 'pending') throw new Error('สถานะรายการสั่งสินค้าไม่ถูกต้อง')
        transaction.update(orderRef, {
          status: 'ordered',
          processedByName: profile?.name || 'ผู้ใช้งาน',
          updatedAt: serverTimestamp()
        })
      })
    } catch (error) {
      setMessage(`อัปเดตสถานะใบสั่งสินค้าไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const markOrderAsReceived = async (order) => {
    setBusy(true)
    setMessage('')
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, 'stock_orders', order.id)
        const orderSnapshot = await transaction.get(orderRef)
        if (!orderSnapshot.exists()) throw new Error('ไม่พบรายการสั่งสินค้า')
        const current = orderSnapshot.data()
        if (current.status === 'received') return
        if (current.status !== 'ordered') throw new Error('ต้องทำเครื่องหมายสั่งซื้อก่อนรับสินค้า')

        const receivedByProduct = new Map()
        for (const item of current.items || []) {
          if (!item.productId) throw new Error(`รายการสินค้า ${item.name || ''} ไม่มีรหัสสินค้า`)
          const quantity = Number(item.quantity)
          if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`จำนวนรับสินค้าไม่ถูกต้อง: ${item.name || item.productId}`)
          receivedByProduct.set(item.productId, (receivedByProduct.get(item.productId) || 0) + quantity)
        }
        if (!receivedByProduct.size) throw new Error('ใบสั่งซื้อไม่มีรายการสินค้าที่รับเข้าได้')

        const productIds = [...receivedByProduct.keys()]
        const productRefs = productIds.map((productId) => doc(db, 'products', productId))
        const productSnapshots = await Promise.all(productRefs.map((ref) => transaction.get(ref)))
        productSnapshots.forEach((snapshot, index) => {
          if (!snapshot.exists()) throw new Error(`ไม่พบสินค้า: ${productIds[index]}`)
        })
        productSnapshots.forEach((snapshot, index) => {
          const received = receiveStockIntoWarehouse(
            getStockSplit(snapshot.data()),
            receivedByProduct.get(productIds[index])
          )
          transaction.update(productRefs[index], {
            ...buildStockFields(received.stockShelf, received.stockWarehouse),
            updatedAt: serverTimestamp()
          })
        })
        transaction.update(orderRef, {
          status: 'received',
          processedByName: profile?.name || 'ผู้ใช้งาน',
          updatedAt: serverTimestamp()
        })
      })
      setMessage('รับสินค้าเข้าคลังและอัปเดตสต็อกแล้ว')
    } catch (error) {
      setMessage(`รับสินค้าไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const saveMovement = async (event) => {
    event.preventDefault()
    const product = products.find((item) => item.id === movementProductId)
    const quantity = Number(movementQuantity)
    if (!product || !movementWorker || !Number.isFinite(quantity) || quantity <= 0) return
    if (!profile?.pin) {
      setMessage('ไม่พบข้อมูลผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const productRef = doc(db, 'products', product.id)
      const operationId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
      const movementRef = doc(db, 'stock_movements', operationId)
      const workLogRef = doc(db, 'work_logs', `shelf_restock-${operationId}`)
      let alreadyRecorded = false
      await runTransaction(db, async (transaction) => {
        const movementSnapshot = await transaction.get(movementRef)
        if (movementSnapshot.exists()) {
          alreadyRecorded = true
          return
        }
        const snapshot = await transaction.get(productRef)
        if (!snapshot.exists()) throw new Error('ไม่พบสินค้าในระบบ')
        const data = snapshot.data()
        const split = getStockSplit(data)
        if (split.stockWarehouse < quantity) throw new Error(`สินค้าในโกดังไม่พอ (มี ${split.stockWarehouse})`)
        const nextShelf = split.stockShelf + quantity
        const nextWarehouse = split.stockWarehouse - quantity
        const proxy = movementWorker.pin !== profile.pin
        if (proxy && profile.canProxy !== true) throw new Error('บัญชีนี้ไม่มีสิทธิ์ทำรายการแทนพนักงาน')
        transaction.update(productRef, {
          ...buildStockFields(nextShelf, nextWarehouse),
          updatedAt: serverTimestamp()
        })
        transaction.set(movementRef, {
          operationId,
          productId: product.id,
          productName: product.name || '',
          productCode: product.code || '',
          quantity,
          performedByPin: movementWorker.pin,
          performedByName: movementWorker.name || '',
          proxy,
          createdByName: profile?.name || 'ผู้ใช้งาน',
          createdByPin: profile?.pin || '',
          createdAt: serverTimestamp()
        })
        transaction.set(workLogRef, {
          type: 'shelf_restock',
          staffPin: movementWorker.pin,
          staffName: movementWorker.name || '',
          recordedByPin: profile.pin,
          recordedByName: profile.name || '',
          proxy,
          items: [{
            productId: product.id,
            name: product.name || '',
            quantity,
            unit: product.levels?.at(-1)?.unitName || 'หน่วย',
            value: 0
          }],
          totalValue: 0,
          supplierId: product.supplierId || '',
          supplierName: product.supplierName || '',
          supplierCode: product.supplierCode || '',
          docNo: operationId,
          status: 'confirmed',
          createdAt: serverTimestamp()
        })
      })
      setMovementProductId('')
      setMovementQuantity('')
      if (alreadyRecorded) setMessage('รายการนี้ถูกบันทึกไปแล้ว')
      else showToast('บันทึกการเบิกของขึ้นชั้นแล้ว', 'success')
    } catch (error) {
      setMessage(`บันทึกการย้ายสินค้าไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  const startExport = (format) => {
    const data = reportData(exportReport, products, orders, movements, deliveries)
    const rowsPerPage = exportOrientation === 'landscape' ? 16 : 25
    const pages = []
    for (let index = 0; index < data.rows.length; index += rowsPerPage) {
      pages.push(data.rows.slice(index, index + rowsPerPage))
    }
    if (!pages.length) pages.push([])
    setExportJob({ ...data, format, pages, orientation: exportOrientation, report: exportReport })
    setMessage('')
  }

  useEffect(() => {
    if (!exportJob) return undefined
    let cancelled = false
    const run = async () => {
      setExporting(true)
      try {
        const fileBase = `stock-${exportJob.report}-${new Date().toISOString().slice(0, 10)}`
        if (exportJob.format === 'excel') {
          const worksheetRows = exportJob.pages.flatMap((page) => page.map((row) =>
            Object.fromEntries(exportJob.headers.map((header, index) => [header, row[index] ?? '']))
          ))
          const workbook = XLSX.utils.book_new()
          XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(worksheetRows), 'รายงาน')
          XLSX.writeFile(workbook, `${fileBase}.xlsx`)
        } else {
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const nodes = exportNodes.current.slice(0, exportJob.pages.length)
          if (nodes.length !== exportJob.pages.length || nodes.some((node) => !node)) {
            throw new Error('เตรียมหน้าเอกสารไม่สำเร็จ กรุณาลองอีกครั้ง')
          }
          const canvases = []
          for (const node of nodes) {
            canvases.push(await html2canvas(node, { backgroundColor: '#ffffff', scale: 2, logging: false }))
          }
          if (exportJob.format === 'pdf') {
            const pdf = new jsPDF({ orientation: exportJob.orientation, unit: 'mm', format: 'a4' })
            canvases.forEach((canvas, index) => {
              if (index) pdf.addPage('a4', exportJob.orientation)
              pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, exportJob.orientation === 'landscape' ? 297 : 210, exportJob.orientation === 'landscape' ? 210 : 297)
            })
            pdf.save(`${fileBase}.pdf`)
          } else if (canvases.length === 1) {
            const anchor = document.createElement('a')
            anchor.download = `${fileBase}.png`
            anchor.href = canvases[0].toDataURL('image/png')
            document.body.appendChild(anchor)
            anchor.click()
            anchor.remove()
          } else {
            const zip = new JSZip()
            canvases.forEach((canvas, index) => {
              zip.file(`${fileBase}-page-${index + 1}.png`, canvas.toDataURL('image/png').split(',')[1], { base64: true })
            })
            const blob = await zip.generateAsync({ type: 'blob' })
            const anchor = document.createElement('a')
            anchor.download = `${fileBase}.zip`
            anchor.href = URL.createObjectURL(blob)
            document.body.appendChild(anchor)
            anchor.click()
            anchor.remove()
            const objectUrl = anchor.href
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
          }
        }
        if (!cancelled) showToast('ส่งออกรายงานเรียบร้อย', 'success')
      } catch (error) {
        if (!cancelled) setMessage(`ส่งออกรายงานไม่สำเร็จ: ${error.message}`)
      } finally {
        if (!cancelled) {
          setExportJob(null)
          setExporting(false)
          exportNodes.current = []
        }
      }
    }
    run()
    return () => { cancelled = true }
  }, [exportJob])

  const lowCount = products.filter((product) => stockStatus(product) === 'ใกล้หมด').length
  const outCount = products.filter((product) => stockStatus(product) === 'ขาด').length
  const exportData = exportJob
  return (
    <div className="page stock-page">
      <div className="page-head stock-page-head">
        <div><h2>บริหารจัดการคลังสินค้า</h2><p className="muted small">ตรวจสอบสินค้า สั่งซื้อสินค้า และบันทึกงานคลัง</p></div>
      </div>

      <div className="stock-summary">
        <div><strong>{products.length}</strong><span>สินค้าทั้งหมด</span></div>
        <div className="stock-summary-low"><strong>{lowCount}</strong><span>สินค้าใกล้หมด</span></div>
        <div className="stock-summary-out"><strong>{outCount}</strong><span>สินค้าขาด/ติดลบ</span></div>
        <div><strong>{orders.filter((order) => order.status === 'pending').length}</strong><span>รอสั่งสินค้า</span></div>
      </div>

      <section className="stock-export-controls" aria-label="ส่งออกรายงาน">
        <label className="field">
          <span>รายงาน</span>
          <select value={exportReport} onChange={(event) => setExportReport(event.target.value)}>
            {REPORTS.map((report) => <option key={report.value} value={report.value}>{report.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>แนวกระดาษ A4</span>
          <select value={exportOrientation} onChange={(event) => setExportOrientation(event.target.value)}>
            <option value="portrait">แนวตั้ง</option>
            <option value="landscape">แนวนอน</option>
          </select>
        </label>
        <div className="stock-export-buttons">
          <button type="button" className="btn btn-secondary" disabled={exporting} onClick={() => startExport('pdf')}>PDF</button>
          <button type="button" className="btn btn-secondary" disabled={exporting} onClick={() => startExport('excel')}>Excel</button>
          <button type="button" className="btn btn-secondary" disabled={exporting} onClick={() => startExport('png')}>PNG</button>
          {exporting && <span className="muted small">กำลังสร้างไฟล์...</span>}
        </div>
      </section>

      <div className="stock-tabs" role="tablist" aria-label="เมนูจัดการคลัง">
        {TABS.map((tab) => (
          <button key={tab.value} type="button" role="tab" aria-selected={activeTab === tab.value} className={activeTab === tab.value ? 'active' : ''} onClick={() => setActiveTab(tab.value)}>
            {tab.label}
          </button>
        ))}
      </div>

      {loadError && <p className="error-text" role="alert">{loadError}</p>}
      {message && <p className="stock-message" role="alert">{message}<button type="button" onClick={() => setMessage('')} aria-label="ปิดข้อความ">×</button></p>}

      {activeTab === 'products' && (
        <section className="stock-section">
          <div className="stock-filters">
            <label className="field"><span>ค้นหาบริษัทผู้จำหน่าย / รหัสบริษัท</span><input list="stock-supplier-options" value={supplierSearch} onChange={(event) => setSupplierSearch(event.target.value)} placeholder="ชื่อบริษัทหรือรหัสบริษัท" /><datalist id="stock-supplier-options">{supplierOptions.map((option) => <option key={option} value={option} />)}</datalist></label>
            <label className="field"><span>ค้นหาสินค้า</span><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="ชื่อหรือรหัสสินค้า" /></label>
            <label className="field"><span>แสดงสถานะ</span><select value={stockFilter} onChange={(event) => setStockFilter(event.target.value)}>
              <option value="all">สินค้าทั้งหมด</option><option value="low">สินค้าใกล้หมด</option><option value="out">สินค้าขาด/ติดลบ</option>
            </select></label>
          </div>
          {selectedItems.length > 0 && (
            <form className="stock-order-form" onSubmit={createStockOrder}>
              <h3>สร้างรายการสั่งสินค้า ({selectedItems.length} รายการ)</h3>
              <div className="field-row">
                <label className="field"><span>บริษัทผู้จำหน่าย *</span><input required value={supplierName} onChange={(event) => setSupplierName(event.target.value)} /></label>
                <label className="field"><span>รหัสบริษัท</span><input value={supplierCode} onChange={(event) => setSupplierCode(event.target.value)} /></label>
                <label className="field"><span>เลขที่สั่งซื้อ *</span><input required value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} /></label>
              </div>
              <div className="stock-order-lines">
                {selectedItems.map((product) => (
                  <label key={product.id} className="stock-order-line">
                    <span>{product.name} <small>{product.code || ''}</small></span>
                    <span className="muted small">คงเหลือ {trackedStock(product) ?? '-'} · ขั้นต่ำ {product.lowStockThreshold ?? '-'}</span>
                    <input aria-label={`จำนวนสั่ง ${product.name}`} type="number" min="1" value={orderQuantities[product.id] ?? Math.max(1, Number(product.lowStockThreshold ?? 1) - (trackedStock(product) ?? 0))} onChange={(event) => setOrderQuantities((current) => ({ ...current, [product.id]: event.target.value }))} />
                  </label>
                ))}
              </div>
              <label className="field"><span>หมายเหตุ</span><textarea rows="2" value={orderNote} onChange={(event) => setOrderNote(event.target.value)} /></label>
              <div className="form-actions"><button type="button" className="btn btn-ghost" onClick={() => setSelectedProducts([])}>ยกเลิก</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกรายการสั่งสินค้า'}</button></div>
            </form>
          )}
          <div className="stock-pagination" aria-label="แบ่งหน้ารายการสินค้า">
            <span className="muted small">
              แสดง {filteredProducts.length ? (currentProductPage - 1) * STOCK_PAGE_SIZE + 1 : 0}–{Math.min(currentProductPage * STOCK_PAGE_SIZE, filteredProducts.length)} จาก {filteredProducts.length} รายการ
            </span>
            <div className="stock-pagination-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setProductPage((page) => Math.max(1, page - 1))} disabled={currentProductPage === 1}>
                ‹ ก่อนหน้า
              </button>
              <span className="small" aria-live="polite">{currentProductPage} / {totalProductPages}</span>
              <button type="button" className="btn btn-ghost" onClick={() => setProductPage((page) => Math.min(totalProductPages, page + 1))} disabled={currentProductPage === totalProductPages}>
                ถัดไป ›
              </button>
            </div>
          </div>
          <div className="stock-table-wrap">
            <table className="stock-table">
              <thead><tr><th>สั่ง</th><th>สินค้า</th><th>บริษัทผู้จำหน่าย</th><th>รหัสบริษัท</th><th>หน้าชั้น</th><th>โกดัง</th><th>รวม</th><th>เกณฑ์</th><th>สถานะ</th></tr></thead>
              <tbody>
                {pageProducts.map((product) => {
                  const draft = supplierEdits[product.id]
                  const hasDraft = Boolean(draft)
                  return (
                    <tr key={product.id} className={stockStatus(product) === 'ขาด' ? 'stock-row-out' : stockStatus(product) === 'ใกล้หมด' ? 'stock-row-low' : ''}>
                      <td><input type="checkbox" aria-label={`เลือก ${product.name} สำหรับสั่งซื้อ`} checked={selectedProducts.includes(product.id)} onChange={(event) => {
                        setSelectedProducts((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))
                        if (event.target.checked) {
                          setSupplierName(product.supplierName || '')
                          setSupplierCode(product.supplierCode || '')
                        }
                      }} /></td>
                      <td><strong>{product.name}</strong><small>{product.code || 'ไม่มีรหัสสินค้า'}</small></td>
                      <td><input aria-label={`บริษัทผู้จำหน่าย ${product.name}`} value={draft?.supplierName ?? product.supplierName ?? ''} onChange={(event) => updateSupplierDraft(product, 'supplierName', event.target.value)} placeholder="ชื่อบริษัท" /></td>
                      <td><input aria-label={`รหัสบริษัท ${product.name}`} value={draft?.supplierCode ?? product.supplierCode ?? ''} onChange={(event) => updateSupplierDraft(product, 'supplierCode', event.target.value)} placeholder="รหัสบริษัท" /></td>
                      <td>{shelfCount(product)}</td><td>{warehouseCount(product)}</td><td>{trackedStock(product) ?? '-'}</td><td>{product.lowStockThreshold ?? '-'}</td>
                      <td><span className={`stock-status stock-status-${stockStatus(product) === 'ขาด' ? 'out' : stockStatus(product) === 'ใกล้หมด' ? 'low' : 'ok'}`}>{stockStatus(product)}</span>
                        {hasDraft && <button type="button" className="stock-save-link" disabled={busy} onClick={() => saveSupplier(product)}>บันทึกบริษัท</button>}
                      </td>
                    </tr>
                  )
                })}
                {!filteredProducts.length && <tr><td colSpan="9" className="stock-empty">ไม่พบสินค้าตามเงื่อนไข</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'orders' && (
        <section className="stock-section">
          <h3>รายการสั่งสินค้า</h3>
          <div className="stock-table-wrap"><table className="stock-table">
            <thead><tr><th>เลขที่</th><th>ผู้จำหน่าย</th><th>สินค้า</th><th>จำนวน</th><th>ผู้บันทึก</th><th>สถานะ</th><th>วันที่</th><th /></tr></thead>
            <tbody>{orders.map((order) => (
              <tr key={order.id}><td>{order.orderNumber || '-'}</td><td>{order.supplierName || '-'}<small>{order.supplierCode || ''}</small></td>
                <td>{(order.items || []).map((item) => item.name).join(', ') || '-'}</td><td>{(order.items || []).map((item) => item.quantity).join(', ')}</td>
                <td>{order.createdByName || '-'}</td><td>{STOCK_ORDER_STATUS_LABEL[order.status] || order.status}</td><td>{formatDate(order.createdAt)}</td>
                <td>
                  {order.status === 'pending' && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => markOrderAsOrdered(order)}>ทำเครื่องหมายว่าสั่งแล้ว</button>}
                  {order.status === 'ordered' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => markOrderAsReceived(order)}>รับของแล้วและเพิ่มเข้าคลัง</button>}
                </td>
              </tr>
            ))}{!orders.length && <tr><td colSpan="8" className="stock-empty">ยังไม่มีรายการสั่งสินค้า</td></tr>}</tbody>
          </table></div>
        </section>
      )}

      {activeTab === 'movement' && (
        <section className="stock-section">
          <h3>เบิกสินค้าออกจากโกดังขึ้นหน้าชั้น</h3>
          <form className="stock-operation-form" onSubmit={saveMovement}>
            <label className="field"><span>สินค้า *</span><select required value={movementProductId} onChange={(event) => setMovementProductId(event.target.value)}><option value="">เลือกสินค้า</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · โกดัง {warehouseCount(product)}</option>)}</select></label>
            <label className="field"><span>จำนวนที่เบิก *</span><input required type="number" min="0.01" step="any" value={movementQuantity} onChange={(event) => setMovementQuantity(event.target.value)} /></label>
            <label className="field"><span>{profile?.canProxy === true ? 'ผู้ปฏิบัติงาน (สิทธิ์ทำแทน)' : 'ผู้ปฏิบัติงาน'}</span>
              {profile?.canProxy === true
                ? <select required value={movementWorkerPin} onChange={(event) => setMovementWorkerPin(event.target.value)}><option value="">เลือกพนักงาน</option>{staff.map((item) => <option key={item.pin} value={item.pin}>{item.name || item.pin}</option>)}</select>
                : <input value={movementWorker?.name || profile?.name || ''} readOnly />}
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy || !movementProductId}>{busy ? 'กำลังบันทึก...' : 'ยืนยันการเบิกขึ้นชั้น'}</button>
          </form>
          <p className="muted small">ระบบตรวจจำนวนในโกดังก่อนบันทึก และจะปรับยอดโกดังกับหน้าชั้นพร้อมกัน</p>
          <div className="stock-table-wrap"><table className="stock-table">
            <thead><tr><th>สินค้า</th><th>จำนวน</th><th>ผู้ปฏิบัติงาน</th><th>ผู้บันทึก</th><th>วันที่</th></tr></thead>
            <tbody>{movements.map((item) => <tr key={item.id}><td>{item.productName || '-'}</td><td>{item.quantity}</td><td>{item.performedByName || '-'}</td><td>{item.createdByName || '-'}</td><td>{formatDate(item.createdAt)}</td></tr>)}
              {!movements.length && <tr><td colSpan="5" className="stock-empty">ยังไม่มีประวัติการเบิกสินค้า</td></tr>}</tbody>
          </table></div>
        </section>
      )}

      {exportData && <div className="stock-export-stage" aria-hidden="true">
        {exportData.pages.map((rows, index) => (
          <StockExportSheet key={index} sheetRef={(node) => { exportNodes.current[index] = node }} title={exportData.title} headers={exportData.headers} rows={rows} orientation={exportData.orientation} page={index + 1} pages={exportData.pages.length} />
        ))}
      </div>}
    </div>
  )
}
