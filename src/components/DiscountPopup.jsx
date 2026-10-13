import { useMemo, useState } from 'react'
import PopupLayer from './PopupLayer'
import { applyDiscounts, parseDiscountFormula } from '../utils/discountFormula'
import { round2 } from '../utils/tierPricing'
import { formatBaht } from '../utils/format'

// defaultBase = selected step total x quantity in the product modal
export default function DiscountPopup({ defaultBase, unitName, baseUnitsPerUnit, qty, baseUnitName, onClose }) {
  const [formula, setFormula] = useState('')
  const [baseText, setBaseText] = useState(null)
  const [copied, setCopied] = useState(false)

  const baseValue = baseText === null ? defaultBase : Number(baseText)
  const baseValid = Number.isFinite(baseValue) && baseValue >= 0

  const { tokens, error } = useMemo(() => parseDiscountFormula(formula), [formula])
  const result = useMemo(
    () => (baseValid && tokens.length && !error ? applyDiscounts(baseValue, tokens) : null),
    [baseValid, baseValue, tokens, error]
  )

  const pieces = baseUnitsPerUnit > 1 ? baseUnitsPerUnit * qty : null
  const perPiece = result && pieces ? round2(result.net / pieces) : null

  const summary = result
    ? [
        `ราคาตั้งต้น ฿${formatBaht(result.base)}`,
        `สูตรส่วนลด ${tokens.map((t) => t.label).join(' + ')}`,
        ...result.steps.map((s) => `  ${s.label}: ลด ฿${formatBaht(s.discount)} คงเหลือ ฿${formatBaht(s.remaining)}`),
        `ส่วนลดรวม ฿${formatBaht(result.totalDiscount)} (${formatBaht(result.totalPercent)}%)`,
        `ราคาสุทธิ ฿${formatBaht(result.net)}`,
        ...(perPiece !== null ? [`ราคาสุทธิต่อ ${baseUnitName} ฿${formatBaht(perPiece)}`] : [])
      ].join('\n')
    : ''

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary)
    } catch {
      const area = document.createElement('textarea')
      area.value = summary
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  return (
    <PopupLayer title="คำนวณส่วนลด" onClose={onClose}>
      <div className="pdm-field">
        <label htmlFor="pdm-discount-formula">สูตรส่วนลด</label>
        <input
          id="pdm-discount-formula"
          type="text"
          autoComplete="off"
          placeholder="เช่น 10%+5%+50"
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          aria-invalid={Boolean(error)}
          data-autofocus
        />
        {error ? (
          <p className="pdm-field-error" role="alert">{error}</p>
        ) : (
          <p className="pdm-field-hint">ตัวอย่าง: 10%+5% · 10%5% · 100+50 · 10%+50+5%+20 (ลดทีละขั้นจากซ้ายไปขวา)</p>
        )}
      </div>

      <div className="pdm-field">
        <label htmlFor="pdm-discount-base">ราคาตั้งต้น (฿)</label>
        <div className="pdm-field-row">
          <input
            id="pdm-discount-base"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={baseText === null ? String(defaultBase) : baseText}
            onChange={(e) => setBaseText(e.target.value)}
            aria-invalid={!baseValid}
          />
          <button type="button" className="btn btn-ghost" onClick={() => setBaseText(null)} disabled={baseText === null}>
            รีเซ็ต
          </button>
        </div>
        {!baseValid && <p className="pdm-field-error" role="alert">ราคาตั้งต้นต้องเป็นตัวเลขไม่ติดลบ</p>}
        <p className="pdm-field-hint">ค่าเริ่มต้น = ราคาของ {qty} {unitName || 'หน่วย'}</p>
      </div>

      {result && (
        <div className="pdm-result">
          <table className="pdm-table">
            <thead>
              <tr>
                <th>สูตร</th>
                <th className="num">ลดไป ฿</th>
                <th className="num">คงเหลือ ฿</th>
              </tr>
            </thead>
            <tbody>
              {result.steps.map((s, i) => (
                <tr key={i}>
                  <td>{s.label}</td>
                  <td className="num">{formatBaht(s.discount)}</td>
                  <td className="num">{formatBaht(s.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.warning && <p className="pdm-field-error" role="alert">{result.warning}</p>}
          <div className="pdm-summary">
            <p><span>ส่วนลดรวม</span><b>฿{formatBaht(result.totalDiscount)} ({formatBaht(result.totalPercent)}%)</b></p>
            <p className="pdm-summary-net"><span>ราคาสุทธิ</span><b>฿{formatBaht(result.net)}</b></p>
            {perPiece !== null && <p><span>ราคาสุทธิต่อ {baseUnitName}</span><b>฿{formatBaht(perPiece)}</b></p>}
          </div>
          <button type="button" className="btn btn-ghost pdm-copy" onClick={copy} aria-live="polite">
            {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกสรุป'}
          </button>
        </div>
      )}
    </PopupLayer>
  )
}
