
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

// 1. กำหนด Dictionary ตัวแปรและคำใกล้เคียงที่อาจพบในไฟล์ต่างๆ
const FIELD_ALIASES = {
	sku: ['รหัสสินค้า', 'รหัส', 'sku', 'code', 'product_code', 'item_code'],
	name: ['ชื่อสินค้า', 'รายการสินค้า', 'ชื่อ', 'name', 'product_name', 'item_name', 'description'],
	unit: ['หน่วยนับ', 'หน่วย', 'unit', 'uom', 'pack_unit'],
	product_level: ['ระดับของสินค้า', 'ระดับสินค้า', 'product_level', 'level', 'grade'],
	level_price: ['ราคาตั้งตามระดับสินค้า', 'ราคาตั้ง', 'level_price', 'list_price'],
	calculated_price: ['ราคาคำนวณตามสูตร', 'ราคาคำนวณ', 'calculated_price', 'formula_price'],
	selling_price: ['ราคาขายปกติ', 'ราคาขาย', 'ราคามาตรฐาน', 'selling_price', 'standard_price', 'price'],
	remark: ['หมายเหตุเพิ่มเติม', 'หมายเหตุ', 'remark', 'note', 'comment'],
	main_category: ['ชื่อกลุ่มสินค้า ระดับ 1', 'กลุ่มสินค้า', 'หมวดหมู่หลัก', 'main_category', 'category_l1', 'category'],
	sub_category: ['ชื่อกลุ่มสินค้าย่อย ระดับ 2', 'กลุ่มสินค้าย่อย', 'หมวดหมู่อย่าย', 'sub_category', 'category_l2', 'sub_cat'],
	main_category_sort: ['ลำดับการแสดงผลของกลุ่มสินค้า ระดับ 1', 'ลำดับหมวดหลัก', 'main_category_sort', 'cat1_sort'],
	sub_category_sort: ['ลำดับการแสดงผลของกลุ่มสินค้า ระดับ 2', 'ลำดับหมวดย่อย', 'sub_category_sort', 'cat2_sort']
	, supplier_name: ['ชื่อผู้จัดจำหน่าย', 'ชื่อบริษัทผู้จำหน่าย', 'supplier_name', 'supplier', 'บริษัท'],
	supplier_code: ['รหัสผู้จัดจำหน่าย', 'รหัสบริษัท', 'supplier_code', 'suppliercode'],
	stock_shelf: ['สต็อกหน้าชั้น', 'stock_shelf', 'shelf_stock', 'stockshelf'],
	stock_warehouse: ['สต็อกโกดัง', 'stock_warehouse', 'warehouse_stock', 'stockwarehouse'],
	low_stock_threshold: ['เกณฑ์สต็อกขั้นต่ำ', 'เกณฑ์แจ้งเตือน', 'low_stock_threshold', 'lowstockthreshold'],
	shelf_threshold: ['เกณฑ์หน้าชั้น', 'shelf_threshold', 'shelfthreshold'],
	warehouse_threshold: ['เกณฑ์โกดัง', 'warehouse_threshold', 'warehousethreshold']
};

/**
 * ฟังก์ชันคำนวณหา Header ที่ตรงกันมากที่สุด (Fuzzy Header Matching)
 */
const detectColumnMapping = (headers) => {
	const mapping = {};
  
	headers.forEach((header) => {
		const cleanHeader = header.toString().trim().toLowerCase();
    
		for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
			if (mapping[field]) continue; // ถ้าแมปได้แล้วให้ข้าม
      
			const isMatch = aliases.some(alias => 
				cleanHeader === alias.toLowerCase() || cleanHeader.includes(alias.toLowerCase())
			);
      
			if (isMatch) {
				mapping[field] = header;
			}
		}
	});

	return mapping;
};

/**
 * ฟังก์ชันตรวจจับการตัดแถวส่วนเกิน (Header Row Auto-Detection)
 */
const findHeaderRowIndex = (rows) => {
	for (let i = 0; i < Math.min(rows.length, 10); i++) {
		const rowValues = Object.values(rows[i]).map(v => String(v).toLowerCase());
		const matchCount = rowValues.filter(val => 
			['รหัส', 'sku', 'ชื่อ', 'name', 'ราคา', 'price'].some(k => val.includes(k))
		).length;
    
		if (matchCount >= 2) return i; // เจอแถวที่เป็น Header จริง
	}
	return 0;
};

/**
 * Smart Parser หลักรองรับทั้ง CSV และ XLSX
 */
