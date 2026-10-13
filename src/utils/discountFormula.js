import { round2 } from './tierPricing'

// 'compound': every percent is taken from the latest remaining amount.
// 'additive' (future option): every percent is taken from the starting amount.
export const PERCENT_STACKING = 'compound'

const NUMBER = /(\d+(?:\.\d+)?|\.\d+)(%?)/y
const MAX_TOKENS = 20

const stripInput = (text) => String(text ?? '').replace(/％/g, '%').replace(/[\s,]/g, '')

// Returns { tokens, error }. Separator is "+" or nothing when the previous token ends with "%".
export function parseDiscountFormula(text) {
  const s = stripInput(text)
  const tokens = []
  if (!s) return { tokens, error: null }

  let i = 0
  while (i < s.length) {
    if (tokens.length) {
      if (s[i] === '+') {
        i++
      } else if (!tokens[tokens.length - 1].isPercent) {
        return { tokens: [], error: `ใช้อักขระ "${s[i]}" ไม่ได้ ใช้ได้เฉพาะตัวเลข % และ +` }
      }
    }

    NUMBER.lastIndex = i
    const m = NUMBER.exec(s)
    if (!m) {
      const ch = s[i]
      return {
        tokens: [],
        error: ch === '+' || ch === undefined
          ? 'หลังเครื่องหมาย + ต้องมีตัวเลข'
          : `ใช้อักขระ "${ch}" ไม่ได้ ใช้ได้เฉพาะตัวเลข % และ +`
      }
    }

    const value = Number(m[1])
    const isPercent = m[2] === '%'
    if (isPercent && value > 100) return { tokens: [], error: 'เปอร์เซ็นต์ต้องอยู่ระหว่าง 0–100' }
    tokens.push({ value, isPercent, label: `${m[1]}${isPercent ? '%' : ''}` })
    i = NUMBER.lastIndex

    if (tokens.length > MAX_TOKENS) return { tokens: [], error: `ใส่ส่วนลดได้ไม่เกิน ${MAX_TOKENS} รายการ` }
  }
  return { tokens, error: null }
}

// Applies tokens left to right, rounding to 2 decimals at every step.
export function applyDiscounts(baseAmount, tokens) {
  const base = Math.max(0, round2(baseAmount))
  let remaining = base
  const steps = []
  let warning = null

  for (const t of tokens) {
    let discount
    if (t.isPercent) {
      const basis = PERCENT_STACKING === 'additive' ? base : remaining
      discount = Math.min(remaining, round2((basis * t.value) / 100))
    } else {
      discount = Math.min(remaining, round2(t.value))
      if (t.value > remaining) warning = 'ยอดคงเหลือไม่พอให้หักบาท จึงหักเท่าที่มี ราคาสุทธิเป็น ฿0'
    }
    remaining = Math.max(0, round2(remaining - discount))
    steps.push({ label: t.label, discount, remaining })
  }

  const totalDiscount = round2(base - remaining)
  return {
    base,
    steps,
    totalDiscount,
    totalPercent: base > 0 ? round2((totalDiscount / base) * 100) : 0,
    net: remaining,
    warning
  }
}
