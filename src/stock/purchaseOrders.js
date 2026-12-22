import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'

export function createPurchaseOrderNumber(sequence) {
  const year = new Date().getFullYear() + 543
  return `PO-${year}-${String(sequence).padStart(4, '0')}`
}

export async function createPurchaseOrder({ orderId, number, supplierId, supplierName, supplierCode, items, note, profile }) {
  if (!profile?.pin) throw new Error('ไม่พบข้อมูลพนักงานสำหรับบันทึกใบสั่งซื้อ')
  const ref = orderId ? doc(db, 'purchase_orders', orderId) : doc(collection(db, 'purchase_orders'))
  const workLogRef = doc(db, 'work_logs', `order_placed-${ref.id}`)
  const batch = writeBatch(db)
  batch.set(ref, {
    number,
    supplierId: supplierId || '',
    supplierName: supplierName || '',
    supplierCode: supplierCode || '',
    items: items || [],
    note: note || '',
    status: 'waiting',
    createdByPin: profile?.pin || '',
    createdByName: profile?.name || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  batch.set(workLogRef, {
    type: 'order_placed',
    staffPin: profile.pin,
    staffName: profile.name || '',
    recordedByPin: profile.pin,
    recordedByName: profile.name || '',
    proxy: false,
    supplierId: supplierId || '',
    supplierName: supplierName || '',
    supplierCode: supplierCode || '',
    items: (items || []).map((item) => ({
      productId: item.productId || '',
      name: item.name || '',
      quantity: item.quantity || 0,
      unit: item.unitName || 'หน่วย',
      value: 0
    })),
    totalValue: 0,
    docNo: number,
    status: 'waiting',
    createdAt: serverTimestamp()
  })
  await batch.commit()
  return ref.id
}
