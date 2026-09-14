import { collection, getDocs, writeBatch, doc } from 'firebase/firestore';
import { db } from '../firebase'; // adjust path if needed

export const handleCleanDuplicateProducts = async () => {
  if (!confirm('คุณต้องการลบรายการสินค้าที่ชื่อซ้ำกันในระบบใช่หรือไม่?')) return;

  try {
    const querySnapshot = await getDocs(collection(db, 'products'));
    const seenNames = new Set();
    const duplicateDocIds = [];

    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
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

    const batch = writeBatch(db);
    duplicateDocIds.forEach((id) => {
      batch.delete(doc(db, 'products', id));
    });

    await batch.commit();
    alert(`เคลียร์สินค้าซ้ำสำเร็จ ลบไปทั้งหมด ${duplicateDocIds.length} รายการ`);
    window.location.reload();
  } catch (error) {
    console.error('Error cleaning duplicates:', error);
    alert('เกิดข้อผิดพลาดในการลบข้อมูล');
  }
};
