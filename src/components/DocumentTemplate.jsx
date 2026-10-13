import { formatBaht } from '../utils/format'
import { useEffect, useState } from 'react'
import { useShopSettings } from '../utils/shopSettings'
import { promptPayPayload, resolvePromptPayAccount } from '../utils/promptPay'

function usePromptPayQr(enabled, shop, amount) {
  const [qr, setQr] = useState('')
  const account = enabled ? resolvePromptPayAccount(shop) : null
  const id = account?.promptPayId || ''
  const value = Math.round((Number(amount) || 0) * 100) / 100
  useEffect(() => {
    let cancelled = false
    if (!id || value <= 0) { setQr(''); return undefined }
    import('qrcode').then((module) => {
      const QRCode = module.default || module
      return QRCode.toDataURL(promptPayPayload(id, value), { errorCorrectionLevel: 'M', margin: 4, width: 240, color: { dark: '#16171f', light: '#ffffff' } })
    }).then((url) => { if (!cancelled) setQr(url) }).catch(() => { if (!cancelled) setQr('') })
    return () => { cancelled = true }
  }, [id, value])
  return { qr, account }
}

const typeLabels = {
  order: 'Invoice / ใบแจ้งหนี้',
  quote: 'Quotation / ใบเสนอราคา',
  goods_receipt: 'Goods Receipt / ใบรับสินค้า',
  receipt: 'Receipt / ใบเสร็จรับเงิน',
  sale: 'Sales Receipt / ใบเสร็จรับเงิน'
}

function formatDate(value) {
  if (!value) return '-'
  const date = value?.toDate ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('th-TH')
}

