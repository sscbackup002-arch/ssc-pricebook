import { useState } from 'react'
import PriceLadder from './PriceLadder'
import { formatBaht } from '../utils/format'

export default function VariantList({ product }) {
  const [openId, setOpenId] = useState(null)

  return (
    <div className="variant-list">
      {product.variants.map((v) => {
        const levels = v.useOwnPrice ? v.levels : product.levels
        const cheapest = levels?.[levels.length - 1]
        const label = [v.number, v.size].filter(Boolean).join(' · ') || 'ไม่ระบุเบอร์'
        return (
          <div key={v.id} className="variant-item">
            <button type="button" className="variant-item-head" onClick={() => setOpenId((id) => (id === v.id ? null : v.id))}>
              <span>{label}</span>
              {cheapest ? (
                <span className="status-pill ready">
                  ฿{formatBaht(cheapest.price)} / {cheapest.unitName}
                </span>
              ) : (
                <span className="status-pill pending">ยังไม่ตั้งราคา</span>
              )}
            </button>
            {openId === v.id && (
              <div className="variant-item-body">
                <PriceLadder levels={levels} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
