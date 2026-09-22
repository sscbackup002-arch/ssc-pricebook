import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'

export default function PortalPicker({
  label,
  value,
  options,
  placeholder,
  disabled,
  onChange,
  allowAdd = false,
  onAddOption = null,
  addLabel = 'เพิ่มใหม่'
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const uniqueOptions = useMemo(() => [...new Set((options || []).filter(Boolean))], [options])
  const filtered = useMemo(
    () => uniqueOptions.filter((option) => option.toLowerCase().includes(search.trim().toLowerCase())),
    [uniqueOptions, search]
  )

  const choose = (option) => {
    onChange(option)
    setOpen(false)
    setSearch('')
  }

  const handleQuickAdd = async () => {
    const trimmed = search.trim()
    if (!trimmed || !allowAdd || !onAddOption) return
    await onAddOption(trimmed)
    onChange(trimmed)
    setOpen(false)
    setSearch('')
  }

  return <>
    <button type="button" className="portal-picker-trigger" disabled={disabled} onClick={() => !disabled && setOpen(true)}>{value || placeholder}</button>
    {open && createPortal(
      <div className="portal-picker-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
        <section className="portal-picker-modal" role="dialog" aria-modal="true" aria-label={label}>
          <header>
            <strong>{label}</strong>
            <button className="icon-btn" type="button" onClick={() => setOpen(false)} aria-label="ปิด">✕</button>
          </header>

          <div className="portal-picker-add-row">
            <input
              className="search-input"
              autoFocus
              placeholder={allowAdd ? `พิมพ์ชื่อ${label} เพื่อเพิ่มใหม่` : `ค้นหา${label}`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {allowAdd && (
              <button type="button" className="btn btn-primary" disabled={!search.trim()} onClick={handleQuickAdd}>
                + {addLabel}
              </button>
            )}
          </div>

          <div className="portal-picker-list custom-scrollbar">
            {filtered.map((option) => (
              <button type="button" key={option} className={option === value ? 'active' : ''} onClick={() => choose(option)}>
                {option}
              </button>
            ))}
            {filtered.length === 0 && !allowAdd && <p className="muted small">ไม่พบรายการ</p>}
            {filtered.length === 0 && allowAdd && search.trim() && (
              <button type="button" className="portal-picker-quick-add" onClick={handleQuickAdd}>
                เพิ่ม “{search.trim()}”
              </button>
            )}
          </div>
        </section>
      </div>,
      document.body
    )}
  </>
}