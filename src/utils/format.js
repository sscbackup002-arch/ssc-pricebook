import Papa from 'papaparse'

export function formatBaht(value) {
  const n = Number(value)
  if (Number.isNaN(n)) return '-'
  return n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

// คำนวณราคาต่อหน่วยฐาน (หน่วยเล็กสุด) จาก levels เพื่อโชว์เปรียบเทียบความคุ้มค่า
export function pricePerBaseUnit(level, levels) {
  const idx = levels.findIndex((l) => l.id === level.id)
  let unitsInBase = 1
  for (let i = idx; i < levels.length - 1; i++) {
    unitsInBase *= Number(levels[i].qtyToNext) || 1
  }
  const price = Number(level.price) || 0
  if (unitsInBase <= 0) return null
  return price / unitsInBase
}

// เทียบว่าบันไดราคาสองชุดเหมือนกันหรือไม่ (ไม่สนใจ id ที่สุ่มมา) — ใช้ตอนนำเข้า CSV
// เพื่อตรวจว่าเบอร์ต่าง ๆ ของสินค้าเดียวกันราคาเท่ากันหมดหรือเปล่า
export function levelsEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false
  return a.every(
    (l, i) => l.unitName === b[i].unitName && Number(l.price) === Number(b[i].price) && (l.qtyToNext || null) === (b[i].qtyToNext || null)
  )
}

// นิยามการ Map ชื่อคอลัมน์ภาษาไทย เข้าสู่ Field ในระบบ
export const COLUMN_MAPPING = {
  'รหัสสินค้า (sku / code)': 'sku',
  'ชื่อสินค้า (name)': 'name',
  'หน่วยนับ (unit)': 'unit',
  'ระดับของสินค้า (product_level)': 'product_level',
  'ราคาตั้งตามระดับสินค้า (level_price)': 'level_price',
  'ราคาคำนวณตามสูตร (calculated_price)': 'calculated_price',
  'หมายเหตุเพิ่มเติม (remark)': 'remark',
  'ชื่อกลุ่มสินค้า ระดับ 1 (main_category)': 'main_category',
  'ชื่อกลุ่มสินค้าย่อย ระดับ 2 (sub_category)': 'sub_category',
  'ลำดับการแสดงผลของกลุ่มสินค้า ระดับ 1 (main_category_sort)': 'main_category_sort',
  'ลำดับการแสดงผลของกลุ่มสินค้า ระดับ 2 (sub_category_sort)': 'sub_category_sort',
  'ราคาขายปกติ (selling_price / standard_price)': 'selling_price'
}

/**
 * อ่านและประมวลผลไฟล์ CSV/JSON
 */
