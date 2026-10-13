import { useState } from 'react'
import { PROMPTPAY_TYPE_LABELS, formatPromptPayId, normalizePromptPayId, promptPayIdType } from '../utils/promptPay'
import Icon from './Icon'

const emptyDraft = { id: '', label: '', bankName: '', bankAccountNumber: '', accountName: '', promptPayId: '' }
const newId = () => `pp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export default function PromptPayAccountsEditor({ accounts, defaultId, onChange, onTest, onInfo }) {
  const [draft, setDraft] = useState(null)
  const type = draft ? promptPayIdType(draft.promptPayId) : null
  const canSave = Boolean(draft && draft.label.trim() && type)
  const activeDefault = accounts.some((account) => account.id === defaultId) ? defaultId : accounts[0]?.id

  const saveDraft = () => {
    if (!canSave) return
    const account = {
      ...draft,
      id: draft.id || newId(),
      label: draft.label.trim(),
      bankName: draft.bankName.trim(),
      bankAccountNumber: draft.bankAccountNumber.trim(),
      accountName: draft.accountName.trim(),
      promptPayId: normalizePromptPayId(draft.promptPayId)
    }
    const next = draft.id ? accounts.map((entry) => (entry.id === account.id ? account : entry)) : [...accounts, account]
    onChange({ accounts: next, defaultId: activeDefault || account.id })
    setDraft(null)
  }

  const remove = (id) => {
    const next = accounts.filter((account) => account.id !== id)
    onChange({ accounts: next, defaultId: next.some((account) => account.id === activeDefault) ? activeDefault : next[0]?.id || '' })
  }

  return (
    <section className="shop-promptpay-setting">
      <div className="settings-section-heading">
        <h4>บัญชีธนาคารสำหรับรับเงิน</h4>
        <button type="button" className="icon-btn" title="ข้อมูลความปลอดภัย" aria-label="ข้อมูลความปลอดภัย" onClick={onInfo}><Icon name="info" /></button>
      </div>
      <p className="muted small">เพิ่มข้อมูลบัญชีธนาคารและ PromptPay ที่ผูกกับบัญชีนั้น เพื่อสร้าง QR ที่สแกนจ่ายผ่านแอปธนาคารได้ (บัญชีที่ติ๊กไว้คือค่าเริ่มต้น)</p>

      {accounts.length === 0 && !draft && <p className="muted small">ยังไม่มีบัญชีธนาคาร</p>}
      <div className="promptpay-account-list" role="radiogroup" aria-label="บัญชีธนาคารค่าเริ่มต้น">
        {accounts.map((account) => (
          <div key={account.id} className={`promptpay-account ${account.id === activeDefault ? 'active' : ''}`}>
            <label className="promptpay-account-main">
              <input type="radio" name="promptpay-default" checked={account.id === activeDefault} onChange={() => onChange({ accounts, defaultId: account.id })} />
              <span>
                <strong>{account.label}</strong>
                <small className="muted">
                  {[account.bankName, account.bankAccountNumber, account.accountName, `${PROMPTPAY_TYPE_LABELS[promptPayIdType(account.promptPayId)]} ${formatPromptPayId(account.promptPayId)}`].filter(Boolean).join(' · ')}
                </small>
              </span>
              {account.id === activeDefault && <em className="promptpay-default-badge">ค่าเริ่มต้น</em>}
            </label>
            <div className="promptpay-account-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onTest(account)}>ทดสอบ QR 1 บาท</button>
              <button type="button" className="btn btn-secondary btn-sm" aria-label={`แก้ไข ${account.label}`} onClick={() => setDraft({ ...emptyDraft, ...account })}>แก้ไข</button>
              <button type="button" className="icon-btn" title="ลบบัญชี" aria-label={`ลบ ${account.label}`} onClick={() => remove(account.id)}><Icon name="delete" /></button>
            </div>
          </div>
        ))}
      </div>

      {draft ? (
        <div className="promptpay-account-form">
          <h5>{draft.id ? 'แก้ไขบัญชีธนาคาร' : 'เพิ่มบัญชีธนาคาร'}</h5>
          <label className="field"><span>ชื่อเรียกบัญชี (จำเป็น)</span><input className="search-input" placeholder="เช่น บัญชีร้าน, กสิกรของเจ้าของ" value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} data-autofocus /></label>
          <label className="field"><span>ธนาคาร (ไม่บังคับ)</span><input className="search-input" placeholder="เช่น ธนาคารกสิกรไทย" value={draft.bankName} onChange={(event) => setDraft({ ...draft, bankName: event.target.value })} /></label>
          <label className="field"><span>เลขที่บัญชีธนาคาร (ไม่บังคับ)</span><input className="search-input" inputMode="numeric" placeholder="กรอกเลขบัญชีเพื่อแสดงให้ลูกค้า" value={draft.bankAccountNumber} onChange={(event) => setDraft({ ...draft, bankAccountNumber: event.target.value })} /></label>
          <label className="field"><span>หมายเลข PromptPay ที่ผูกกับบัญชีนี้ (จำเป็นสำหรับ QR)</span><input className="search-input" inputMode="numeric" placeholder="เบอร์มือถือ / เลขผู้เสียภาษี / e-Wallet" value={draft.promptPayId} onChange={(event) => setDraft({ ...draft, promptPayId: normalizePromptPayId(event.target.value) })} /></label>
          {draft.promptPayId && <p className={type ? 'muted small' : 'error-text'}>{type ? `ตรวจพบ: ${PROMPTPAY_TYPE_LABELS[type]}` : 'ต้องเป็นเบอร์มือถือ 10 หลักขึ้นต้น 0, เลขผู้เสียภาษี/ประชาชน 13 หลัก หรือ e-Wallet 15 หลัก'}</p>}
          <label className="field"><span>ชื่อบัญชี (ไม่บังคับ)</span><input className="search-input" placeholder="ชื่อที่ลูกค้าจะเห็นในแอปธนาคารเพื่อเทียบ" value={draft.accountName} onChange={(event) => setDraft({ ...draft, accountName: event.target.value })} /></label>
          <div className="promptpay-account-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>ยกเลิก</button>
            <button type="button" className="btn btn-primary" onClick={saveDraft} disabled={!canSave}>{draft.id ? 'ตกลง' : 'เพิ่มบัญชี'}</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary" onClick={() => setDraft({ ...emptyDraft })}><Icon name="plus" />เพิ่มบัญชีธนาคาร</button>
      )}
      <p className="muted small">กด "บันทึกบัญชีธนาคาร" ด้านล่างเพื่อบันทึกการเปลี่ยนแปลง</p>
    </section>
  )
}
