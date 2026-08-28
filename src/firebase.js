import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getFunctions } from 'firebase/functions'

// ตั้งค่า Firebase ของคุณ — นำค่าจาก Firebase Console มาใส่ในไฟล์ .env
// (ดูวิธีทำใน README.md หัวข้อ "ตั้งค่า Firebase")
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
// ถ้า deploy Cloud Functions ไปที่ region อื่น ให้ใส่ region ตรงนี้ให้ตรงกัน เช่น getFunctions(app, 'asia-southeast1')
export const functions = getFunctions(app)

