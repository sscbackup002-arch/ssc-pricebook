import { collection, getDocs, writeBatch, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase'; // adjust path if needed

export const handleCleanDuplicateProducts = async () => {
  if (!confirm('คุณต้องการลบรายการสินค้าที่ชื่อซ้ำกันในระบบใช่หรือไม่?')) return;

  try {
    const querySnapshot = await getDocs(collection(db, 'products'));
    const seenNames = new Set();
    const duplicateDocIds = [];

    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.deletedAt) return;
      const normalizedName = (data.name || '').trim().toLowerCase();

      if (!normalizedName) return;

      if (seenNames.has(normalizedName)) {
        duplicateDocIds.push(docSnap.id);
      } else {
        seenNames.add(normalizedName);
      }
    });

    if (duplicateDocIds.length === 0) {
      alert('ไม่พบสินค้าที่มีชื่อซ้ำกัน');
      return;
    }

    for (let index = 0; index < duplicateDocIds.length; index += 400) {
      const batch = writeBatch(db);
      duplicateDocIds.slice(index, index + 400).forEach((id) => {
        batch.update(doc(db, 'products', id), { deletedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      });
      await batch.commit();
    }
    alert(`ย้ายสินค้าชื่อซ้ำไปถังขยะแล้ว ${duplicateDocIds.length} รายการ`);
  } catch (error) {
    console.error('Error cleaning duplicates:', error);
    alert(`เคลียร์สินค้าชื่อซ้ำไม่สำเร็จ: ${error.message}`);
  }
};
