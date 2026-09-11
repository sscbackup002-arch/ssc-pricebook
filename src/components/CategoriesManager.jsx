import React, { useState } from 'react'

const CategoriesManager = ({
  categories = [],
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onCleanDuplicates
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [selectedParentId, setSelectedParentId] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  
  const [editingId, setEditingId] = useState(null)
  const [editingName, setEditingName] = useState('')

  // Clean Data
  const uniqueCategoriesMap = new Map()
  let duplicateCount = 0

  categories.forEach(cat => {
    const name = (cat.name || '').trim()
    const key = `${cat.parentId || 'root'}_${name.toLowerCase()}`
    if (uniqueCategoriesMap.has(key)) {
      duplicateCount++
    } else {
      uniqueCategoriesMap.set(key, { ...cat, name })
    }
  })

  const uniqueCategories = Array.from(uniqueCategoriesMap.values())
  const mainCategories = uniqueCategories.filter(c => !c.parentId)

  const filteredMainCategories = mainCategories.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase().trim())
  )

  const handleAdd = (e) => {
    e.preventDefault()
    if (!newCategoryName.trim()) return
    onAddCategory?.({ name: newCategoryName.trim(), parentId: selectedParentId || null })
    setNewCategoryName('')
  }

  const handleSaveEdit = (catId) => {
    if (!editingName.trim()) return
    onEditCategory?.(catId, editingName.trim())
    setEditingId(null)
  }

  return (
    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 mb-6">
      {/* Header Card */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
            📁 หมวดหมู่สินค้า
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            มีหมวดหมู่ทั้งหมด <span className="font-bold text-blue-600">{uniqueCategories.length}</span> รายการ
            {duplicateCount > 0 && (
              <span className="ml-2 px-2 py-0.5 text-xs font-semibold text-amber-700 bg-amber-50 rounded-full border border-amber-200">
                พบหมวดซ้ำ {duplicateCount} รายการ
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {duplicateCount > 0 && onCleanDuplicates && (
            <button
              onClick={onCleanDuplicates}
              className="px-3 py-2 text-xs font-medium text-amber-700 bg-amber-50 rounded-xl hover:bg-amber-100 transition-colors"
            >
              🧹 ลบหมวดซ้ำ
            </button>
          )}
          <button
            onClick={() => setIsOpen(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-all shadow-sm flex items-center gap-1.5"
          >
            ⚙️ จัดการหมวดหมู่ ({uniqueCategories.length})
          </button>
        </div>
      </div>

      {/* สรุปย่อหมวดหมู่หลัก */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {mainCategories.slice(0, 6).map((cat, idx) => (
          <span key={idx} className="px-2.5 py-1 text-xs font-semibold bg-amber-50 text-amber-800 rounded-lg border border-amber-200/60">
            📁 {cat.name}
          </span>
        ))}
        {mainCategories.length > 6 && (
          <button 
            onClick={() => setIsOpen(true)}
            className="px-2.5 py-1 text-xs font-semibold text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
          >
            +{mainCategories.length - 6} หมวดหมู่เพิ่มเติม...
          </button>
        )}
      </div>

      {/* ==================== POP-UP MODAL ==================== */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-150">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-gray-800">จัดการหมวดหมู่สินค้า</h3>
                <p className="text-xs text-gray-500">จัดโครงสร้างหมวดหมู่หลักและหมวดหมู่อย่อย</p>
              </div>
              <button 
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 font-bold flex items-center justify-center transition-colors"
              >
                ✕
              </button>
            </div>

            {/* ฟอร์มเพิ่ม + Search */}
            <div className="mt-4 space-y-3">
              <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="ชื่อหมวดหมู่ เช่น สีทาอาคาร..."
                  className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
                <select
                  value={selectedParentId}
                  onChange={(e) => setSelectedParentId(e.target.value)}
                  className="px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">-- เป็นหมวดหมู่หลัก --</option>
                  {mainCategories.map(c => (
                    <option key={c.id || c.name} value={c.id || c.name}>ย่อยของ: {c.name}</option>
                  ))}
                </select>
                <button 
                  type="submit" 
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-sm"
                >
                  + เพิ่ม
                </button>
              </form>

              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="🔍 ค้นหาหมวดหมู่..."
                className="w-full px-4 py-2 bg-gray-100/70 border-none rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-blue-500/20 transition-all"
              />
            </div>

            {/* Tree List ของหมวดหมู่ */}
            <div className="mt-4 flex-1 overflow-y-auto pr-1 space-y-2.5">
              {filteredMainCategories.length === 0 ? (
                <div className="text-center py-8 text-xs text-gray-400">ไม่พบหมวดหมู่ที่ค้นหา</div>
              ) : (
                filteredMainCategories.map((mainCat) => {
                  const subCats = uniqueCategories.filter(c => c.parentId === (mainCat.id || mainCat.name))
                  return (
                    <div key={mainCat.id || mainCat.name} className="p-3 bg-gray-50/80 rounded-2xl border border-gray-200/80 hover:border-gray-300 transition-all">
                      {/* หมวดหมู่หลัก */}
                      <div className="flex items-center justify-between">
                        {editingId === mainCat.id ? (
                          <div className="flex items-center gap-1.5 flex-1 mr-2">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              className="px-2 py-1 border border-blue-400 rounded-lg text-xs outline-none flex-1"
                              autoFocus
                            />
                            <button onClick={() => handleSaveEdit(mainCat.id)} className="px-2 py-1 bg-green-600 text-white rounded-lg text-[10px] font-bold">บันทึก</button>
                            <button onClick={() => setEditingId(null)} className="px-2 py-1 bg-gray-200 text-gray-600 rounded-lg text-[10px]">ยกเลิก</button>
                          </div>
                        ) : (
                          <span className="font-bold text-gray-800 text-xs flex items-center gap-1.5">
                            📂 {mainCat.name}
                          </span>
                        )}

                        <div className="flex items-center gap-1">
                          <button 
                            onClick={() => { setEditingId(mainCat.id); setEditingName(mainCat.name); }}
                            className="p-1 text-xs text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                          >
                            ✏️
                          </button>
                          <button 
                            onClick={() => onDeleteCategory?.(mainCat.id)}
                            className="p-1 text-xs text-red-500 hover:bg-red-50 rounded-md transition-colors"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      {/* หมวดหมู่อย่อย */}
                      {subCats.length > 0 && (
                        <div className="mt-2 ml-3 pl-3 border-l-2 border-blue-200 space-y-1">
                          {subCats.map((subCat) => (
                            <div key={subCat.id || subCat.name} className="flex justify-between items-center p-2 bg-white rounded-xl border border-gray-100 text-xs text-gray-700">
                              {editingId === subCat.id ? (
                                <div className="flex items-center gap-1.5 flex-1 mr-2">
                                  <input
                                    type="text"
                                    value={editingName}
                                    onChange={(e) => setEditingName(e.target.value)}
                                    className="px-2 py-0.5 border border-blue-400 rounded text-xs outline-none flex-1"
                                    autoFocus
                                  />
                                  <button onClick={() => handleSaveEdit(subCat.id)} className="px-2 py-0.5 bg-green-600 text-white rounded text-[10px] font-bold">บันทึก</button>
                                  <button onClick={() => setEditingId(null)} className="px-2 py-0.5 bg-gray-200 text-gray-600 rounded text-[10px]">ยกเลิก</button>
                                </div>
                              ) : (
                                <span className="font-medium text-gray-600">↳ {subCat.name}</span>
                              )}
                              <div className="flex items-center gap-1">
                                <button onClick={() => { setEditingId(subCat.id); setEditingName(subCat.name); }} className="p-1 text-blue-600 hover:bg-blue-50 rounded">✏️</button>
                                <button onClick={() => onDeleteCategory?.(subCat.id)} className="p-1 text-red-500 hover:bg-red-50 rounded">🗑️</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* Footer */}
            <div className="mt-4 pt-3 border-t border-gray-100 flex justify-end">
              <button 
                onClick={() => setIsOpen(false)} 
                className="px-5 py-2 text-xs font-semibold text-gray-600 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
              >
                ปิดหน้าต่าง
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default CategoriesManager
