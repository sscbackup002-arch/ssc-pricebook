// เพิ่มรูปแบบ view ใหม่ในอนาคตได้แค่เพิ่ม entry ตรงนี้ ไม่ต้องแก้ตรรกะ container เลย
export const VIEW_MODES = [
  { id: 'grid', label: 'กริด', icon: '▦' },
  { id: 'list', label: 'รายการ', icon: '☰' }
]

// controlled component — viewMode ถูกยกขึ้นไปอยู่ที่ ProductList เพราะต้องใช้ตัดสินใจว่าจะ
// render การ์ดแบบไหน (ตารางเล็ก 1:1 หรือการ์ดขยายได้แบบเดิม) ไม่ใช่แค่จัด container เฉย ๆ
export default function ProductListLayout({ children, viewMode, onViewModeChange }) {
  return (
    <div className="product-list-layout">
      <div className="view-toggle" role="tablist" aria-label="รูปแบบการแสดงผลสินค้า">
        {VIEW_MODES.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={viewMode === v.id}
            className={`view-toggle-btn ${viewMode === v.id ? 'active' : ''}`}
            onClick={() => onViewModeChange(v.id)}
            title={v.label}
          >
            <span aria-hidden="true">{v.icon}</span>
            <span className="view-toggle-label">{v.label}</span>
          </button>
        ))}
      </div>

      <div className={`product-list view-${viewMode}`}>{children}</div>
    </div>
  )
}
