import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'

export const WORK_LOG_TYPES = {
  shortage_report: 'รายงานของขาด',
  order_placed: 'บันทึกการสั่งสินค้า',
  shelf_restock: 'เบิกของขึ้นชั้น',
  delivery_pick: 'จัดและส่งสินค้า',
  sale_close: 'ปิดการขาย'
}

export function createWorkLogBase(profile, staff = null) {
  const staffPin = staff?.pin || profile?.pin || ''
  const staffName = staff?.name || profile?.name || ''
  return {
    staffPin,
    staffName,
    recordedByPin: profile?.pin || '',
    recordedByName: profile?.name || '',
    proxy: Boolean(staff && staff.pin && staff.pin !== profile?.pin),
    items: [],
    totalValue: 0,
    createdAt: serverTimestamp(),
    status: 'confirmed'
  }
}

export async function appendWorkLog(profile, staff, type, payload) {
  if (!WORK_LOG_TYPES[type]) throw new Error(`ประเภท work log ไม่ถูกต้อง: ${type}`)
  if (!profile?.pin) throw new Error('ไม่พบข้อมูลพนักงานที่กำลังเข้าสู่ระบบ')
  if (payload?.proxy && profile?.canProxy !== true) throw new Error('ผู้บันทึกไม่มีสิทธิ์ทำรายการแทนพนักงาน')
  const base = createWorkLogBase(profile, staff)
  return addDoc(collection(db, 'work_logs'), {
    ...base,
    ...payload,
    type,
    staffPin: payload?.staffPin || base.staffPin,
    staffName: payload?.staffName || base.staffName,
    recordedByPin: base.recordedByPin,
    recordedByName: base.recordedByName,
    proxy: base.proxy
  })
}
