const PROMPTPAY_AID = 'A000000677010111'

function tlv(tag, value) {
  const text = String(value)
  return `${tag}${String(text.length).padStart(2, '0')}${text}`
}

export function normalizePromptPayId(value) {
  return String(value || '').replace(/\D/g, '')
}

export function promptPayIdType(value) {
  const id = normalizePromptPayId(value)
  if (/^0\d{9}$/.test(id)) return 'mobile'
  if (/^\d{13}$/.test(id)) return 'tax-id'
  if (/^\d{15}$/.test(id)) return 'e-wallet'
  return null
}

export function formatPromptPayId(value) {
  const id = normalizePromptPayId(value)
  if (id.length < 5) return id
  return `${id.slice(0, 3)}••••${id.slice(-3)}`
}

export const PROMPTPAY_TYPE_LABELS = { mobile: 'เบอร์มือถือ', 'tax-id': 'เลขผู้เสียภาษี/ประชาชน', 'e-wallet': 'e-Wallet' }

// Accounts live in shop.promptPayAccounts; the legacy single shop.promptPayId is read as one account.
export function getPromptPayAccounts(shop) {
  const accounts = (Array.isArray(shop?.promptPayAccounts) ? shop.promptPayAccounts : [])
    .filter((account) => account && promptPayIdType(account.promptPayId))
    .map((account) => ({ ...account, promptPayId: normalizePromptPayId(account.promptPayId) }))
  if (accounts.length) return accounts
  if (promptPayIdType(shop?.promptPayId)) {
    return [{ id: 'default', label: 'บัญชีหลัก', accountName: '', promptPayId: normalizePromptPayId(shop.promptPayId) }]
  }
  return []
}

export function resolvePromptPayAccount(shop, selectedId) {
  const accounts = getPromptPayAccounts(shop)
  return accounts.find((account) => account.id === selectedId)
    || accounts.find((account) => account.id === shop?.promptPayDefaultId)
    || accounts[0]
    || null
}

export function crc16CcittFalse(value) {
  let crc = 0xffff
  for (const character of String(value)) {
    crc ^= character.charCodeAt(0) << 8
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function normalizePromptPayAmount(value) {
  if (value === undefined || value === null || value === '') return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0.01 || amount > 99999999.99) {
    throw new Error('ยอดพร้อมเพย์ต้องอยู่ระหว่าง ฿0.01 ถึง ฿99,999,999.99')
  }
  return Math.round(amount * 100) / 100
}

export function promptPayPayload(idValue, amountValue) {
  const id = normalizePromptPayId(idValue)
  const type = promptPayIdType(id)
  if (!type) throw new Error('หมายเลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก เลขผู้เสียภาษี 13 หลัก หรือ e-Wallet 15 หลัก')

  const amount = normalizePromptPayAmount(amountValue)
  const merchantId = type === 'mobile' ? `0066${id.slice(1)}` : id
  const merchantTag = type === 'mobile' ? '01' : type === 'tax-id' ? '02' : '03'
  const merchantAccount = tlv('00', PROMPTPAY_AID) + tlv(merchantTag, merchantId)
  const payload = [
    tlv('00', '01'),
    tlv('01', amount === null ? '11' : '12'),
    tlv('29', merchantAccount),
    tlv('53', '764'),
    ...(amount === null ? [] : [tlv('54', amount.toFixed(2))]),
    tlv('58', 'TH'),
    '6304'
  ].join('')

  return `${payload}${crc16CcittFalse(payload)}`
}
