import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'
import { showToast } from '../utils/toast'
import PopupLayer from './PopupLayer'

const PUBLIC_FIELDS = ['name', 'category', 'note', 'image', 'levels', 'variants', 'code', 'number', 'size']
const RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
// Each item can write up to 2 docs (product + public copy), so 200 items keep a batch at <= 400 writes
const BATCH_ITEMS = 200
const PAGE_SIZE = 30
const WARN_DAYS = 3

const deletedMs = (p) => p.deletedAt?.toMillis?.() || 0
const daysLeftFromMs = (ms) => Math.max(0, RETENTION_DAYS - Math.floor((Date.now() - ms) / DAY_MS))
const dayKey = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const thaiDate = (ms) => new Date(ms).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th')

async function restoreProducts(products) {
  for (let i = 0; i < products.length; i += BATCH_ITEMS) {
    const batch = writeBatch(db)
    products.slice(i, i + BATCH_ITEMS).forEach((p) => {
      batch.update(doc(db, 'products', p.id), { deletedAt: null, deletedBy: null, updatedAt: serverTimestamp() })
      if (p.shareEnabled) {
        const publicDoc = {}
        PUBLIC_FIELDS.forEach((k) => (publicDoc[k] = p[k] ?? null))
        publicDoc.updatedAt = serverTimestamp()
        batch.set(doc(db, 'public_products', p.id), publicDoc)
      }
    })
    await batch.commit()
  }
}

async function purgeProducts(products) {
  for (let i = 0; i < products.length; i += BATCH_ITEMS) {
    const batch = writeBatch(db)
    products.slice(i, i + BATCH_ITEMS).forEach((p) => {
      batch.delete(doc(db, 'products', p.id))
      batch.delete(doc(db, 'public_products', p.id))
    })
    await batch.commit()
  }
}

function PurgeConfirm({ count, busy, onConfirm, onClose }) {
  const [typed, setTyped] = useState('')
  return (
    <PopupLayer title="ยืนยันลบถาวร" onClose={onClose}>
      <p className="pdm-trash-warn">จะลบ {count} รายการถาวร ย้อนกลับไม่ได้อีกแล้ว</p>
      <label className="pdm-trash-confirm-field">
        <span className="small muted">พิมพ์คำว่า “ลบ” เพื่อยืนยัน</span>
        <input data-autofocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="ลบ" autoComplete="off" />
      </label>
      <div className="pdm-trash-confirm-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>ยกเลิก</button>
        <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy || typed.trim() !== 'ลบ'}>
          {busy ? 'กำลังลบ...' : `ลบถาวร (${count})`}
        </button>
      </div>
    </PopupLayer>
  )
}

