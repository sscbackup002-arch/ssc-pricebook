import { bundleText, perBaseText, tierPricing } from '../utils/tierPricing'

// แสดง "บันไดราคา" ของสินค้าหนึ่งชิ้น — จากหน่วยใหญ่สุด (ซื้อยกลัง/ยกโหล) ไล่ลงมาหน่วยเล็กสุด
// ราคาของแต่ละ Step คือราคาต่อหน่วยฐานเมื่อซื้อที่ Step นั้น
export default function PriceLadder({ levels }) {
  if (!levels || levels.length === 0) {
    return <p className="muted small">ยังไม่ได้ตั้งหน่วยและราคา</p>
  }

  const baseUnitName = levels[levels.length - 1]?.unitName || 'หน่วย'

  return (
    <div className="ladder">
      {levels.map((lvl, i) => {
        const isBase = i === levels.length - 1
        const pricing = tierPricing(lvl, levels)
        const bundle = bundleText(pricing, baseUnitName, lvl.unitName)

        return (
          <div className="ladder-step" key={lvl.id} style={{ '--step': i }}>
            <div className="ladder-step-row">
              <span className="ladder-unit">{lvl.unitName || 'หน่วย'}</span>
              <span className="ladder-price">{perBaseText(pricing, baseUnitName)}</span>
            </div>
            <div className="ladder-meta">
              {!isBase && (
                <span>
                  1 {lvl.unitName || 'หน่วย'} = {lvl.qtyToNext || '?'} {levels[i + 1]?.unitName || 'หน่วยย่อย'}
                </span>
              )}
              {isBase && <span>หน่วยฐาน</span>}
              {bundle && <span className="ladder-sub">({bundle})</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}