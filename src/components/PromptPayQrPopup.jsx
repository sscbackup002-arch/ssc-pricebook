import { useEffect, useMemo, useRef, useState } from 'react'
import { formatBaht } from '../utils/format'
import { formatPromptPayId, getPromptPayAccounts, normalizePromptPayAmount, promptPayPayload, resolvePromptPayAccount } from '../utils/promptPay'
import PopupLayer from './PopupLayer'
import Icon from './Icon'

function makeQrImage(payload, size = 320) {
  return import('qrcode').then((module) => {
    const QRCode = module.default || module
    return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: size,
    color: { dark: '#16171f', light: '#ffffff' }
    })
  })
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function createPaymentImage(qrImage, shopName, amount, account) {
  const image = new Image()
  image.src = qrImage
  await image.decode()

  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 1240
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#1c1e26'
  context.textAlign = 'center'
  context.font = '600 46px system-ui, sans-serif'
  context.fillText(shopName || 'ร้านค้า', canvas.width / 2, 90)
  context.font = '700 64px system-ui, sans-serif'
  context.fillText(amount === null ? 'ไม่ระบุยอด' : `฿${formatBaht(amount)}`, canvas.width / 2, 180)
  context.drawImage(image, 160, 230, 640, 640)
  context.font = '500 34px system-ui, sans-serif'
  context.fillText('สแกนด้วยแอปธนาคาร', canvas.width / 2, 930)
  context.fillStyle = '#6b7280'
  context.font = '400 26px system-ui, sans-serif'
  context.fillText(new Date().toLocaleString('th-TH'), canvas.width / 2, 990)
  const bankDetails = [account?.bankName, account?.bankAccountNumber && `เลขบัญชี ${account.bankAccountNumber}`].filter(Boolean).join(' · ')
  if (bankDetails) context.fillText(bankDetails, canvas.width / 2, 1050, canvas.width - 80)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('สร้างรูปภาพไม่สำเร็จ'))), 'image/png'))
}