function TrashPopup({ items, isAdmin, profile, onClose }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('expiring')
  const [selected, setSelected] = useState(() => new Set())
  const [groupOpen, setGroupOpen] = useState({})
  const [shown, setShown] = useState({})
  const [menuOpen, setMenuOpen] = useState(false)
  const [purgeTarget, setPurgeTarget] = useState(null)
  const [busy, setBusy] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  // Drop selections for items that no longer exist (restored/purged)
  useEffect(() => {
    setSelected((cur) => {
      const ids = new Set(items.map((p) => p.id))
      const next = new Set([...cur].filter((id) => ids.has(id)))
      return next.size === cur.size ? cur : next
    })
  }, [items])

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase()
    if (!kw) return items
    return items.filter((p) => `${p.name || ''} ${p.code || ''}`.toLowerCase().includes(kw))
  }, [items, search])

  const groups = useMemo(() => {
    if (sort === 'name') {
      return [{ key: 'all', ms: 0, left: null, items: [...filtered].sort(byName) }]
    }
    const map = new Map()
    filtered.forEach((p) => {
      const key = dayKey(deletedMs(p))
      if (!map.has(key)) map.set(key, { key, ms: deletedMs(p), items: [] })
      map.get(key).items.push(p)
    })
    return [...map.values()]
      .sort((a, b) => a.ms - b.ms)
      .map((g) => ({ key: g.key, ms: g.ms, left: daysLeftFromMs(g.ms), items: g.items.sort(byName) }))
  }, [filtered, sort])

  const isOpen = (g, index) => {
    if (search.trim()) return groupOpen[g.key] ?? true
    return groupOpen[g.key] ?? index === 0
  }

  const toggleOne = (id) => setSelected((cur) => {
    const next = new Set(cur)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const allShownSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id))
  const toggleAllShown = () => setSelected((cur) => {
    const next = new Set(cur)
    if (allShownSelected) filtered.forEach((p) => next.delete(p.id))
    else filtered.forEach((p) => next.add(p.id))
    return next
  })

  const selectedItems = items.filter((p) => selected.has(p.id))

  const doRestore = async (list) => {
    if (!list.length || busy) return
    setBusy(true)
    try {
      await restoreProducts(list)
      await logActivity({
        action: 'restore',
        entityType: 'product',
        entityName: list.length === 1 ? list[0].name : `สินค้า ${list.length} รายการ`,
        details: list.length === 1 ? '' : `กู้คืน ${list.length} รายการ`,
        profile
      })
      showToast(list.length === 1 ? `กู้คืน "${list[0].name}" แล้ว` : `กู้คืน ${list.length} รายการแล้ว`, 'success')
      setSelected((cur) => {
        const next = new Set(cur)
        list.forEach((p) => next.delete(p.id))
        return next
      })
    } catch (error) {
      showToast(`กู้คืนไม่สำเร็จ: ${error.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const restoreAll = () => {
    if (!items.length) return
    setMenuOpen(false)
    if (confirm(`กู้คืนสินค้าทั้งหมด ${items.length} รายการหรือไม่?`)) doRestore(items)
  }

  const doPurge = async () => {
    if (!purgeTarget?.length || !isAdmin) return
    setBusy(true)
    try {
      await purgeProducts(purgeTarget)
      await logActivity({
        action: 'purge',
        entityType: 'product',
        entityName: purgeTarget.length === 1 ? purgeTarget[0].name : `สินค้า ${purgeTarget.length} รายการ`,
        details: purgeTarget.length === 1 ? '' : `ลบถาวร ${purgeTarget.length} รายการ`,
        profile
      })
      showToast(`ลบถาวร ${purgeTarget.length} รายการแล้ว`, 'success')
      setPurgeTarget(null)
    } catch (error) {
      showToast(`ลบถาวรไม่สำเร็จ: ${error.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const renderRow = (p) => (
    <li key={p.id} className="pdm-trash-row">
      <label className="pdm-trash-check">
        <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleOne(p.id)} aria-label={`เลือก ${p.name}`} />
      </label>
      <span className="pdm-trash-name">
        {p.name}
        {p.code ? <small className="muted"> · {p.code}</small> : null}
      </span>
      <button type="button" className="icon-btn pdm-trash-restore" onClick={() => doRestore([p])} disabled={busy} title="กู้คืน" aria-label={`กู้คืน ${p.name}`}>
        ↩
      </button>
    </li>
  )

  return (
    <PopupLayer title={`ถังขยะ (${items.length})`} description="รายการที่ลบจะถูกเก็บไว้ 30 วันก่อนลบถาวรอัตโนมัติ" onClose={onClose} className="pdm-trash-popup">
      <div className="pdm-trash-toolbar">
        <div className="pdm-trash-search-row">
          <input
            className="pdm-trash-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อ / รหัส"
            data-autofocus
          />
          <div className="pdm-trash-menu" ref={menuRef}>
            <button type="button" className="icon-btn pdm-trash-more" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu" aria-expanded={menuOpen} aria-label="เมนูเพิ่มเติม">
              ⋯
            </button>
            {menuOpen && (
              <div className="pdm-trash-menu-list" role="menu">
                <button type="button" role="menuitem" onClick={restoreAll} disabled={!items.length || busy}>กู้คืนทั้งหมด</button>
                {isAdmin && (
                  <button type="button" role="menuitem" className="pdm-trash-menu-danger" onClick={() => { setMenuOpen(false); setPurgeTarget(items) }} disabled={!items.length || busy}>
                    ลบถาวรทั้งหมด
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="pdm-trash-meta-row">
          <span className="small muted">ทั้งหมด {items.length} รายการ{search.trim() ? ` · พบ ${filtered.length}` : ''}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="เรียงตาม">
            <option value="expiring">ใกล้หมดอายุก่อน</option>
            <option value="name">ชื่อ ก-ฮ</option>
          </select>
        </div>
        {filtered.length > 0 && (
          <button type="button" className="btn btn-ghost pdm-trash-selectall" onClick={toggleAllShown}>
            {allShownSelected ? 'ยกเลิกเลือกทั้งหมดที่แสดง' : `เลือกทั้งหมดที่แสดง (${filtered.length})`}
          </button>
        )}
      </div>

      <div className="pdm-trash-list">
        {items.length === 0 && <p className="pdm-trash-empty">ถังขยะว่าง</p>}
        {items.length > 0 && filtered.length === 0 && <p className="pdm-trash-empty">ไม่พบรายการที่ค้นหา</p>}
        {groups.map((g, index) => {
          if (!g.items.length) return null
          const open = g.left === null ? true : isOpen(g, index)
          const limit = shown[g.key] || PAGE_SIZE
          return (
            <section key={g.key} className="pdm-trash-group">
              {g.left !== null && (
                <button
                  type="button"
                  className={`pdm-trash-group-head${g.left <= WARN_DAYS ? ' is-warn' : ''}`}
                  aria-expanded={open}
                  onClick={() => setGroupOpen((cur) => ({ ...cur, [g.key]: !open }))}
                >
                  <span>ลบเมื่อ {thaiDate(g.ms)} · {g.items.length} รายการ · เหลืออีก {g.left} วัน</span>
                  <span aria-hidden="true">{open ? '▾' : '▸'}</span>
                </button>
              )}
              {open && (
                <>
                  <ul className="pdm-trash-rows">{g.items.slice(0, limit).map(renderRow)}</ul>
                  {g.items.length > limit && (
                    <button type="button" className="btn btn-ghost pdm-trash-more-btn" onClick={() => setShown((cur) => ({ ...cur, [g.key]: limit + PAGE_SIZE }))}>
                      แสดงเพิ่ม ({g.items.length - limit})
                    </button>
                  )}
                </>
              )}
            </section>
          )
        })}
      </div>

      {selectedItems.length > 0 && (
        <div className="pdm-trash-bar">
          <button type="button" className="btn btn-primary" onClick={() => doRestore(selectedItems)} disabled={busy}>
            กู้คืนที่เลือก ({selectedItems.length})
          </button>
          {isAdmin && (
            <button type="button" className="btn btn-danger" onClick={() => setPurgeTarget(selectedItems)} disabled={busy}>
              ลบถาวรที่เลือก ({selectedItems.length})
            </button>
          )}
        </div>
      )}

      {purgeTarget && <PurgeConfirm count={purgeTarget.length} busy={busy} onConfirm={doPurge} onClose={() => !busy && setPurgeTarget(null)} />}
    </PopupLayer>
  )
}

export default function TrashBin({ openInitially = false, onClose: onCloseProp }) {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [trashed, setTrashed] = useState([])
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(openInitially)
  const purgedRef = useRef(false)

  useEffect(() => {
    const q = query(collection(db, 'products'), where('deletedAt', '!=', null))
    return onSnapshot(
      q,
      (snap) => {
        setTrashed(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.deletedAt))
        setReady(true)
      },
      () => setReady(true)
    )
  }, [])

  const cutoff = Date.now() - RETENTION_DAYS * DAY_MS
  const items = useMemo(() => trashed.filter((p) => deletedMs(p) >= cutoff), [trashed, cutoff])

  // Auto-purge expired items once per visit; admin only, failures stay silent
  useEffect(() => {
    if (!ready || !isAdmin || purgedRef.current) return
    purgedRef.current = true
    const expired = trashed.filter((p) => deletedMs(p) < cutoff)
    if (!expired.length) return
    purgeProducts(expired)
      .then(() => logActivity({ action: 'purge', entityType: 'product', entityName: `สินค้า ${expired.length} รายการ`, details: `ลบอัตโนมัติ ${expired.length} รายการที่เกิน ${RETENTION_DAYS} วัน`, profile }))
      .catch(() => {})
  }, [ready, isAdmin, trashed, cutoff, profile])

  return (
    <div className="pdm-trash-card">
      {!openInitially && <div className="pdm-trash-card-text">
        <h3>🗑️ ถังขยะ ({items.length})</h3>
        <p className="muted small">เก็บไว้ {RETENTION_DAYS} วันก่อนลบถาวรอัตโนมัติ</p>
      </div>}
      {!openInitially && <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>เปิด Popup</button>}
      {open && <TrashPopup items={items} isAdmin={isAdmin} profile={profile} onClose={() => { setOpen(false); onCloseProp?.() }} />}
    </div>
  )
}
