import { createContext, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithCustomToken, signOut } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { auth, functions } from '../firebase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined = ยังไม่รู้สถานะ, null = ยังไม่ล็อกอิน
  const [profile, setProfile] = useState(null) // { role, staffId, name }
  const [error, setError] = useState('')

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        setUser(null)
        setProfile(null)
        return
      }
      try {
        const result = await u.getIdTokenResult(true)
        setProfile({
          role: result.claims.role || 'guest',
          staffId: result.claims.staffId || null,
          name: u.displayName || ''
        })
        setUser(u)
      } catch (e) {
        setUser(null)
        setProfile(null)
      }
    })
    return unsub
  }, [])

  const loginWithPin = async (pin) => {
    setError('')
    try {
      const call = httpsCallable(functions, 'loginWithPin')
      const res = await call({ pin })
      await signInWithCustomToken(auth, res.data.token)
      return true
    } catch (e) {
      setError(mapAuthError(e))
      return false
    }
  }

  const logout = () => signOut(auth)

  return (
    <AuthContext.Provider value={{ user, profile, loginWithPin, logout, error }}>
      {children}
    </AuthContext.Provider>
  )
}

function mapAuthError(e) {
  switch (e.code) {
    case 'functions/not-found':
      return 'PIN ไม่ถูกต้อง หรือถูกปิดใช้งานแล้ว'
    case 'functions/invalid-argument':
      return e.message || 'รูปแบบ PIN ไม่ถูกต้อง'
    case 'functions/unavailable':
      return 'เชื่อมต่อระบบไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต'
    default:
      return 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  }
}

export const useAuth = () => useContext(AuthContext)
