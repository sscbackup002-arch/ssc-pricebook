import React from 'react'

const ImportPreviewModal = ({ isOpen, onClose, onConfirm, importData }) => {
	if (!isOpen || !importData) return null

	const { products, summary } = importData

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

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black bg-opacity-50">
			<div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-white rounded-xl shadow-2xl overflow-hidden">
        
				{/* Modal Header */}
				<div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
					<div>
						<h3 className="text-lg font-bold text-gray-800">ตรวจสอบรายการนำเข้าสินค้า</h3>
						<p className="text-xs text-gray-500 mt-1">
							สรุป: ทั้งหมด {summary.total} รายการ | 
							<span className="text-green-600 font-medium ml-1">สร้างใหม่ {summary.newCount}</span> | 
							<span className="text-yellow-600 font-medium ml-1">อัปเดต {summary.updateCount}</span> | 
							<span className="text-red-600 font-medium ml-1">ข้อผิดพลาด {summary.invalidCount}</span>
						</p>
					</div>
					<button onClick={onClose} className="text-gray-400 hover:text-gray-600 font-bold text-xl">&times;</button>
				</div>

				{/* Modal Body / Responsive Table */}
				<div className="flex-1 overflow-y-auto p-4 sm:p-6">
					<div className="overflow-x-auto border border-gray-200 rounded-lg">
						<table className="w-full text-sm text-left text-gray-600">
							<thead className="text-xs text-gray-700 uppercase bg-gray-100 border-b">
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
								{products.map((item, idx) => (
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

				{/* Modal Footer */}
				<div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex flex-col sm:flex-row justify-between items-center gap-3">
					<div className="text-xs text-gray-500">
						* หากมีสินค้าเดิม ระบบจะทำการอัปเดตข้อมูลราคาและข้อมูลหมวดหมู่ให้อัตโนมัติ
					</div>
					<div className="flex gap-2 w-full sm:w-auto">
						<button
							onClick={onClose}
							className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100"
						>
							ยกเลิก
						</button>
						<button
							onClick={() => onConfirm(importData)}
							disabled={(summary.total - summary.invalidCount) === 0}
							className="w-full sm:w-auto px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
						>
							ยืนยันการนำเข้า ({summary.total - summary.invalidCount})
						</button>
					</div>
				</div>

			</div>
		</div>
	)
}

export default ImportPreviewModal