export default function DocumentTemplate({ document, profile, type, pageIndex = 0, totalPages = 1, pageItems }) {
  const shop = useShopSettings()
  const items = pageItems ?? document?.items ?? []
  const subtotal = Number(document?.total) || items.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 0), 0)
  const discount = Number(document?.discount) || 0
  const tax = Number(document?.tax) || 0
  const grandTotal = Math.max(0, subtotal - discount + tax)
  const resolvedType = type || document?.type
  const title = typeLabels[resolvedType] || 'Document / เอกสาร'
  const isReceiptStyle = resolvedType === 'receipt' || resolvedType === 'sale'
  const { qr: promptPayQr, account: promptPayAccount } = usePromptPayQr(Boolean(document?.includePromptPayQr) && !isReceiptStyle, shop, grandTotal)
  const bankAccountName = promptPayAccount?.accountName || promptPayAccount?.bankAccountName || shop.bankAccountName
  const bankAccountNumber = promptPayAccount?.bankAccountNumber || shop.bankAccountNumber

  return (
    <article className={`document-template${isReceiptStyle ? ' receipt-document-template' : ''}${totalPages > 1 ? ' multi-page-document' : ''}`} aria-label={`${title} ${totalPages > 1 ? `หน้า ${pageIndex + 1}` : ''}`}>
      <header className="document-template-header">
        <div className="document-brand">
          <span className="document-logo">h</span>
          <div>
            <strong>{shop.name}</strong>
            <span>{shop.address || 'สีสกุลไชย'}</span>
          </div>
        </div>
        <div className="document-title-block">
          <h1>{title}</h1>
          <p>ผู้จัดทำ: {document?.createdByName || document?.soldByName || profile?.name || '-'}</p>
          <p>วันที่: {formatDate(document?.issuedAt || document?.createdAt)}</p>
        </div>
      </header>

      {isReceiptStyle ? (
        <section className="document-meta-grid receipt-meta-grid">
          <div className="document-info-block receipt-box">
            <h2>ข้อมูลลูกค้า / ผู้ซื้อ</h2>
            <p><b>ชื่อ:</b> <span>{document?.partyName || '-'}</span></p>
            <p><b>ที่อยู่:</b> <span>{document?.partyAddress || '-'}</span></p>
            <p><b>เลขผู้เสียภาษี:</b> <span>{document?.customerTaxId || '-'}</span></p>
            <p><b>อีเมล:</b> <span>{document?.partyEmail || '-'}</span></p>
            <p><b>ผู้ติดต่อ:</b> <span>{document?.contactName || document?.partyName || '-'}</span></p>
            <p><b>โทรศัพท์:</b> <span>{document?.partyPhone || '-'}</span></p>
          </div>
          <div className="document-info-block receipt-box">
            <h2>ข้อมูลเอกสาร</h2>
            <p><b>เลขที่เอกสาร:</b> <span>{document?.number || document?.id || '-'}</span></p>
            <p><b>วันที่ออก:</b> <span>{formatDate(document?.issuedAt || document?.createdAt)}</span></p>
            <p><b>วันครบกำหนด:</b> <span>{formatDate(document?.dueDate)}</span></p>
            <p><b>อ้างอิง:</b> <span>{document?.reference || '-'}</span></p>
            <p><b>ผู้ออกเอกสาร:</b> <span>{shop.name}</span></p>
            <p><b>ผู้จัดทำ:</b> <span>{document?.createdByName || profile?.name || '-'}</span></p>
            <p><b>โทร / อีเมล:</b> <span>{document?.sellerPhone || shop.phone || '-'} / {document?.sellerEmail || shop.email || '-'}</span></p>
            <p><b>เลขผู้เสียภาษี:</b> <span>{document?.sellerTaxId || shop.taxId || '-'}</span></p>
          </div>
        </section>
      ) : (
        <section className="document-meta-grid">
          <div className="document-info-block">
            <h2>ข้อมูลลูกค้า / ผู้ซื้อ</h2>
            <p><b>ชื่อ:</b> {document?.partyName || '-'}</p>
            <p><b>ที่อยู่:</b> {document?.partyAddress || '-'}</p>
            <p><b>เลขผู้เสียภาษี:</b> {document?.customerTaxId || '-'}</p>
            <p><b>อีเมล:</b> {document?.partyEmail || '-'}</p>
            <p><b>ผู้ติดต่อ:</b> {document?.contactName || document?.partyName || '-'}</p>
            <p><b>โทรศัพท์:</b> {document?.partyPhone || '-'}</p>
          </div>
          <div className="document-info-block">
            <h2>ข้อมูลเอกสารและผู้ออก</h2>
            <p><b>เลขที่เอกสาร:</b> {document?.number || document?.id || '-'}</p>
            <p><b>วันที่ออก:</b> {formatDate(document?.issuedAt || document?.createdAt)}</p>
            <p><b>วันครบกำหนด:</b> {formatDate(document?.dueDate)}</p>
            <p><b>อ้างอิง:</b> {document?.reference || '-'}</p>
            <p><b>ผู้ออกเอกสาร:</b> {shop.name}</p>
            <p><b>ผู้จัดทำ:</b> {document?.createdByName || profile?.name || '-'}</p>
            <p><b>โทร / อีเมล:</b> {document?.sellerPhone || shop.phone || '-'} / {document?.sellerEmail || shop.email || '-'}</p>
            <p><b>เลขผู้เสียภาษี:</b> {document?.sellerTaxId || shop.taxId || '-'}</p>
          </div>
        </section>
      )}

      <div className="document-body-area">
        <table className="document-items-table">
          <thead>
            <tr>
              <th className="center">ลำดับ</th>
              <th>รายการสินค้า</th>
              <th className="number">จำนวน</th>
              <th className="number">ราคาต่อหน่วย</th>
              <th className="number">หน่วยนับ</th>
              <th className="number">ราคารวม</th>
            </tr>
          </thead>
          <tbody>
            {items.length ? items.map((item, index) => {
              const piecesPerUnit = Number(item.piecesPerUnit || item.baseUnitsPerUnit || 1)
              const perPiece = Number(item.baseUnitPrice ?? item.unitPrice ?? (Number(item.price) / piecesPerUnit)) || 0
              const unitPrice = Number(item.price) || 0
              const lineTotal = Math.round(unitPrice * (Number(item.qty) || 0) * 100) / 100
              const unitLabel = item.unitName || item.baseUnitName || 'หน่วย'
              return (
                <tr key={`${item.key || item.productId || item.name}-${index}`}>
                  <td className="center">{index + 1}</td>
                  <td className="document-item-name">{item.name || item.productName || '-'}{item.variantLabel ? ` (${item.variantLabel})` :                   ''}{piecesPerUnit > 1 && <small style={{ display: 'block', opacity: 0.7 }}>฿{formatBaht(perPiece)} / {item.baseUnitName || 'หน่วยย่อย'}</small>}</td>
                  <td className="number">{item.qty || 0}</td>
                  <td className="number">{formatBaht(unitPrice)}</td>
                  <td className="number">{unitLabel}</td>
                  <td className="number">{formatBaht(lineTotal)}</td>
                </tr>
              )
            }) : <tr><td colSpan="6" className="empty-document-row">ไม่มีรายการสินค้า</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="document-footer-lock">
        <section className="document-summary-grid">
          <div className="document-notes"><h2>หมายเหตุ</h2><p>{document?.note || '-'}</p><p>* สินค้าบางรายการอาจยังไม่รวมภาษีมูลค่าเพิ่ม</p><h2>เงื่อนไข / ช่องทางการชำระเงิน</h2><p>{document?.paymentTerms || `โอนเข้าบัญชี ${shop.name}`}</p><p>ธนาคาร: {promptPayAccount?.bankName || shop.bankName || '____________________'}</p><p>ชื่อบัญชี: {bankAccountName || '____________________'}</p><p>เลขที่บัญชี: {bankAccountNumber || '____________________'}</p>{promptPayQr && <div className="document-promptpay-qr"><img src={promptPayQr} alt="QR พร้อมเพย์" /><div><b>สแกนจ่ายด้วยพร้อมเพย์</b><span>{promptPayAccount?.accountName || shop.name}</span><span>ยอด {formatBaht(grandTotal)} บาท</span></div></div>}</div>
          <div className="document-totals"><p><span>ราคารวม</span><b>{formatBaht(subtotal)}</b></p><p><span>ภาษีมูลค่าเพิ่ม (7%)</span><b>{formatBaht(tax)}</b></p><p><span>ส่วนลด</span><b>- {formatBaht(discount)}</b></p><p className="grand-total"><span>ยอดรวมสุทธิ</span><b>{formatBaht(grandTotal)}</b></p><p className="amount-words"><b>จำนวนเงินตัวอักษร:</b> {document?.amountInWords || '-'}</p></div>
        </section>

        <footer className="document-signatures"><div><span>ผู้รับเอกสาร / ผู้จัดการ</span><i /><small>ลงชื่อ ........................................ วันที่ ....................</small></div><div><span>ผู้อนุมัติ / ผู้จัดการฝ่ายขาย</span><i /><small>ลงชื่อ ........................................ วันที่ ....................</small></div></footer>
      </div>
    </article>
  )
}
