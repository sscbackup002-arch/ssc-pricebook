import UnitsManager from './UnitsManager'
import CategoriesManager from './CategoriesManager'
import CsvTools from './CsvTools'
import { useAuth } from '../context/AuthContext'

export default function SettingsPage({ units, categories }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'

  return (
    <div className="page">
      <div className="page-head">
        <h2>ตั้งค่า</h2>
      </div>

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
          <CsvTools />
        </div>
      )}
    </div>
  )
}
