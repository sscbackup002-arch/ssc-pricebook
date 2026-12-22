import { useState } from 'react'
import PopupLayer from '../components/PopupLayer'
import { exportStockDocument } from './exportStockDoc'

export default function StockExportDialog({ open, onClose, title, headers, rows, meta, fileBase }) {
  const [format, setFormat] = useState('pdf')
  const [orientation, setOrientation] = useState('portrait')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  if (!open) return null

  const exportFile = async () => {
    setBusy(true)
    setMessage('')
    try {
      await exportStockDocument({
        format,
        title,
        headers,
        rows,
        meta,
        orientation,
        fileBase
      })
      setMessage('เตรียมไฟล์สำหรับดาวน์โหลดเรียบร้อย')
    } catch (error) {
      setMessage(`ส่งออกไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PopupLayer
      title="ส่งออกแบบฟอร์ม A4"
      description={title}
      onClose={onClose}
      className="stock-export-popup"
      footer={<button type="button" className="btn btn-primary" disabled={busy} onClick={exportFile}>{busy ? 'กำลังสร้างไฟล์...' : 'ดาวน์โหลด'}</button>}
    >
      <div className="stock-export-dialog-grid">
        <label className="field"><span>รูปแบบไฟล์</span>
          <select value={format} onChange={(event) => setFormat(event.target.value)}>
            <option value="pdf">PDF</option>
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="png">PNG</option>
          </select>
        </label>
        <label className="field"><span>แนวกระดาษ A4</span>
          <select value={orientation} onChange={(event) => setOrientation(event.target.value)}>
            <option value="portrait">แนวตั้ง</option>
            <option value="landscape">แนวนอน</option>
          </select>
        </label>
      </div>
      <p className="muted small">Header/Footer จะวางตำแหน่งคงที่และตารางจะขึ้นหน้าใหม่ตามจำนวนแถวของแต่ละแนวกระดาษ</p>
      {message && <p className="muted small" role="status">{message}</p>}
    </PopupLayer>
  )
}
