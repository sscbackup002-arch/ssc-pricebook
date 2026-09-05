import { useState } from 'react'
import UnitsManager from './UnitsManager'
import CategoriesManager from './CategoriesManager'
import CsvTools from './CsvTools'
import BulkPriceTool from './BulkPriceTool'
import BackupTools from './BackupTools'
import TrashBin from './TrashBin'
import { useAuth } from '../context/AuthContext'

export default function SettingsPage({ units, categories }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const isAdmin = profile?.role === 'admin'
  const [copied, setCopied] = useState(false)

  const shareUrl = `${window.location.origin}${window.location.pathname}?share=1`

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      // เบราว์เซอร์บางตัวอาจไม่รองรับ clipboard API
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>ตั้งค่า</h2>
      </div>

      {canEdit && (
        <div className="form-card stack">
          <h3 className="section-title">ลิงก์แชร์ราคาให้ลูกค้า</h3>
          <p className="muted small">
            ลูกค้าเปิดลิงก์นี้ดูราคาได้เลย ไม่ต้องใส่ PIN — จะเห็นเฉพาะสินค้าที่ติ๊ก
            "แสดงในลิงก์แชร์ราคาให้ลูกค้าดู" ไว้ตอนเพิ่ม/แก้ไขสินค้าเท่านั้น
          </p>
          <div className="form-actions csv-actions">
            <button type="button" className="btn btn-ghost" onClick={copyLink}>
              {copied ? '✓ คัดลอกลิงก์แล้ว' : '🔗 คัดลอกลิงก์แชร์'}
            </button>
          </div>
        </div>
      )}

      <div className="form-card stack">
        <h3 className="section-title">หน่วยที่ตั้งไว้ล่วงหน้า</h3>
        <UnitsManager units={units} />
      </div>

      <div className="form-card stack">
        <h3 className="section-title">หมวดหมู่สินค้า</h3>
        <CategoriesManager categories={categories} />
      </div>

      {canEdit && (
        <div className="form-card stack">
          <h3 className="section-title">นำเข้า / ส่งออกสินค้า</h3>
          <CsvTools units={units} categories={categories} />
        </div>
      )}

      {canEdit && (
        <div className="form-card stack">
          <h3 className="section-title">ปรับราคายกแผง</h3>
          <BulkPriceTool categories={categories} />
        </div>
      )}

      {canEdit && (
        <div className="form-card stack">
          <h3 className="section-title">ถังขยะ</h3>
          <TrashBin />
        </div>
      )}

      {isAdmin && (
        <div className="form-card stack">
          <h3 className="section-title">สำรอง / กู้คืนข้อมูล</h3>
          <BackupTools />
        </div>
      )}
    </div>
  )
}
