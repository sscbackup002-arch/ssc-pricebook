import { useState } from 'react'

let uid = 0
const nextId = () => `lvl-${Date.now()}-${uid++}`

export function emptyLevel() {
  return { id: nextId(), unitName: '', price: '', qtyToNext: '' }
}

// levels: [{id, unitName, price, qtyToNext}] เรียงจากหน่วยใหญ่สุด -> เล็กสุด (หน่วยฐาน)
export default function UnitTierEditor({ levels, onChange, savedUnits }) {
  const update = (id, patch) => {
    onChange(levels.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  const remove = (id) => {
    onChange(levels.filter((l) => l.id !== id))
  }

  const addLevel = () => {
    onChange([...levels, emptyLevel()])
  }

  return (
    <div className="tier-editor">
      <div className="tier-header">
        <span>หน่วย</span>
        <span>ราคา (บาท)</span>
        <span>เท่ากับกี่หน่วยถัดไป</span>
        <span></span>
      </div>

      {levels.map((lvl, i) => {
        const isLast = i === levels.length - 1
        return (
          <div className="tier-row" key={lvl.id}>
            <input
              list="saved-units"
              className="tier-unit-input"
              placeholder="เช่น ลัง / โหล / ชิ้น"
              value={lvl.unitName}
              onChange={(e) => update(lvl.id, { unitName: e.target.value })}
            />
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
            {!isLast ? (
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
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => remove(lvl.id)}
              disabled={levels.length <= 1}
              title="ลบหน่วยนี้"
            >
              ✕
            </button>
          </div>
        )
      })}

      <datalist id="saved-units">
        {(savedUnits || []).map((u) => (
          <option key={u.id} value={u.name} />
        ))}
      </datalist>

      <button type="button" className="btn btn-ghost" onClick={addLevel}>
        + เพิ่ม Step หน่วย/ราคา
      </button>
      <p className="hint small">
        เรียงจากหน่วยใหญ่สุดไปเล็กสุด เช่น แพ็ค → แถว → ม้วน แล้วระบุว่า 1
        หน่วยนี้เท่ากับกี่หน่วยถัดไป ระบบจะคำนวณราคาต่อหน่วยฐานให้อัตโนมัติ
      </p>
    </div>
  )
}
