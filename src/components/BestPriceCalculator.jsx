import { useState } from 'react'
import { cheapestCombo, MAX_COMBO_QTY } from '../utils/priceOptimizer'
import { formatBaht } from '../utils/format'

export default function BestPriceCalculator({ levels }) {
  const [qty, setQty] = useState('')
  const [result, setResult] = useState(undefined)
  const baseUnitName = levels?.[levels.length - 1]?.unitName || 'หน่วย'

  const calc = (e) => {
    e.preventDefault()
    setResult(cheapestCombo(levels, qty))
  }

  return (
    <div className="calc-box">
      <form onSubmit={calc} className="calc-form">
        <input
          type="number"
          inputMode="numeric"
          min="1"
          max={MAX_COMBO_QTY}
          placeholder={`ต้องการกี่ ${baseUnitName}`}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          คำนวณ
        </button>
      </form>

      {result && (
        <div className="calc-result">
          {result.items.map((it) => (
            <div key={it.unitName} className="calc-line">
              <span>
                {it.unitName} × {it.count}
              </span>
              <span>฿{formatBaht(it.price * it.count)}</span>
            </div>
          ))}
          <div className="calc-total">
            <span>
              รวม ({result.totalBaseUnits} {result.baseUnitName}
              {result.extraBaseUnits > 0 ? ` เกินมา ${result.extraBaseUnits}` : ''})
            </span>
            <span>฿{formatBaht(result.totalPrice)}</span>
          </div>
          {result.savings > 0 && (
            <p className="calc-savings">
              ประหยัดกว่าซื้อทีละ {baseUnitName} ฿{formatBaht(result.savings)}
            </p>
          )}
        </div>
      )}
      {result === null && (
        <p className="muted small">
          {Number(qty) > MAX_COMBO_QTY ? `คำนวณได้ไม่เกิน ${MAX_COMBO_QTY.toLocaleString('th-TH')} ${baseUnitName}` : 'คำนวณไม่ได้ ลองใส่จำนวนใหม่'}
        </p>
      )}
    </div>
  )
}
