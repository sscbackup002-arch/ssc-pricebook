import { doc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../firebase'

const defaults = { name: 'สีสกุลไชย' }

export function useShopSettings() {
  const [shop, setShop] = useState(defaults)

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'shop'),
      (snapshot) => setShop({ ...defaults, ...(snapshot.data() || {}) }),
      () => setShop(defaults)
    )
    return unsubscribe
  }, [])

  return shop
}