export default function PromptPayQrPopup({ shop, total, documentKind, canEdit, onClose, onConfirmPayment }) {
  const accounts = useMemo(() => getPromptPayAccounts(shop), [shop])
  const [accountId, setAccountId] = useState(() => resolvePromptPayAccount(shop)?.id || '')
  const account = useMemo(() => resolvePromptPayAccount(shop, accountId), [shop, accountId])
  const bankName = account?.bankName || shop?.bankName || ''
  const bankAccountNumber = account?.bankAccountNumber || shop?.bankAccountNumber || ''
  const accountName = account?.accountName || shop?.bankAccountName || ''
  const paymentAccount = { ...account, bankName, bankAccountNumber }
  const [amountMode, setAmountMode] = useState('fixed')
  const [amountInput, setAmountInput] = useState(total.toFixed(2))
  const [qrImage, setQrImage] = useState('')
  const [error, setError] = useState('')
  const [paidConfirmed, setPaidConfirmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  const wakeLock = useRef(null)

  const amount = useMemo(() => {
    try {
      return amountMode === 'fixed' ? normalizePromptPayAmount(amountInput) : null
    } catch {
      return null
    }
  }, [amountInput, amountMode])
  const payload = useMemo(() => {
    try {
      return promptPayPayload(account?.promptPayId, amount)
    } catch (payloadError) {
      return ''
    }
  }, [amount, account?.promptPayId])
  const differsFromCart = amountMode === 'fixed' && amount !== null && Math.abs(amount - total) > 0.004

  useEffect(() => {
    let active = true
    setQrImage('')
    setError('')
    if (!payload) return undefined
    makeQrImage(payload)
      .then((image) => { if (active) setQrImage(image) })
      .catch((loadError) => { if (active) setError(`สร้าง QR ไม่สำเร็จ: ${loadError.message}`) })
    return () => { active = false }
  }, [payload])

  useEffect(() => () => {
    if (wakeLock.current) wakeLock.current.release().catch(() => {})
  }, [])

  const saveImage = async () => {
    if (!qrImage) return
    downloadBlob(await createPaymentImage(qrImage, shop?.name, amount, paymentAccount), `promptpay-${Date.now()}.png`)
  }

  const shareImage = async () => {
    if (!qrImage) return
    const file = new File([await createPaymentImage(qrImage, shop?.name, amount, paymentAccount)], 'promptpay-qr.png', { type: 'image/png' })
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      await navigator.share({ title: `QR รับเงิน ฿${amount === null ? '' : formatBaht(amount)}`, files: [file] }).catch(() => {})
      return
    }
    await saveImage()
  }

  const copyImage = async () => {
    if (!qrImage) return
    try {
      const blob = await createPaymentImage(qrImage, shop?.name, amount, paymentAccount)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    } catch {
      await saveImage()
    }
  }

  const openFullScreen = async () => {
    setFullScreen(true)
    if ('wakeLock' in navigator) {
      try {
        wakeLock.current = await navigator.wakeLock.request('screen')
      } catch {
        // Wake Lock can be unavailable due to browser power policy; the QR remains usable.
      }
    }
  }

  const closeFullScreen = () => {
    setFullScreen(false)
    if (wakeLock.current) {
      wakeLock.current.release().catch(() => {})
      wakeLock.current = null
    }
  }

  const confirmPayment = async () => {
    if (!paidConfirmed || !canEdit || saving) return
    setSaving(true)
    try {
      await onConfirmPayment({ paymentMethod: 'promptpay', paidAmount: amount ?? total, paymentAccountLabel: account?.label || '' })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PopupLayer
        title="QR รับเงิน"
        description="ระบุยอดรับเงินได้เอง พร้อมแสดงข้อมูลบัญชีธนาคารให้ลูกค้า"
        onClose={onClose}
        className="promptpay-popup"
        footer={documentKind === 'receipt' && canEdit ? (
          <button type="button" className="btn btn-primary" onClick={confirmPayment} disabled={!paidConfirmed || saving || !payload}>
            {saving ? 'กำลังบันทึก...' : 'ยืนยันรับเงินแล้ว'}
          </button>
        ) : undefined}
      >
        <div className="promptpay-controls">
          {accounts.length > 1 && <label className="field"><span>รับเงินเข้าบัญชี</span>
            <select className="search-input" value={account?.id || ''} onChange={(event) => setAccountId(event.target.value)}>
              {accounts.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} · {entry.bankName || formatPromptPayId(entry.promptPayId)}</option>)}
            </select>
          </label>}
          <div className="segmented-control" role="group" aria-label="รูปแบบยอดชำระ">
            <button type="button" className={amountMode === 'fixed' ? 'active' : ''} onClick={() => setAmountMode('fixed')}>ระบุยอด</button>
            <button type="button" className={amountMode === 'open' ? 'active' : ''} onClick={() => setAmountMode('open')}>ไม่ระบุยอด</button>
          </div>
          {amountMode === 'fixed' && <label className="field"><span>ยอดรับเงิน (บาท)</span><input inputMode="decimal" value={amountInput} onChange={(event) => setAmountInput(event.target.value)} /></label>}
          {amountMode === 'fixed' && amount === null && <p className="error-text">กรอกยอดระหว่าง ฿0.01 ถึง ฿99,999,999.99</p>}
          {total > 0 && differsFromCart && <p className="warning-text">ยอด QR ต่างจากยอดสุทธิในตะกร้า (฿{formatBaht(total)})</p>}
        </div>

        <section className="promptpay-qr-card" aria-live="polite">
          <strong>{shop?.name || 'ร้านค้า'}</strong>
          <span className="promptpay-amount">{amount === null ? 'ไม่ระบุยอด' : `฿${formatBaht(amount)}`}</span>
          <span className="muted small">{account?.label ? `${account.label} · ` : ''}พร้อมเพย์ {formatPromptPayId(account?.promptPayId)}{accountName ? ` · ${accountName}` : ''}</span>
          {(bankName || bankAccountNumber) && <span className="muted small">{[bankName, bankAccountNumber && `เลขบัญชี ${bankAccountNumber}`].filter(Boolean).join(' · ')}</span>}
          {qrImage ? <img className="promptpay-qr-image" src={qrImage} alt={`QR พร้อมเพย์ ${amount === null ? 'ไม่ระบุยอด' : `${formatBaht(amount)} บาท`}`} /> : <div className="promptpay-qr-loading">{error ? 'สร้าง QR ไม่สำเร็จ' : amountMode === 'fixed' && amount === null ? 'กรอกยอดเงินเพื่อสร้าง QR' : 'กำลังสร้าง QR…'}</div>}
          <span className="muted small">สแกนด้วยแอปธนาคาร</span>
        </section>
        {error && <p className="error-text" role="alert">{error}</p>}

        <div className="promptpay-actions">
          <button type="button" className="btn btn-secondary" onClick={openFullScreen} disabled={!qrImage}><Icon name="expand" />แสดงเต็มจอ</button>
          <button type="button" className="btn btn-secondary" onClick={saveImage} disabled={!qrImage}><Icon name="download" />บันทึกรูป</button>
          {'share' in navigator && <button type="button" className="btn btn-secondary" onClick={shareImage} disabled={!qrImage}><Icon name="share" />แชร์</button>}
          <button type="button" className="icon-btn" title="คัดลอกรูป" aria-label="คัดลอกรูป QR" onClick={copyImage} disabled={!qrImage}><Icon name="copy" /></button>
        </div>

        {documentKind === 'receipt' && canEdit && <label className="promptpay-confirm"><input type="checkbox" checked={paidConfirmed} onChange={(event) => setPaidConfirmed(event.target.checked)} />ตรวจแล้วว่าเงินเข้าบัญชีร้าน (ไม่ดูจากสลิปอย่างเดียว)</label>}
        {documentKind === 'receipt' && !canEdit && <p className="muted small">บัญชีนี้ไม่มีสิทธิ์ยืนยันรับเงินหรือบันทึกการขาย</p>}
      </PopupLayer>
      {fullScreen && <PopupLayer title="QR เต็มจอ" onClose={closeFullScreen} className="promptpay-fs">
        <button type="button" className="promptpay-fullscreen" onClick={closeFullScreen} aria-label="แตะเพื่อปิด QR เต็มจอ" data-autofocus>
          <span>{shop?.name || 'ร้านค้า'}</span>
          <strong>{amount === null ? 'ไม่ระบุยอด' : `฿${formatBaht(amount)}`}</strong>
          {(bankName || bankAccountNumber) && <small>{[bankName, bankAccountNumber && `เลขบัญชี ${bankAccountNumber}`].filter(Boolean).join(' · ')}</small>}
          {qrImage && <img src={qrImage} alt="" />}
          <small>แตะที่ใดก็ได้เพื่อปิด</small>
        </button>
      </PopupLayer>}
    </>
  )
}
