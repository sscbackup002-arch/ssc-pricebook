import UnitTierEditor, { emptyLevel } from './UnitTierEditor'

let vid = 0
export function emptyVariant() {
  return { id: `var-${Date.now()}-${vid++}`, number: '', size: '', useOwnPrice: false, levels: null }
}

export default function VariantEditor({ variants, onChange, savedUnits }) {
  const update = (id, patch) => {
    onChange(variants.map((v) => (v.id === id ? { ...v, ...patch } : v)))
  }

  const toggleOwnPrice = (id, checked) => {
    update(id, { useOwnPrice: checked, levels: checked ? [emptyLevel()] : null })
  }

  const remove = (id) => onChange(variants.filter((v) => v.id !== id))
  const add = () => onChange([...variants, emptyVariant()])

  return (
    <div className="variant-editor">
      {variants.map((v) => (
        <div key={v.id} className="variant-row-card">
          <div className="variant-row-top">
            <input
              className="variant-input"
              placeholder="เบอร์ เช่น เบอร์ 8"
              value={v.number}
              onChange={(e) => update(v.id, { number: e.target.value })}
            />
            <input
              className="variant-input"
              placeholder="ขนาด เช่น 5 มม."
              value={v.size}
              onChange={(e) => update(v.id, { size: e.target.value })}
            />
            <button type="button" className="icon-btn danger" onClick={() => remove(v.id)} title="ลบเบอร์นี้">
              ✕
            </button>
          </div>

          <label className="checkbox-field small-checkbox">
            <input
              type="checkbox"
              checked={v.useOwnPrice}
              onChange={(e) => toggleOwnPrice(v.id, e.target.checked)}
            />
            <span>ราคาต่างจากราคาหลัก</span>
          </label>

          {v.useOwnPrice && (
            <UnitTierEditor
              levels={v.levels?.length ? v.levels : [emptyLevel()]}
              onChange={(levels) => update(v.id, { levels })}
              savedUnits={savedUnits}
            />
          )}
        </div>
      ))}

      <button type="button" className="btn btn-ghost" onClick={add}>
        + เพิ่มเบอร์/ไซส์
      </button>
      <p className="hint small">
        ถ้าสินค้านี้มีหลายเบอร์แต่ราคาเดียวกันหมด ไม่ต้องติ๊ก "ราคาต่างจากราคาหลัก" — ระบบจะใช้บันไดราคาหลัก
        ด้านบนกับทุกเบอร์ให้อัตโนมัติ ติ๊กเฉพาะเบอร์ที่ราคาไม่เหมือนใคร
      </p>
    </div>
  )
}
