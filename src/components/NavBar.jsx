import { useEffect, useState } from 'react'
import Icon from './Icon'

export default function NavBar({ tab, setTab, onAdd, items, showAdd }) {
  const [keyboardOpen, setKeyboardOpen] = useState(false)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return undefined

    const initialHeight = Math.max(window.innerHeight, viewport.height)
    let frameId = 0
    let resizeObserver
    let lastKeyboardState = false
    const updateKeyboardState = () => {
      cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(() => {
        const focusedElement = document.activeElement
        const hasTextFocus = focusedElement instanceof HTMLElement && (
          focusedElement.isContentEditable ||
          focusedElement.tagName === 'INPUT' ||
          focusedElement.tagName === 'TEXTAREA'
        )
        const keyboardIsOpen = hasTextFocus && initialHeight - viewport.height > 150
        if (keyboardIsOpen !== lastKeyboardState) {
          lastKeyboardState = keyboardIsOpen
          setKeyboardOpen(keyboardIsOpen)
        }
      })
    }
    viewport.addEventListener('resize', updateKeyboardState)
    window.addEventListener('resize', updateKeyboardState)
    document.addEventListener('focusin', updateKeyboardState)
    document.addEventListener('focusout', updateKeyboardState)
    resizeObserver = new ResizeObserver(updateKeyboardState)
    resizeObserver.observe(document.documentElement)
    updateKeyboardState()
    return () => {
      cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      viewport.removeEventListener('resize', updateKeyboardState)
      window.removeEventListener('resize', updateKeyboardState)
      document.removeEventListener('focusin', updateKeyboardState)
      document.removeEventListener('focusout', updateKeyboardState)
    }
  }, [])

  return (
    <nav className={`navbar${keyboardOpen ? ' keyboard-hidden' : ''}`} aria-label="เมนูหลัก">
      {showAdd && (
        <button type="button" className="nav-add" onClick={onAdd} title="เพิ่มสินค้า">
          +
        </button>
      )}
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={`nav-item ${tab === it.id ? 'active' : ''}`}
          onClick={() => setTab(it.id)}
          aria-current={tab === it.id ? 'page' : undefined}
          aria-label={it.id === 'pos' ? `${it.label} มี ${Number(it.badge) || 0} รายการ` : undefined}
        >
          <span className="nav-icon">
            <Icon name={it.icon} size={22} active={tab === it.id} />
          </span>
          <span className="nav-label">{it.label}</span>
          {it.id === 'pos' && Number(it.badge) > 0 && (
            <span className="nav-badge">{it.badge > 99 ? '99+' : it.badge}</span>
          )}
        </button>
      ))}
    </nav>
  )
}
