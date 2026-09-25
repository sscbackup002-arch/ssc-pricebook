const listeners = new Set()

export function showToast(message, type = 'info', duration = 3000) {
  if (!message || typeof message !== 'string' && typeof message !== 'number') return

  const toast = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    message: String(message),
    type,
    duration: Number.isFinite(duration) ? Math.max(0, Number(duration)) : 3000
  }

  listeners.forEach((listener) => {
    try {
      listener(toast)
    } catch (error) {
      console.error('Toast listener failed:', error)
    }
  })
}

export function subscribeToToasts(listener) {
  if (typeof listener !== 'function') return () => {}
  listeners.add(listener)
  return () => listeners.delete(listener)
}
