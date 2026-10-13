import { collection, doc, getDocs, orderBy, query, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'

export const cleanDuplicateProducts = async () => {
  const querySnapshot = await getDocs(query(collection(db, 'products'), orderBy('name')))
  const seenNames = new Set()
  const duplicateDocIds = []
  const duplicateGroups = new Set()

  querySnapshot.forEach((docSnap) => {
    const data = docSnap.data()
    if (data.deletedAt) return
    const normalizedName = (data.name || '').trim().toLowerCase()
    if (!normalizedName) return

    if (seenNames.has(normalizedName)) {
      duplicateDocIds.push(docSnap.id)
      duplicateGroups.add(normalizedName)
    } else {
      seenNames.add(normalizedName)
    }
  })

  for (let index = 0; index < duplicateDocIds.length; index += 400) {
    const batch = writeBatch(db)
    duplicateDocIds.slice(index, index + 400).forEach((id) => {
      batch.update(doc(db, 'products', id), { deletedAt: serverTimestamp(), updatedAt: serverTimestamp() })
    })
    await batch.commit()
  }

  return { duplicateCount: duplicateDocIds.length, groupCount: duplicateGroups.size }
}

export const handleCleanDuplicateProducts = async () => {
  if (!window.confirm('คุณต้องการลบรายการสินค้าที่ชื่อซ้ำกันในระบบใช่หรือไม่?')) return

  try {
    const result = await cleanDuplicateProducts()
    if (!result.duplicateCount) {
      alert('ไม่พบสินค้าที่มีชื่อซ้ำกัน')
      return
    }
    alert(`ย้ายสินค้าชื่อซ้ำไปถังขยะแล้ว ${result.duplicateCount} รายการ`)
  } catch (error) {
    console.error('Error cleaning duplicates:', error)
    alert(`เคลียร์สินค้าชื่อซ้ำไม่สำเร็จ: ${error.message}`)
  }
}
