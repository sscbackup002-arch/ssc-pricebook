import { useEffect, useState } from 'react'
import { subscribeToToasts } from '../utils/toast'

const typeClasses = {
  success: 'toast toast-success',
  error: 'toast toast-error',
  info: 'toast toast-info'
}

export default function ToastContainer() {
  const [items, setItems] = useState([])

  useEffect(() => {
    let mounted = true
    const unsubscribe = subscribeToToasts((toast) => {
      if (!mounted) return

      const id = toast.id
      setItems((current) => [...current, { ...toast, closing: false }])

      if (toast.duration > 0) {
        globalThis.setTimeout(() => {
          if (!mounted) return
          setItems((current) => current.map((item) => (
            item.id === id ? { ...item, closing: true } : item
          )))

          globalThis.setTimeout(() => {
            if (!mounted) return
            setItems((current) => current.filter((item) => item.id !== id))
          }, 260)
        }, toast.duration)
      }
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  return (
    <div className="toast-container" aria-live="polite" aria-atomic="true">
      {items.map((item) => (
        <div key={item.id} className={`${typeClasses[item.type] || typeClasses.info} ${item.closing ? 'toast-closing' : ''}`}>
          <span className="toast-icon" aria-hidden="true">
            {item.type === 'success' ? '✓' : item.type === 'error' ? '!' : 'i'}
          </span>
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  )
}
