import { useEffect, useState } from 'react'
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import PopupLayer from './PopupLayer'
import { CostStepMargins } from './CostMargin'
import { round2 } from '../utils/tierPricing'
import { formatBaht } from '../utils/format'

// Parses a non-negative decimal field; null when empty or invalid
const parseNonNegative = (text) => {
  if (text === '' || text === null || text === undefined) return null
  const n = Number(text)
  return Number.isFinite(n) && n >= 0 ? n : null
}

// Admin/editor only. Cost doc access is also locked by Firestore rules.
export default function CostMarginPopup({ productId, levels, pricing, unitName, baseUnitName, onClose }) {
  const [cost, setCost] = useState('')
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [markup, setMarkup] = useState('')
  const [basis, setBasis] = useState('cost') // 'cost' | 'price'

  useEffect(() => {
    let cancelled = false
    getDoc(doc(db, 'products', productId, 'private', 'cost'))
      .then((snap) => {
        if (cancelled) return
        if (snap.exists()) {
          setCost(String(snap.data().cost ?? ''))
          setSaved(snap.data().cost ?? null)
        }
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [productId])

  const save = async () => {
    setSaving(true)
    const value = Number(cost) || 0
    try {
      await setDoc(doc(db, 'products', productId, 'private', 'cost'), { cost: value, updatedAt: serverTimestamp() })
      setSaved(value)
    } finally {
      setSaving(false)
    }
  }

  const costValue = parseNonNegative(cost)
  const percent = parseNonNegative(markup)
  const percentTooHigh = basis === 'price' && percent !== null && percent >= 100

  let sellPrice = null
  if (costValue !== null && percent !== null && !percentTooHigh) {
    sellPrice = round2(basis === 'cost' ? costValue * (1 + percent / 100) : costValue / (1 - percent / 100))
  }

  const profitPerPiece = sellPrice !== null ? round2(sellPrice - costValue) : null
  const currentMargin =
    costValue > 0 && pricing.perBase > 0
      ? basis === 'cost'
        ? ((pricing.perBase - costValue) / costValue) * 100
        : ((pricing.perBase - costValue) / pricing.perBase) * 100
      : null

  return (
    <PopupLayer title="ต้นทุน/กำไร" onClose={onClose}>
      {loading ? (
        <p className="muted small">กำลังโหลดต้นทุน...</p>
      ) : (
        <>
          <div className="pdm-field">
            <label htmlFor="pdm-cost">① ต้นทุน (฿ ต่อ {baseUnitName})</label>
            <div className="pdm-field-row">
              <input
                id="pdm-cost"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                data-autofocus
              />
              <button type="button" className="btn btn-ghost" onClick={save} disabled={saving || costValue === null}>
                {saving ? 'กำลังบันทึก...' : 'บันทึกต้นทุน'}
              </button>
            </div>
            {saved !== null && <p className="pdm-field-hint">ต้นทุนที่บันทึกไว้: ฿{formatBaht(saved)}</p>}
          </div>

          <div className="pdm-field">
            <label htmlFor="pdm-markup">② กำไร (%)</label>
            <input
              id="pdm-markup"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={markup}
              onChange={(e) => setMarkup(e.target.value)}
              aria-invalid={percentTooHigh}
            />
            <div className="pdm-basis" role="group" aria-label="คิดกำไรจาก">
              <span>คิดกำไรจาก:</span>
              <button type="button" className={basis === 'cost' ? 'active' : ''} aria-pressed={basis === 'cost'} onClick={() => setBasis('cost')}>
                ต้นทุน
              </button>
              <button type="button" className={basis === 'price' ? 'active' : ''} aria-pressed={basis === 'price'} onClick={() => setBasis('price')}>
                ราคาขาย
              </button>
            </div>
            {percentTooHigh && <p className="pdm-field-error" role="alert">กำไรเมื่อคิดจากราคาขายต้องน้อยกว่า 100%</p>}
          </div>

          <div className="pdm-field">
            <span className="pdm-label">③ ราคาขายที่คำนวณได้ (฿ ต่อ {baseUnitName})</span>
            <output className="pdm-output" aria-live="polite">{sellPrice === null ? '-' : `฿${formatBaht(sellPrice)}`}</output>
          </div>

          <div className="pdm-summary">
            <p>
              <span>กำไรต่อ {baseUnitName}</span>
              <b>{profitPerPiece === null ? '-' : `฿${formatBaht(profitPerPiece)}`}</b>
            </p>
            {profitPerPiece !== null && !pricing.isBaseUnit && (
              <p>
                <span>× {pricing.baseUnitsPerUnit}</span>
                <b>= ฿{formatBaht(round2(profitPerPiece * pricing.baseUnitsPerUnit))} / {unitName}</b>
              </p>
            )}
            <p className="pdm-summary-ref">
              <span>ราคาขายปัจจุบันของ Step นี้ ฿{formatBaht(pricing.perBase)}/{baseUnitName}</span>
              <b>{currentMargin === null ? '= -' : `= กำไร ${formatBaht(round2(currentMargin))}%`}</b>
            </p>
          </div>

          <details className="pdm-details">
            <summary>กำไรของทุก Step</summary>
            {costValue > 0 ? (
              <CostStepMargins levels={levels} cost={costValue} />
            ) : (
              <p className="muted small">กรอกต้นทุนเพื่อดูกำไรของทุก Step</p>
            )}
          </details>
          <p className="hint small">ข้อมูลต้นทุนนี้เห็นเฉพาะแอดมิน/คนปรับราคาเท่านั้น ถูกล็อกไว้ระดับฐานข้อมูล</p>
        </>
      )}
    </PopupLayer>
  )
}
