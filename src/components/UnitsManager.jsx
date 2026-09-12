import React, { useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { createPortal } from 'react-dom';
import { db } from '../firebase';

export default function UnitsManager({ units = [], onClose }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [draftName, setDraftName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const safeUnits = Array.isArray(units) ? units : [];
  const filteredUnits = safeUnits.filter((unit) => {
    const unitName = typeof unit === 'string' ? unit : (unit?.name || '');
    return unitName.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const resetForm = () => {
    setDraftName('');
    setEditingId(null);
    setError('');
  };

  const startEdit = (unit) => {
    const unitName = typeof unit === 'string' ? unit : (unit?.name || '');
    setEditingId(typeof unit === 'string' ? unit : unit?.id || null);
    setDraftName(unitName);
    setError('');
  };

  const handleSave = async () => {
    const name = draftName.trim();
    if (!name) {
      setError('กรุณากรอกชื่อหน่วยนับ');
      return;
    }

    try {
      setSaving(true);
      if (editingId) {
        await updateDoc(doc(db, 'units', editingId), {
          name,
          updatedAt: serverTimestamp()
        });
      } else {
        await addDoc(collection(db, 'units'), {
          name,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      resetForm();
      onClose();
    } catch (err) {
      console.error('Save unit failed:', err);
      setError('บันทึกหน่วยนับไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!id || !window.confirm('ต้องการลบหน่วยนับนี้ใช่หรือไม่')) return;
    try {
      await deleteDoc(doc(db, 'units', id));
      if (editingId === id) resetForm();
    } catch (err) {
      console.error('Delete unit failed:', err);
      alert('ลบหน่วยนับไม่สำเร็จ');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-6">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 mx-auto flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_30px_80px_rgba(15,23,42,0.22)]">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-100 text-lg shadow-sm">🏷️</div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">จัดการข้อมูล</p>
              <h2 className="text-xl font-bold text-slate-800">หน่วยนับ</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-slate-600 transition hover:bg-red-100 hover:text-red-600"
            aria-label="ปิดหน้าต่าง"
          >
            ✕
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-0 md:grid-cols-[1.2fr_0.8fr]">
          <section className="flex min-h-0 flex-col border-b border-slate-200 bg-slate-50 md:border-b-0 md:border-r">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
              <div>
                <p className="text-xs font-medium text-slate-500">รายการ</p>
                <p className="text-sm font-semibold text-slate-700">{filteredUnits.length} รายการ</p>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                + เพิ่มใหม่
              </button>
            </div>

            <div className="p-4">
              <label className="mb-2 block text-sm font-medium text-slate-700">ค้นหา</label>
              <input
                type="text"
                placeholder="ค้นหาชื่อหน่วยนับ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-4">
              {filteredUnits.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                  ไม่มีข้อมูล หรือ ไม่พบหน่วยนับที่ค้นหา
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredUnits.map((unit, index) => {
                    const unitName = typeof unit === 'string' ? unit : (unit?.name || 'ไม่มีชื่อ');
                    const unitId = typeof unit === 'string' ? unit : (unit?.id || index);

                    return (
                      <div
                        key={unitId}
                        className={`flex items-center justify-between rounded-2xl border px-3 py-2.5 shadow-sm transition ${editingId === unitId ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white'}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-slate-700">{unitName}</div>
                        </div>

                        <div className="ml-3 flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(unit)}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                          >
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(unitId)}
                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                          >
                            ลบ
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <section className="flex min-h-0 flex-col overflow-y-auto bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">ฟอร์ม</p>
                <h3 className="text-lg font-bold text-slate-800">{editingId ? 'แก้ไขหน่วยนับ' : 'เพิ่มหน่วยนับใหม่'}</h3>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  ล้าง
                </button>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">ชื่อหน่วยนับ</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="กรอกชื่อหน่วยนับ"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                />
              </div>

              {error && <p className="text-sm text-red-600">{error}</p>}

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-500">คำแนะนำ</p>
                <p className="mt-1 text-sm text-slate-600">ใช้ฟอร์มนี้เพื่อเพิ่มหรือแก้ไขชื่อตัวเลือกหน่วยที่ใช้ในสินค้าของร้าน</p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400"
                >
                  {saving ? 'กำลังบันทึก...' : editingId ? 'บันทึกการแก้ไข' : 'เพิ่มหน่วยนับ'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}
