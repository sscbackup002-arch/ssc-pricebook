import { createContext, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged, signInAnonymously, signOut } from 'firebase/auth'
import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined = ยังไม่รู้สถานะ, null = sign-in ไม่สำเร็จ
  const [profile, setProfile] = useState(undefined) // undefined = ยังไม่รู้, null = ยังไม่มี session (ต้องใส่ PIN)
  const [error, setError] = useState('')

  // ล็อกอินแบบไม่ระบุตัวตน (ฟรี ไม่ต้องใช้ Blaze) เพื่อให้มี request.auth สำหรับ Firestore Rules
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        setUser(u)
      } else {
        signInAnonymously(auth).catch(() => setUser(null))
      }
    })
    return unsub
  }, [])

  // ฟัง session ของอุปกรณ์นี้แบบเรียลไทม์ — ถ้ายังไม่เคยใส่ PIN หรือ session ถูกลบ จะกลับไปหน้า PIN ทันที
  useEffect(() => {
    if (!user) {
      setProfile(user === null ? null : undefined)
      return
    }
    const ref = doc(db, 'sessions', user.uid)
    const unsub = onSnapshot(
      ref,
      async (snap) => {
        try {
          if (!snap.exists()) {
            setProfile(null)
            return
          }
          const session = snap.data()
          const staffSnap = await getDoc(doc(db, 'staff', session.pin))
          const staff = staffSnap.exists() ? staffSnap.data() : null
          if (!staff || staff.active === false || staff.role !== session.role) {
            await deleteDoc(ref).catch(() => {})
            setProfile(null)
            setError('เซสชันหมดอายุ กรุณาใส่ PIN ใหม่')
            return
          }
          setError('')
          setProfile({ ...session, name: staff.name || session.name || '', role: staff.role })
        } catch (error) {
          setProfile(null)
          setError('เซสชันไม่พร้อมใช้งาน กรุณาใส่ PIN ใหม่')
        }
      },
      () => {
        setProfile(null)
        setError('เซสชันหมดอายุ กรุณาใส่ PIN ใหม่')
      }
    )
    return unsub
  }, [user])

  const loginWithPin = async (pin) => {
    setError('')
    try {
      if (!user) {
        setError('ระบบยังไม่พร้อม กรุณาลองใหม่อีกครั้ง')
        return false
      }
      const staffSnap = await getDoc(doc(db, 'staff', pin))
      if (!staffSnap.exists() || staffSnap.data().active === false) {
        setError('PIN ไม่ถูกต้อง หรือถูกปิดใช้งานแล้ว')
        return false
      }
      const staff = staffSnap.data()
      await setDoc(doc(db, 'sessions', user.uid), {
        pin,
        role: staff.role,
        name: staff.name || '',
        loggedInAt: serverTimestamp()
      })
      return true
    } catch (e) {
      setError('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
      return false
    }
  }

  const logout = async () => {
    if (user) {
      await deleteDoc(doc(db, 'sessions', user.uid)).catch(() => {})
    }
    await signOut(auth).catch(() => {})
  }

  return (
    <AuthContext.Provider value={{ user, profile, loginWithPin, logout, error }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
