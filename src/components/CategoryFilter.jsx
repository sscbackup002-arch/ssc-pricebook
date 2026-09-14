import { useMemo } from 'react'
import { uniqueByName } from '../utils/productTaxonomy'

// Filter UI สำหรับหมวดหมู่หลัก/รอง — เป็น controlled component ล้วน ๆ (ไม่มี state ภายใน)
// รับ categories ดิบทั้งชุดมา แล้วแยกหมวดหลัก/รองเองจากฟิลด์ parentCategory
// (parentCategory ว่าง/undefined = หมวดหมู่หลัก, parentCategory = ชื่อหมวดหลัก = หมวดหมู่รองของหมวดนั้น)
export default function CategoryFilter({ categories, mainValue, subValue, onMainChange, onSubChange }) {
  const mainCategories = useMemo(() => uniqueByName((categories || []).filter((c) => !c.parentCategory)), [categories])

  const subCategories = useMemo(
    () =>
      uniqueByName((categories || []).filter((c) => {
        if (!c.parentCategory) return false
        const parent = (categories || []).find((candidate) => candidate.id === c.parentCategory)
        return (parent?.name || c.parentCategory) === mainValue
      })),
    [categories, mainValue]
  )

  const handleMainChange = (e) => {
    const value = e.target.value
    onMainChange(value)
    // เปลี่ยนหมวดหมู่หลักแล้วต้องล้างหมวดหมู่รองที่เลือกค้างไว้เสมอ กันกรองข้ามหมวดหมู่หลักโดยไม่ตั้งใจ
    onSubChange('')
  }

  return (
    <div className="category-filter">
      <select
        className="category-filter-select"
        value={mainValue}
        onChange={handleMainChange}
        aria-label="กรองตามหมวดหมู่หลัก"
      >
        <option value="">ทุกหมวดหมู่หลัก</option>
        {mainCategories.map((c) => (
          <option key={c.id} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>

      {mainValue && subCategories.length > 0 && (
        <select
          className="category-filter-select"
          value={subValue}
          onChange={(e) => onSubChange(e.target.value)}
          aria-label="กรองตามหมวดหมู่รอง"
        >
          <option value="">ทุกหมวดหมู่รอง</option>
          {subCategories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
