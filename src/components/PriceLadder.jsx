import { formatBaht, pricePerBaseUnit } from '../utils/format'

// แสดง "บันไดราคา" ของสินค้าหนึ่งชิ้น — จากหน่วยใหญ่สุด (ซื้อยกลัง/ยกโหล) ไล่ลงมาหน่วยเล็กสุด
export default function PriceLadder({ levels }) {
  if (!levels || levels.length === 0) {
    return <p className="muted small">ยังไม่ได้ตั้งหน่วยและราคา</p>
  }

  return (
    <div className="ladder">
      {levels.map((lvl, i) => {
        const isBase = i === levels.length - 1
        const bundleMultiplier = Number(lvl.qtyToNext)
        const bundleTotal = Number.isFinite(bundleMultiplier) && bundleMultiplier > 0
          ? Number(lvl.price) * bundleMultiplier
          : null

        return (
          <div className="ladder-step" key={lvl.id} style={{ '--step': i }}>
            <div className="ladder-step-row">
              <span className="ladder-unit">{lvl.unitName || 'หน่วย'}</span>
              <span className="ladder-price">฿{formatBaht(lvl.price)}</span>
            </div>
            <div className="ladder-meta">
              {!isBase && (
                <span>
                  1 {lvl.unitName || 'หน่วย'} = {lvl.qtyToNext || '?'} {levels[i + 1]?.unitName || 'หน่วยย่อย'}
                </span>
              )}
              {isBase && <span>หน่วยฐาน</span>}
              {!isBase && bundleTotal !== null && (
                <span className="ladder-sub">
                  (= ฿{formatBaht(bundleTotal)} / {lvl.unitName || 'หน่วย'})
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