export const smartParseFile = (file, existingProducts = [], signal) => {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(new DOMException('Import cancelled', 'AbortError'))
			return
		}

		const cancel = () => {
			if (reader) reader.abort()
			if (parser) parser.abort()
			reject(new DOMException('Import cancelled', 'AbortError'))
		}
		let reader
		let parser
		signal?.addEventListener('abort', cancel, { once: true })
		const finish = (callback) => (...args) => {
			signal?.removeEventListener('abort', cancel)
			callback(...args)
		}
		const fileName = file.name.toLowerCase();

		if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
			// อ่านไฟล์ Excel (.xlsx / .xls)
			reader = new FileReader();
			reader.onload = finish((e) => {
				try {
					const data = new Uint8Array(e.target.result);
					const workbook = XLSX.read(data, { type: 'array' });
					const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
					const rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
          
					const headerIdx = findHeaderRowIndex(rawRows.map(r => Object.assign({}, r)));
					const headers = rawRows[headerIdx];
					const dataRows = rawRows.slice(headerIdx + 1);

					const jsonRows = dataRows.map(row => {
						const obj = {};
						headers.forEach((h, idx) => { obj[h] = row[idx]; });
						return obj;
					});

					resolve(processParsedRows(jsonRows, headers, existingProducts));
				} catch (err) { reject(err); }
			});
			reader.onerror = finish(() => reject(reader.error || new Error('อ่านไฟล์ไม่สำเร็จ')))
			reader.onabort = () => {}
			reader.readAsArrayBuffer(file);
		} else {
			// อ่านไฟล์ CSV
			parser = Papa.parse(file, {
				header: true,
				skipEmptyLines: true,
				complete: finish((results) => {
					try {
						const headers = results.meta.fields || [];
						resolve(processParsedRows(results.data, headers, existingProducts));
					} catch (err) { reject(err); }
				}),
				error: finish((err) => reject(err))
			});
		}
	});
};

/**
 * ประมวลผลและจัดโครงสร้างข้อมูลอัตโนมัติ
 */
const processParsedRows = (rawData, headers, existingProducts) => {
	const colMap = detectColumnMapping(headers);
	const groupedProductsMap = new Map();
	const categoriesToCreate = new Map();

	let newCount = 0;
	let updateCount = 0;

	rawData.forEach((row) => {
		const sku = String(row[colMap.sku] || '').trim();
		const name = String(row[colMap.name] || '').trim();
		const mainCat = String(row[colMap.main_category] || '').trim();
		const subCat = String(row[colMap.sub_category] || '').trim();
		const supplierName = String(row[colMap.supplier_name] || '').trim();
		const supplierCode = String(row[colMap.supplier_code] || '').trim();
		const stockShelf = Number(row[colMap.stock_shelf] ?? 0) || 0;
		const stockWarehouse = Number(row[colMap.stock_warehouse] ?? 0) || 0;
		const lowStockThreshold = row[colMap.low_stock_threshold] === undefined || row[colMap.low_stock_threshold] === ''
			? null
			: Number(row[colMap.low_stock_threshold]) || 0;
		const shelfThreshold = row[colMap.shelf_threshold] === undefined || row[colMap.shelf_threshold] === ''
			? null
			: Number(row[colMap.shelf_threshold]) || 0;
		const warehouseThreshold = row[colMap.warehouse_threshold] === undefined || row[colMap.warehouse_threshold] === ''
			? null
			: Number(row[colMap.warehouse_threshold]) || 0;

		if (!sku && !name) return; // ข้ามแถวว่าง

		const isValid = Boolean(sku && name);
		const isExisting = existingProducts.some((p) => p.sku === sku);

		// 1. Auto Categories & Sorting
		if (mainCat) {
			const catKey = `${mainCat}::${subCat}`;
			if (!categoriesToCreate.has(catKey)) {
				categoriesToCreate.set(catKey, {
					main_category: mainCat,
					sub_category: subCat,
					main_category_sort: Number(row[colMap.main_category_sort]) || 999,
					sub_category_sort: Number(row[colMap.sub_category_sort]) || 999
				});
			}
		}

		// 2. Unit & Price Mapping (ใช้ราคาขายหลัก หรือคำนวณตามระดับสินค้า)
		const levelPrice = Number(row[colMap.level_price]) || 0;
		const calcPrice = Number(row[colMap.calculated_price]) || 0;
		const standardPrice = Number(row[colMap.selling_price]) || levelPrice || calcPrice;

		const unitItem = {
			unit: String(row[colMap.unit] || '').trim(),
			product_level: String(row[colMap.product_level] || '').trim(),
			level_price: levelPrice,
			calculated_price: calcPrice,
			selling_price: standardPrice,
			remark: String(row[colMap.remark] || '').trim()
		};

		if (groupedProductsMap.has(sku)) {
			groupedProductsMap.get(sku).units.push(unitItem);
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
				supplierName,
				supplierCode,
				stockShelf,
				stockWarehouse,
				stock: stockShelf + stockWarehouse,
				lowStockThreshold,
				shelfThreshold,
				warehouseThreshold,
				main_category_sort: Number(row[colMap.main_category_sort]) || 999,
				sub_category_sort: Number(row[colMap.sub_category_sort]) || 999,
				selling_price: standardPrice,
				status: !isValid ? 'invalid' : isExisting ? 'update' : 'new',
				units: [unitItem]
			});
		}
	});

	// 3. เรียงลำดับรายการอัตโนมัติ
	const processedList = Array.from(groupedProductsMap.values()).sort((a, b) => {
		if (a.main_category_sort !== b.main_category_sort) return a.main_category_sort - b.main_category_sort;
		if (a.sub_category_sort !== b.sub_category_sort) return a.sub_category_sort - b.sub_category_sort;
		return a.sku.localeCompare(b.sku);
	});

	return {
		detectedColumns: colMap,
		products: processedList,
		categories: Array.from(categoriesToCreate.values()),
		summary: {
			total: processedList.length,
			newCount,
			updateCount,
			invalidCount: processedList.filter(p => p.status === 'invalid').length
		}
	};
};

