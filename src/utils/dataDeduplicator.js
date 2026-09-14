/**
 * ฟังก์ชันขจัดข้อมูลซ้ำ รวบหมวดหมู่ และแปลงสินค้าชื่อซ้ำเป็นระดับราคา (Price Tiers)
 */
export const deduplicateImportData = (rawProducts) => {
  const categorySet = new Set()
  const productMap = new Map()

  rawProducts.forEach((item) => {
    // 1. ตรวจจับและรวบหมวดหมู่ไม่ให้ซ้ำ (Clean & Deduplicate Categories)
    const mainCat = item.main_category?.toString().trim() || ''
    const subCat = item.sub_category?.toString().trim() || ''
    if (mainCat) categorySet.add(mainCat)
    if (subCat) categorySet.add(`${mainCat} > ${subCat}`)

    // 2. ตรวจจับสินค้าชื่อซ้ำ -> แปลงราคาที่ไม่ซ้ำเป็นระดับราคา (Price Tiers 1, 2, 3...)
    const nameKey = (item.name || '').toString().trim()
    if (!nameKey) return // skip unnamed rows

    const productKey = `${nameKey}__${mainCat}__${subCat}`
    const currentPrice = Number(item.selling_price ?? item.level_price) || 0
    const currentUnit = (item.unit || item.unitName || '').toString().trim() || 'หน่วย'

    if (productMap.has(productKey)) {
      const existingProduct = productMap.get(productKey)

      // เช็กว่าราคานี้หรือยูนิตนี้มีอยู่เดิมหรือยัง
      const priceExists = existingProduct.priceTiers.some(
        (t) => Number(t.price) === currentPrice && (t.unit || '') === currentUnit
      )

      if (!priceExists) {
        existingProduct.priceTiers.push({
          tierLevel: existingProduct.priceTiers.length + 1,
          tierName: `ระดับราคาที่ ${existingProduct.priceTiers.length + 1}`,
          price: currentPrice,
          unit: currentUnit,
          product_level: item.product_level || ''
        })
      }
    } else {
      // สร้างสินค้าใหม่รายการแรก
      productMap.set(productKey, {
        sku: item.sku || `SKU-${Date.now()}`,
        name: nameKey,
        main_category: mainCat,
        sub_category: subCat,
        main_category_sort: Number(item.main_category_sort) || 999,
        sub_category_sort: Number(item.sub_category_sort) || 999,
        // เก็บระดับราคาเป็น Array
        priceTiers: [
          {
            tierLevel: 1,
            tierName: 'ระดับราคาที่ 1 (ปกติ)',
            price: currentPrice,
            unit: currentUnit,
            product_level: item.product_level || ''
          }
        ]
      })
    }
  })

  return {
    uniqueCategories: Array.from(categorySet),
    deduplicatedProducts: Array.from(productMap.values()),
    totalOriginalRows: rawProducts.length,
    totalUniqueProducts: productMap.size
  }
}
