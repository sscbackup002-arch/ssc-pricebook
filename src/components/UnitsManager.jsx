import React, { useState } from 'react'

const UnitsManager = ({ units = [], onAddUnit, onEditUnit, onDeleteUnit, onCleanDuplicates }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [newUnit, setNewUnit] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [editingIndex, setEditingIndex] = useState(null)
  const [editingValue, setEditingValue] = useState('')

  const rawNames = units.map(u => (typeof u === 'string' ? u : u.name || '')).filter(Boolean)
  const uniqueUnits = Array.from(new Set(rawNames.map(u => u.trim()))).filter(Boolean)
  const duplicateCount = rawNames.length - uniqueUnits.length

  const filteredUnits = uniqueUnits.filter(u => 
    u.toLowerCase().includes(searchTerm.toLowerCase().trim())
  )

  const handleAdd = (e) => {
    e.preventDefault()
    if (!newUnit.trim()) return
    onAddUnit?.(newUnit.trim())
    setNewUnit('')
  }

  const handleSaveEdit = (oldVal) => {
    if (!editingValue.trim()) return
    onEditUnit?.(oldVal, editingValue.trim())
    setEditingIndex(null)
  }

  return (
    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 mb-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
            🏷️ หน่วยนับสินค้าที่ตั้งไว้ล่วงหน้า
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            มีหน่วยนับใช้งานจริง <span className="font-bold text-blue-600">{uniqueUnits.length}</span> รายการ
            {duplicateCount > 0 && (
              <span className="ml-2 px-2 py-0.5 text-xs font-semibold text-amber-700 bg-amber-50 rounded-full border border-amber-200">
                พบข้อมูลซ้ำ {duplicateCount} รายการ
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {duplicateCount > 0 && onCleanDuplicates && (
            <button onClick={onCleanDuplicates} className="px-3 py-2 text-xs font-medium text-amber-700 bg-amber-50 rounded-xl hover:bg-amber-100 transition-colors">
              🧹 ลบหน่วยซ้ำ
            </button>
          )}
          <button onClick={() => setIsOpen(true)} className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-all shadow-sm">
            ⚙️ จัดการหน่วยนับ ({uniqueUnits.length})
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {uniqueUnits.slice(0, 8).map((unit, idx) => (
          <span key={idx} className="px-2.5 py-1 text-xs font-medium bg-gray-50 text-gray-600 rounded-lg border border-gray-200">{unit}</span>
        ))}
        {uniqueUnits.length > 8 && (
          <button onClick={() => setIsOpen(true)} className="px-2.5 py-1 text-xs font-semibold text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors">
            +{uniqueUnits.length - 8} รายการเพิ่มเติม...
          </button>
        )}
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-gray-800">จัดการหน่วยนับสินค้า</h3>
                <p className="text-xs text-gray-500">เพิ่ม แก้ไข ลบ หรือค้นหาหน่วยนับ</p>
              </div>
              <button onClick={() => setIsOpen(false)} className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 font-bold">✕</button>
            </div>

            <div className="mt-4 space-y-3">
              <form onSubmit={handleAdd} className="flex gap-2">
                <input
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="เพิ่มหน่วยนับใหม่..."
                  className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button type="submit" className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700">+ เพิ่ม</button>
              </form>

              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="🔍 ค้นหาหน่วยนับ..."
                className="w-full px-4 py-2 bg-gray-100/70 border-none rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredUnits.map((unit, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 bg-gray-50 border border-gray-200/80 rounded-xl text-xs font-medium text-gray-700">
                    {editingIndex === idx ? (
                      <div className="flex items-center gap-1.5 w-full">
                        <input type="text" value={editingValue} onChange={(e) => setEditingValue(e.target.value)} className="flex-1 px-2 py-1 border border-blue-400 rounded-lg text-xs" autoFocus />
                        <button onClick={() => handleSaveEdit(unit)} className="px-2 py-1 bg-green-600 text-white rounded-lg text-[10px] font-bold">บันทึก</button>
                        <button onClick={() => setEditingIndex(null)} className="px-2 py-1 bg-gray-200 text-gray-600 rounded-lg text-[10px]">ยกเลิก</button>
                      </div>
                    ) : (
                      <>
                        <span className="truncate font-semibold text-gray-800">{unit}</span>
                        <div className="flex items-center gap-1">
                          <button onClick={() => { setEditingIndex(idx); setEditingValue(unit); }} className="p-1 text-blue-600 hover:bg-blue-50 rounded">✏️</button>
                          <button onClick={() => onDeleteUnit?.(unit)} className="p-1 text-red-500 hover:bg-red-50 rounded">🗑️</button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-gray-100 flex justify-between items-center text-xs text-gray-400">
              <span>แสดงผล {filteredUnits.length} จาก {uniqueUnits.length} รายการ</span>
              <button onClick={() => setIsOpen(false)} className="px-5 py-2 font-semibold text-gray-600 bg-gray-100 rounded-xl hover:bg-gray-200">ปิดหน้าต่าง</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UnitsManager
