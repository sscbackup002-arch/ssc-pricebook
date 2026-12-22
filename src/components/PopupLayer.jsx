import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

// Shared stack so only the top-most popup reacts to Esc, and body scroll stays locked until the last one closes
const popupStack = []
let lockCount = 0
let savedOverflow = ''

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function lockScroll() {
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  lockCount += 1
}

function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1)
  if (lockCount === 0) document.body.style.overflow = savedOverflow
}

// Mark an element with data-autofocus to receive focus when the popup opens
export default function PopupLayer({ title, description, onClose, onEscape, children, footer, headerContent, className = '' }) {
  const id = useId()
  const titleId = `${id}-title`
  const dialogRef = useRef(null)
  const onCloseRef = useRef(onClose)
  const onEscapeRef = useRef(onEscape)
  onCloseRef.current = onClose
  onEscapeRef.current = onEscape

  useEffect(() => {
    const opener = document.activeElement
    const entry = {}
    popupStack.push(entry)
    lockScroll()

    const dialog = dialogRef.current
    const target = dialog?.querySelector('[data-autofocus]') || dialog
    target?.focus({ preventScroll: true })

    const onKey = (e) => {
      if (popupStack[popupStack.length - 1] !== entry) return
      if (e.key === 'Escape') {
        // keep Esc from reaching the product modal underneath
        e.stopImmediatePropagation()
        e.preventDefault()
        if (onEscapeRef.current) onEscapeRef.current()
        else onCloseRef.current?.()
        return
      }
      if (e.key !== 'Tab' || !dialog) return
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null && !el.closest('[inert]'))
      if (!items.length) {
        e.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)

    return () => {
      document.removeEventListener('keydown', onKey, true)
      const idx = popupStack.indexOf(entry)
      if (idx >= 0) popupStack.splice(idx, 1)
      unlockScroll()
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div
      className="pdm-popup-backdrop"
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        ref={dialogRef}
        className={`pdm-popup ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="pdm-popup-head">
          <div className="pdm-popup-heading">
            <h3 id={titleId}>{title}</h3>
            {description && <p className="pdm-popup-description">{description}</p>}
          </div>
          <button type="button" className="icon-btn pdm-popup-close" onClick={onClose} title="ปิด" aria-label="ปิด">
            <Icon name="close" />
          </button>
          {headerContent && <div className="pdm-popup-head-extra">{headerContent}</div>}
        </div>
        <div className="pdm-popup-body">{children}</div>
        {footer && <div className="pdm-popup-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  )
}
