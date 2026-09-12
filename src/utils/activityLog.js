import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'

// บันทึกกิจกรรมพนักงานลง audit log — ถ้าบันทึกไม่สำเร็จ (เช่น สิทธิ์ไม่พอ) จะไม่ทำให้ action หลักล้มเหลวตาม
export async function logActivity({ action, entityType, entityName, profile, details }) {
  try {
    await addDoc(collection(db, 'activity_log'), {
      action,
      entityType,
      entityName: entityName || '',
      byName: profile?.name || '',
      byRole: profile?.role || '',
      details: details || '',
      at: serverTimestamp()
    })
  } catch (e) {
    // เงียบไว้ — ไม่ต้องการให้การบันทึก log ที่ล้มเหลวไปขวาง action หลักของผู้ใช้
  }
}