export const parseImportFile = (file, existingProducts = []) => {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const rawData = results.data;
          const groupedProductsMap = new Map();
          const categoriesToCreate = new Map();
          
          let newCount = 0;
          let updateCount = 0;

          rawData.forEach((row) => {
            // Map คอลัมน์ภาษาไทยกลับเข้าสคีมา
            const mappedRow = {};
            Object.keys(COLUMN_MAPPING).forEach((thHeader) => {
              const fieldKey = COLUMN_MAPPING[thHeader];
              mappedRow[fieldKey] = row[thHeader]?.trim() || '';
            });

            const sku = mappedRow.sku;
            const name = mappedRow.name;
            const mainCat = mappedRow.main_category;
            const subCat = mappedRow.sub_category;

            // ตรวจสอบความถูกต้องเบื้องต้น (Validation)
            const isValid = Boolean(sku && name);
            const isExisting = existingProducts.some((p) => p.sku === sku);

            // 1. จัดการข้อมูล Categories และ Sort Order
            if (mainCat) {
              const catKey = `${mainCat}::${subCat || ''}`;
              if (!categoriesToCreate.has(catKey)) {
                categoriesToCreate.set(catKey, {
                  main_category: mainCat,
                  sub_category: subCat,
                  main_category_sort: Number(mappedRow.main_category_sort) || 999,
                  sub_category_sort: Number(mappedRow.sub_category_sort) || 999
                });
              }
            }

            // 2. จัดกลุ่มรหัสสินค้าที่ซ้ำกัน (Group Duplicate SKUs)
            const unitItem = {
              unit: mappedRow.unit,
              product_level: mappedRow.product_level,
              level_price: Number(mappedRow.level_price) || 0,
              calculated_price: Number(mappedRow.calculated_price) || 0,
              selling_price: Number(mappedRow.selling_price) || 0,
              remark: mappedRow.remark
            };

            if (groupedProductsMap.has(sku)) {
              const existingGroup = groupedProductsMap.get(sku);
              existingGroup.units.push(unitItem);
            } else {
              if (isValid) {
                if (isExisting) updateCount++;
                else newCount++;
              }

              groupedProductsMap.set(sku, {
                sku,
                name,
                main_category: mainCat,
                sub_category: subCat,
                main_category_sort: Number(mappedRow.main_category_sort) || 999,
                sub_category_sort: Number(mappedRow.sub_category_sort) || 999,
                selling_price: Number(mappedRow.selling_price) || 0, // ราคากลางสำหรับแสดงผลตาราง
                status: !isValid ? 'invalid' : isExisting ? 'update' : 'new',
                units: [unitItem]
              });
            }
          });

          // 3. เรียงลำดับข้อมูล (Sorting: Category Level 1 -> Category Level 2 -> SKU)
          const processedList = Array.from(groupedProductsMap.values()).sort((a, b) => {
            if (a.main_category_sort !== b.main_category_sort) {
              return a.main_category_sort - b.main_category_sort;
            }
            if (a.sub_category_sort !== b.sub_category_sort) {
              return a.sub_category_sort - b.sub_category_sort;
            }
            return a.sku.localeCompare(b.sku);
          });

          resolve({
            products: processedList,
            categories: Array.from(categoriesToCreate.values()),
            summary: {
              total: processedList.length,
              newCount,
              updateCount,
              invalidCount: processedList.filter(p => p.status === 'invalid').length
            }
          });
        } catch (err) {
          reject(err);
        }
      },
      error: (err) => reject(err)
    });
  });
};

/**
 * ส่งออกไฟล์ CSV ด้วย Header ภาษาไทยตรงตามมาตรฐาน
 */
export const exportToCSV = (productsList, filename = 'ssc-pricebook.csv') => {
  const exportData = [];

  productsList.forEach((product) => {
    // แตกรายการตามยูนิตที่มี
    (product.units || [{ unit: product.unit, selling_price: product.selling_price }]).forEach((u) => {
      exportData.push({
        'รหัสสินค้า (sku / code)': product.sku || '',
        'ชื่อสินค้า (name)': product.name || '',
        'หน่วยนับ (unit)': u.unit || '',
        'ระดับของสินค้า (product_level)': u.product_level || '',
        'ราคาตั้งตามระดับสินค้า (level_price)': u.level_price || 0,
        'ราคาคำนวณตามสูตร (calculated_price)': u.calculated_price || 0,
        'หมายเหตุเพิ่มเติม (remark)': u.remark || '',
        'ชื่อกลุ่มสินค้า ระดับ 1 (main_category)': product.main_category || '',
        'ชื่อกลุ่มสินค้าย่อย ระดับ 2 (sub_category)': product.sub_category || '',
        'ลำดับการแสดงผลของกลุ่มสินค้า ระดับ 1 (main_category_sort)': product.main_category_sort || 999,
        'ลำดับการแสดงผลของกลุ่มสินค้า ระดับ 2 (sub_category_sort)': product.sub_category_sort || 999,
        'ราคาขายปกติ (selling_price / standard_price)': u.selling_price || 0
      });
    });
  });

  const csv = Papa.unparse(exportData);
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
