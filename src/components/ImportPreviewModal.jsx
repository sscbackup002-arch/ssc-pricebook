import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

const ImportPreviewModal = ({ isOpen, onClose, onConfirm, onCancel, importing, importData }) => {
	const products = importData?.products || []
	const summary = importData?.summary || { total: 0, newCount: 0, updateCount: 0, invalidCount: 0 }
	const [page, setPage] = useState(1)
	const [zoom, setZoom] = useState(100)
	const pageSize = 50
	const totalPages = Math.max(1, Math.ceil(products.length / pageSize))
	const visibleProducts = products.slice((page - 1) * pageSize, page * pageSize)

	useEffect(() => {
		setPage(1)
		setZoom(100)
	}, [isOpen, importData])

	if (!isOpen || !importData) return null

	const getStatusBadge = (status) => {
		switch (status) {
			case 'new':
				return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">สร้างใหม่</span>
			case 'update':
				return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-800">อัปเดตข้อมูล</span>
			case 'invalid':
				return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">ข้อมูลไม่ครบ</span>
			default:
				return null
		}
	}

	return createPortal(
		<div className="import-preview-overlay" onMouseDown={(event) => { if (!importing && event.target === event.currentTarget) onClose() }}>
			<div className="import-preview-modal" role="dialog" aria-modal="true" aria-labelledby="import-preview-title">
        
				{/* Modal Header */}
				<div className="import-preview-header">
					<div>
						<h3 id="import-preview-title">ตรวจสอบรายการนำเข้าสินค้า</h3>
						<p>
							สรุป: ทั้งหมด {summary.total} รายการ | 
							<span className="text-green-600 font-medium ml-1">สร้างใหม่ {summary.newCount}</span> | 
							<span className="text-yellow-600 font-medium ml-1">อัปเดต {summary.updateCount}</span> | 
							<span className="text-red-600 font-medium ml-1">ข้อผิดพลาด {summary.invalidCount}</span>
						</p>
					</div>
					<button type="button" onClick={onClose} className="icon-btn" aria-label="ปิด" disabled={importing}>✕</button>
				</div>

				{/* Modal Body / Responsive Table */}
				<div className="import-preview-body custom-scrollbar">
					<div className="import-preview-zoom" style={{ transform: `scale(${zoom / 100})` }}>
						<div className="import-preview-table-wrap">
						<table className="import-preview-table">
							<thead>
								<tr>
									<th className="px-4 py-3">สถานะ</th>
									<th className="px-4 py-3">SKU / รหัส</th>
									<th className="px-4 py-3">ชื่อสินค้า</th>
									<th className="px-4 py-3">หน่วยนับ</th>
									<th className="px-4 py-3">หมวดหลัก (L1)</th>
									<th className="px-4 py-3">หมวดย่อย (L2)</th>
									<th className="px-4 py-3 text-right">ราคาขายปกติ</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-gray-200">
								{visibleProducts.map((item, idx) => (
									<tr key={item.sku || idx} className={item.status === 'invalid' ? 'bg-red-50' : 'hover:bg-gray-50'}>
										<td className="px-4 py-3 whitespace-nowrap">{getStatusBadge(item.status)}</td>
										<td className="px-4 py-3 font-mono font-medium text-gray-900">{item.sku || '-'}</td>
										<td className="px-4 py-3 font-medium text-gray-800">{item.name || <span className="text-red-400">ระบุชื่อสินค้า</span>}</td>
										<td className="px-4 py-3">
											{(item.units || []).map(u => u.unit).join(', ') || '-'}
										</td>
										<td className="px-4 py-3">
											<span className="text-xs font-semibold bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
												[{item.main_category_sort}] {item.main_category || '-'}
											</span>
										</td>
										<td className="px-4 py-3">
											<span className="text-xs bg-gray-50 text-gray-600 px-2 py-0.5 rounded">
												[{item.sub_category_sort}] {item.sub_category || '-'}
											</span>
										</td>
										<td className="px-4 py-3 text-right font-semibold text-blue-600">
											฿{(Number(item.selling_price) || 0).toLocaleString('th-TH')}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
				</div>

				{/* Modal Footer */}
				<div className="import-preview-footer">
					<div className="import-preview-note">
						* หากมีสินค้าเดิม ระบบจะทำการอัปเดตข้อมูลราคาและข้อมูลหมวดหมู่ให้อัตโนมัติ
					</div>
					<div className="preview-controls">
						{totalPages > 1 && <><button type="button" className="btn btn-ghost" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1}>หน้าก่อนหน้า</button><span>หน้า <input aria-label="เลขหน้า" type="number" min="1" max={totalPages} value={page} onChange={(event) => setPage(Math.min(totalPages, Math.max(1, Number(event.target.value) || 1)))} /> จาก {totalPages}</span><button type="button" className="btn btn-ghost" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages}>หน้าถัดไป</button></>}
						<button type="button" className="btn btn-ghost" onClick={() => setZoom((current) => Math.max(50, current - 10))}>−</button><span>{zoom}%</span><button type="button" className="btn btn-ghost" onClick={() => setZoom((current) => Math.min(200, current + 10))}>+</button><button type="button" className="btn btn-ghost" onClick={() => setZoom(100)}>พอดีหน้าจอ</button>
					</div>
					<div className="form-actions">
						<button onClick={importing ? onCancel : onClose} className="btn btn-ghost" type="button">
							{importing ? 'หยุดการนำเข้า' : 'ยกเลิก'}
						</button>
						<button
							onClick={() => onConfirm(importData)}
							disabled={importing || (summary.total - summary.invalidCount) === 0}
							className="btn btn-primary"
						>
							{importing ? 'กำลังนำเข้า...' : `ยืนยันการนำเข้า (${summary.total - summary.invalidCount})`}
						</button>
					</div>
				</div>

			</div>
		</div>, document.body
	)
}

export default ImportPreviewModal
