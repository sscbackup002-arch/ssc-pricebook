import React, { useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { createPortal } from 'react-dom';
import { db } from '../firebase';

export default function UnitsManager({ units = [], onClose }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [draftName, setDraftName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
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
    setFormOpen(false);
    setError('');
  };

  const startEdit = (unit) => {
    const unitName = typeof unit === 'string' ? unit : (unit?.name || '');
    setEditingId(typeof unit === 'string' ? unit : unit?.id || null);
    setDraftName(unitName);
    setFormOpen(true);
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

      <div className="relative z-10 mx-auto flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_30px_80px_rgba(15,23,42,0.22)]">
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

        <div className="flex min-h-0 flex-1 flex-col bg-slate-50">
          <div className="border-b border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="ค้นหาหน่วยนับ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                autoFocus
              />
              <button type="button" onClick={() => { resetForm(); setFormOpen(true); }} className="shrink-0 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
                + เพิ่ม
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">พบ {filteredUnits.length} รายการ</p>
          </div>

          {formOpen ? (
            <div className="border-b border-blue-100 bg-blue-50 p-4">
              <div className="flex gap-2">
                <input type="text" value={draftName} onChange={(e) => setDraftName(e.target.value)} placeholder="ชื่อหน่วยนับ" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" autoFocus />
                <button type="button" onClick={handleSave} disabled={saving} className="rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก' : 'บันทึก'}</button>
                <button type="button" onClick={resetForm} className="rounded-xl bg-white px-3 py-2 text-sm text-slate-600">ยกเลิก</button>
              </div>
              {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {filteredUnits.length === 0 ? <div className="py-10 text-center text-sm text-slate-500">ไม่พบหน่วยนับ</div> : filteredUnits.map((unit, index) => {
              const unitName = typeof unit === 'string' ? unit : (unit?.name || 'ไม่มีชื่อ');
              const unitId = typeof unit === 'string' ? unit : (unit?.id || index);
              return <div key={unitId} className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-3 last:border-b-0">
                <span className="min-w-0 truncate text-sm font-semibold text-slate-700">{unitName}</span>
                <div className="ml-3 flex shrink-0 gap-2">
                  <button type="button" onClick={() => startEdit(unit)} className="text-xs font-medium text-blue-700">แก้ไข</button>
                  <button type="button" onClick={() => handleDelete(unitId)} className="text-xs font-medium text-red-700">ลบ</button>
                </div>
              </div>;
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
