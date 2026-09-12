import React, { useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { createPortal } from 'react-dom';
import { db } from '../firebase';

export default function CategoriesManager({ categories = [], onClose }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftParent, setDraftParent] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const safeCategories = Array.isArray(categories) ? categories : [];
  const filteredCategories = safeCategories.filter((cat) => {
    const catName = typeof cat === 'string' ? cat : (cat?.name || '');
    return catName.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const resetForm = () => {
    setDraftName('');
    setDraftParent('');
    setEditingId(null);
    setFormOpen(false);
    setError('');
  };

  const startEdit = (cat) => {
    const catName = typeof cat === 'string' ? cat : (cat?.name || '');
    setEditingId(typeof cat === 'string' ? cat : cat?.id || null);
    setDraftName(catName);
    const parent = typeof cat === 'string' ? null : safeCategories.find((candidate) => candidate.id === cat?.parentCategory);
    setDraftParent(parent?.name || (typeof cat === 'string' ? '' : (cat?.parentCategory || '')));
    setFormOpen(true);
    setError('');
  };

  const handleSave = async () => {
    const name = draftName.trim();
    if (!name) {
      setError('กรุณากรอกชื่อหมวดหมู่');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        name,
        parentCategory: draftParent || null,
        updatedAt: serverTimestamp()
      };

      if (editingId) {
        await updateDoc(doc(db, 'categories', editingId), payload);
      } else {
        await addDoc(collection(db, 'categories'), {
          ...payload,
          createdAt: serverTimestamp()
        });
      }

      resetForm();
      onClose();
    } catch (err) {
      console.error('Save category failed:', err);
      setError('บันทึกหมวดหมู่ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!id || !window.confirm('ต้องการลบหมวดหมู่นี้ใช่หรือไม่')) return;
    try {
      await deleteDoc(doc(db, 'categories', id));
      if (editingId === id) resetForm();
    } catch (err) {
      console.error('Delete category failed:', err);
      alert('ลบหมวดหมู่ไม่สำเร็จ');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-6">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 mx-auto flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_30px_80px_rgba(15,23,42,0.22)]">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-100 text-lg shadow-sm">📁</div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">จัดการข้อมูล</p>
              <h2 className="text-xl font-bold text-slate-800">หมวดหมู่สินค้า</h2>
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
              <input type="text" placeholder="ค้นหาหมวดหมู่..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" autoFocus />
              <button type="button" onClick={() => { resetForm(); setFormOpen(true); }} className="shrink-0 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">+ เพิ่ม</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">พบ {filteredCategories.length} รายการ</p>
          </div>

          {formOpen ? (
            <div className="border-b border-blue-100 bg-blue-50 p-4">
              <div className="flex flex-col gap-2">
                <input type="text" value={draftName} onChange={(e) => setDraftName(e.target.value)} placeholder="ชื่อหมวดหมู่" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" autoFocus />
                <select value={draftParent} onChange={(e) => setDraftParent(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="">หมวดหมู่หลัก</option>
                  {safeCategories.filter((cat) => (typeof cat === 'string' ? cat : cat?.id) !== editingId).map((cat) => { const name = typeof cat === 'string' ? cat : (cat?.name || ''); return <option key={name} value={name}>{name}</option>; })}
                </select>
                <div className="flex gap-2">
                  <button type="button" onClick={handleSave} disabled={saving} className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก' : 'บันทึก'}</button>
                  <button type="button" onClick={resetForm} className="rounded-xl bg-white px-3 py-2 text-sm text-slate-600">ยกเลิก</button>
                </div>
              </div>
              {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {filteredCategories.length === 0 ? <div className="py-10 text-center text-sm text-slate-500">ไม่พบหมวดหมู่</div> : filteredCategories.map((cat, index) => {
              const catName = typeof cat === 'string' ? cat : (cat?.name || 'ไม่มีชื่อ');
              const catId = typeof cat === 'string' ? cat : (cat?.id || index);
              const parentCategory = typeof cat === 'string' ? '' : (cat?.parentCategory || '');
              const parent = safeCategories.find((candidate) => candidate.id === parentCategory);
              return <div key={catId} className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-3 last:border-b-0">
                <div className="min-w-0"><div className="truncate text-sm font-semibold text-slate-700">{catName}</div>{parentCategory && <div className="truncate text-xs text-slate-500">หมวดย่อยของ: {parent?.name || parentCategory}</div>}</div>
                <div className="ml-3 flex shrink-0 gap-2"><button type="button" onClick={() => startEdit(cat)} className="text-xs font-medium text-blue-700">แก้ไข</button><button type="button" onClick={() => handleDelete(catId)} className="text-xs font-medium text-red-700">ลบ</button></div>
              </div>;
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
