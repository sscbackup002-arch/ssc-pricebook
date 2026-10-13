import { useEffect, useState } from 'react'
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { formatBaht } from '../utils/format'
import { round2, tierPricing } from '../utils/tierPricing'

// Margin of every price step against a per-base-unit cost
export function CostStepMargins({ levels, cost }) {
  if (!(cost > 0) || !levels?.length) return null
  return (
    <div className="stack" style={{ gap: 6 }}>
      {levels.map((l) => {
        const { perBase, baseUnitsPerUnit } = tierPricing(l, levels)
        if (perBase <= 0) return null
        const margin = ((perBase - cost) / perBase) * 100
        const profitPerUnit = round2((perBase - cost) * baseUnitsPerUnit)
        return (
          <div key={l.id} className="calc-line">
            <span>กำไรต่อ {l.unitName}</span>
            <span className={margin < 0 ? 'margin-negative' : 'margin-positive'}>
              {margin.toFixed(1)}% (฿{formatBaht(profitPerUnit)})
            </span>
          </div>
        )
      })}
    </div>
  )
}

export default function CostMargin({ productId, levels }) {
  const [cost, setCost] = useState('')
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getDoc(doc(db, 'products', productId, 'private', 'cost')).then((snap) => {
      if (cancelled) return
      if (snap.exists()) {
        setCost(String(snap.data().cost ?? ''))
        setSaved(snap.data().cost ?? null)
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [productId])

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    const value = Number(cost) || 0
    await setDoc(doc(db, 'products', productId, 'private', 'cost'), {
      cost: value,
      updatedAt: serverTimestamp()
    })
    setSaved(value)
    setSaving(false)
  }

  if (loading) return <p className="muted small">กำลังโหลดต้นทุน...</p>

  return (
    <div className="cost-box">
      <form onSubmit={save} className="calc-form">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder={`ต้นทุนต่อ ${levels?.[levels.length - 1]?.unitName || 'หน่วยฐาน'} (บาท)`}
          value={cost}
          onChange={(e) => setCost(e.target.value)}
        />
        <button type="submit" className="btn btn-ghost" disabled={saving}>
          {saving ? 'กำลังบันทึก...' : 'บันทึกต้นทุน'}
        </button>
      </form>

      <CostStepMargins levels={levels} cost={saved} />
      <p className="hint small">ข้อมูลต้นทุนนี้เห็นเฉพาะแอดมิน/คนปรับราคาเท่านั้น ถูกล็อกไว้ระดับฐานข้อมูล</p>
    </div>
  )
}
