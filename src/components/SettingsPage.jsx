import React, { useState } from 'react';
import UnitsManager from './UnitsManager';
import CategoriesManager from './CategoriesManager';
import CsvTools from './CsvTools';
import BulkPriceTool from './BulkPriceTool';
import BackupTools from './BackupTools';
import TrashBin from './TrashBin';
import { useAuth } from '../context/AuthContext';
import { handleCleanDuplicateProducts } from '../utils/cleanProducts';

export default function SettingsPage({ units, categories }) {
  const { profile } = useAuth();
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor';
  const isAdmin = profile?.role === 'admin';
  const [copied, setCopied] = useState(false);

  // State สำหรับเปิด/ปิด Pop-up
  const [showUnitModal, setShowUnitModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);

  const shareUrl = `${window.location.origin}${window.location.pathname}?share=1`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl pb-12">
      <div>
        <h2 className="text-xl font-bold text-slate-800 mb-4">ตั้งค่า</h2>
      </div>

      {/* 1. ลิงก์แชร์ราคาให้ลูกค้า */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-lg font-bold text-slate-800 mb-2">ลิงก์แชร์ราคาให้ลูกค้า</h3>
        <p className="text-sm text-slate-500 mb-4">
          ลูกค้าเปิดลิงก์นี้ดูราคาได้เลย ไม่ต้องใส่ PIN — จะเห็นเฉพาะสินค้าที่ติ๊ก "แสดงในลิงก์แชร์ราคาให้ลูกค้า" ไว้ตอนเพิ่ม/แก้ไขสินค้าเท่านั้น
        </p>
        <button
          onClick={copyLink}
          className="flex items-center px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors font-medium text-sm"
        >
          <span className="mr-2">🔗</span>
          {copied ? 'คัดลอกแล้ว!' : 'คัดลอกลิงก์แชร์'}
        </button>
      </div>

      {/* 2. หน่วยที่ตั้งไว้ล่วงหน้า (ปุ่มเปิด Pop-up) */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-lg font-bold text-slate-800 mb-2">🏷️ หน่วยที่ตั้งไว้ล่วงหน้า</h3>
        <p className="text-sm text-slate-500 mb-4">
          มีหน่วยนับใช้งานจริง {units?.length || 0} รายการ
        </p>
        <button
          onClick={() => setShowUnitModal(true)}
          className="px-4 py-2 bg-slate-100 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-200 font-medium text-sm shadow-sm"
        >
          ⚙️ จัดการหน่วยนับ ({units?.length || 0})
        </button>
      </div>

      {/* 3. หมวดหมู่สินค้า (ปุ่มเปิด Pop-up) */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-lg font-bold text-slate-800 mb-2">📁 หมวดหมู่สินค้า</h3>
        <p className="text-sm text-slate-500 mb-4">
          มีหมวดหมู่ทั้งหมด {categories?.length || 0} รายการ
        </p>
        <button
          onClick={() => setShowCategoryModal(true)}
          className="px-4 py-2 bg-slate-100 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-200 font-medium text-sm shadow-sm"
        >
          ⚙️ จัดการหมวดหมู่ ({categories?.length || 0})
        </button>
      </div>

      {/* 4. นำเข้า / ส่งออกสินค้า */}
      <CsvTools />

      {/* 5. ปรับราคาแบบแผง */}
      <BulkPriceTool />

      {/* 6. ถังขยะ */}
      <TrashBin />

      {/* 7. สำรอง / กู้คืนข้อมูล */}
      <BackupTools />

      {/* Admin Zone: เคลียร์สินค้าชื่อซ้ำ */}
      {isAdmin && (
        <div className="pt-4">
          <button
            onClick={handleCleanDuplicateProducts}
            className="px-4 py-2 bg-amber-500 text-white rounded-xl hover:bg-amber-600 transition-colors text-sm font-medium shadow-sm"
          >
            🧹 เคลียร์สินค้าชื่อซ้ำในระบบ
          </button>
        </div>
      )}

      {/* ====== พื้นที่แสดงผล Pop-up (Modals) ====== */}
      {showUnitModal && (
        <UnitsManager
          units={units}
          onClose={() => setShowUnitModal(false)}
        />
      )}

      {showCategoryModal && (
        <CategoriesManager
          categories={categories}
          onClose={() => setShowCategoryModal(false)}
        />
      )}
    </div>
  );
}
