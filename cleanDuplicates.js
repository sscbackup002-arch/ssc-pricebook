
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, writeBatch, doc } from 'firebase/firestore';

// 1. นำ Firebase Config ของคุณมาวางตรงนี้
const firebaseConfig = {
	apiKey: "YOUR_API_KEY",
	authDomain: "YOUR_AUTH_DOMAIN",
	projectId: "YOUR_PROJECT_ID",
	storageBucket: "YOUR_STORAGE_BUCKET",
	messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
	appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function cleanDuplicateProducts() {
	console.log("🔍 กำลังดึงข้อมูลสินค้าทั้งหมดจาก Firestore...");
  
	const querySnapshot = await getDocs(collection(db, 'products'));
	const seenNames = new Set();
	const duplicateDocIds = [];

	querySnapshot.forEach((docSnap) => {
		const data = docSnap.data();
		// ตัดช่องว่าง และแปลงเป็นตัวพิมพ์เล็กเพื่อเทียบชื่อซ้ำ
		const normalizedName = (data.name || '').trim().toLowerCase();

		if (!normalizedName) return;

		if (seenNames.has(normalizedName)) {
			duplicateDocIds.push(docSnap.id);
		} else {
			seenNames.add(normalizedName);
		}
	});

	if (duplicateDocIds.length === 0) {
		console.log("✨ ไม่พบรายการสินค้าชื่อซ้ำในระบบ");
		return;
	}

	console.log(`⚠️ พบสินค้าชื่อซ้ำ ${duplicateDocIds.length} รายการ กำลังลบ...`);

	// แบ่งลบทีละ 500 รายการ (ข้อจำกัดของ Firestore Batch)
	for (let i = 0; i < duplicateDocIds.length; i += 500) {
		const batch = writeBatch(db);
		const chunk = duplicateDocIds.slice(i, i + 500);
    
		chunk.forEach((id) => {
			batch.delete(doc(db, 'products', id));
		});

		await batch.commit();
	}

	console.log(`✅ ลบสินค้าซ้ำเรียบร้อยแล้วทั้งหมด ${duplicateDocIds.length} รายการ!`);
}

cleanDuplicateProducts().catch(console.error);
