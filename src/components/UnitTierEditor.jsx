import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import PortalPicker from './PortalPicker'
import { uniqueByName } from '../utils/productTaxonomy'

let uid = 0
const nextId = () => `lvl-${Date.now()}-${uid++}`

export function emptyLevel() {
  return { id: nextId(), unitName: '', price: '', qtyToNext: '' }
}

// levels: [{id, unitName, price, qtyToNext}] เรียงจากหน่วยใหญ่สุด -> เล็กสุด (หน่วยฐาน) — ลำดับจริงในข้อมูลไม่เปลี่ยน แค่กลับด้านตอนแสดงผล
export default function UnitTierEditor({ levels, onChange, savedUnits }) {
  const unitOptions = uniqueByName(savedUnits || []).map((unit) => (typeof unit === 'string' ? unit : unit?.name || '')).filter(Boolean)

  const update = (id, patch) => {
    onChange(levels.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  const remove = (id) => {
    onChange(levels.filter((l) => l.id !== id))
  }

  const addLevel = () => {
    onChange([emptyLevel(), ...levels])
  }

  const handleQuickAddUnit = async (nextName) => {
    const trimmed = (nextName || '').trim()
    if (!trimmed) return
    const exists = unitOptions.some((name) => name.trim().toLowerCase() === trimmed.toLowerCase())
    if (exists) return

    await addDoc(collection(db, 'units'), {
      name: trimmed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    })
  }

  const displayLevels = [...levels].reverse()

  return (
    <div className="tier-editor">
      <div className="tier-header">
        <span>หน่วย</span>
        <span>ราคา (บาท)</span>
        <span>เท่ากับกี่หน่วยด้านบน</span>
        <span></span>
      </div>

      {displayLevels.map((lvl, i) => {
        const isBase = i === 0
        return (
          <div className="tier-row" key={lvl.id}>
            <div className="tier-unit-field">
              <span className="tier-cell-label">หน่วย</span>
              <PortalPicker
                label="เลือกหน่วยนับ"
                placeholder="เลือกหน่วยนับ"
                options={unitOptions}
                value={lvl.unitName}
                onChange={(unitName) => update(lvl.id, { unitName })}
                allowAdd
                onAddOption={handleQuickAddUnit}
                addLabel="เพิ่มหน่วย"
              />
            </div>
            <div className="tier-price-field">
              <span className="tier-cell-label">ราคา (บาท)</span>
              <div className="tier-price-input">
                <span className="prefix">฿</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  value={lvl.price}
                  onChange={(e) => update(lvl.id, { price: e.target.value })}
                />
              </div>
            </div>
            <div className="tier-quantity-field">
              <span className="tier-cell-label">เท่ากับกี่หน่วยด้านบน</span>
              {!isBase ? (
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  placeholder="จำนวน"
                  value={lvl.qtyToNext}
                  onChange={(e) => update(lvl.id, { qtyToNext: e.target.value })}
                />
              ) : (
                <span className="muted small base-tag">หน่วยฐาน</span>
              )}
            </div>
            <button
              type="button"
              className="icon-btn danger tier-remove"
              onClick={() => remove(lvl.id)}
              disabled={levels.length <= 1}
              title="ลบหน่วยนี้"
            >
              ✕
            </button>
          </div>
        )
      })}

      <button type="button" className="btn btn-ghost" onClick={addLevel}>
        + เพิ่ม Step หน่วย/ราคา
      </button>
      <p className="hint small">
        หน่วยฐาน (ราคาเริ่มต้น) อยู่บนสุดเสมอ กด "+ เพิ่ม Step" เพื่อเพิ่มหน่วยที่ใหญ่กว่าต่อท้ายด้านล่าง เช่น
        ม้วน (หน่วยฐาน) → แถว → แพ็ค แล้วระบุว่า 1 หน่วยนี้เท่ากับกี่หน่วยด้านบน (หน่วยย่อยกว่า) ระบบจะคำนวณราคาต่อหน่วยฐานให้อัตโนมัติ
      </p>
    </div>
  )
}
