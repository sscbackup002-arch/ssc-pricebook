import React, { useEffect, useState } from 'react';
import { collection, doc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import UnitsManager from './UnitsManager';
import CategoriesManager from './CategoriesManager';
import CsvTools from './CsvTools';
import BulkPriceTool from './BulkPriceTool';
import BackupTools from './BackupTools';
import TrashBin from './TrashBin';
import BulkImageUploadTool from './BulkImageUploadTool';
import { useAuth } from '../context/AuthContext';
import { handleCleanDuplicateProducts } from '../utils/cleanProducts';
import { db } from '../firebase';
import { useShopSettings } from '../utils/shopSettings';

const uniqueCategoryCount = (categories) => new Set((categories || []).map((category) => `${category.parentCategory || ''}:${String(category.name || '').trim()}`).filter((key) => !key.endsWith(':'))).size;

export default function SettingsPage({ units, categories, products = [], onProductsChange }) {
  const { profile } = useAuth();
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor';
  const isAdmin = profile?.role === 'admin';
  const [copied, setCopied] = useState(false);
  const remoteShopDetails = useShopSettings();
  const [shopDetails, setShopDetails] = useState(remoteShopDetails);
  const [shopMessage, setShopMessage] = useState('');
  const [shopSaveError, setShopSaveError] = useState('');

  // State สำหรับเปิด/ปิด Pop-up
  const [showUnitModal, setShowUnitModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllMessage, setDeleteAllMessage] = useState('');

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

  useEffect(() => setShopDetails(remoteShopDetails), [remoteShopDetails]);

  const saveShopDetails = async () => {
    try {
      await setDoc(doc(db, 'settings', 'shop'), { ...shopDetails, updatedAt: serverTimestamp(), updatedByName: profile?.name || '' }, { merge: true });
      setShopDetails((current) => ({ ...current, ...shopDetails }));
      setShopMessage('บันทึกรายละเอียดร้านแล้ว');
      setShopSaveError('');
    } catch (error) {
      setShopSaveError(error?.message || 'บันทึกรายละเอียดร้านไม่สำเร็จ');
      setShopMessage('');
    }
  };

  const handleDeleteAllProducts = async () => {
    if (!isAdmin || deletingAll) return;
    setDeleteAllMessage('กำลังตรวจสอบรายการสินค้า...');
    let activeProducts;
    try {
      const productsSnapshot = await getDocs(collection(db, 'products'));
      activeProducts = productsSnapshot.docs.filter((item) => !item.data().deletedAt);
    } catch (error) {
      setDeleteAllMessage(`โหลดสินค้าไม่สำเร็จ: ${error.message}`);
      return;
    }
    if (!activeProducts.length) {
      alert('ไม่พบสินค้าที่ใช้งานอยู่');
      return;
    }
    if (!window.confirm(`ยืนยันย้ายสินค้าทั้งหมด ${activeProducts.length} รายการไปถังขยะหรือไม่?`)) return;
    if (!window.confirm('การทำรายการนี้จะซ่อนสินค้าทั้งหมดจากหน้าสินค้า แต่ยังกู้คืนได้จากถังขยะ ยืนยันอีกครั้งหรือไม่?')) return;
    setDeletingAll(true);
    setDeleteAllMessage(`กำลังย้ายสินค้า ${activeProducts.length} รายการไปถังขยะ...`);
    try {
      for (let index = 0; index < activeProducts.length; index += 450) {
        const batch = writeBatch(db);
        activeProducts.slice(index, index + 450).forEach((item) => {
          batch.update(doc(db, 'products', item.id), {
            deletedAt: serverTimestamp(),
            deletedBy: { name: profile?.name || '', role: profile?.role || '' },
            updatedAt: serverTimestamp()
          });
        });
        await batch.commit();
      }
      alert(`ย้ายสินค้าไปถังขยะแล้ว ${activeProducts.length} รายการ`);
      setDeleteAllMessage(`ย้ายสินค้า ${activeProducts.length} รายการไปถังขยะแล้ว`);
    } catch (error) {
      alert(`ลบสินค้าทั้งหมดไม่สำเร็จ: ${error.message}`);
      setDeleteAllMessage(`ย้ายสินค้าไม่สำเร็จ: ${error.code === 'permission-denied' ? 'ไม่มีสิทธิ์ หรือ Firestore rules ยังไม่อัปเดต' : error.message}`);
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl pb-12">
      <div>
        <h2 className="text-xl font-bold text-slate-800 mb-4">ตั้งค่า</h2>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-lg font-bold text-slate-800 mb-2">รายละเอียดร้านสำหรับหัวเอกสาร</h3>
        <p className="text-sm text-slate-500 mb-4">จัดการรายละเอียดร้านค้าแบบสากลของไทยผ่าน Popup เพื่อแยกข้อมูลที่อยู่ให้ชัดเจนและสะดวกต่อการพิมพ์เอกสาร</p>
        <button
          type="button"
          onClick={() => setShowShopModal(true)}
          className="px-4 py-2 bg-slate-800 text-white rounded-lg font-medium text-sm"
          disabled={!canEdit}
        >
          ✏️ ป้อนข้อมูลร้านค้า
        </button>
        {shopMessage && <p className="text-sm text-green-600 mt-2">{shopMessage}</p>}
        {shopSaveError && <p className="text-sm text-red-600 mt-2">{shopSaveError}</p>}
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
          มีหมวดหมู่ทั้งหมด {uniqueCategoryCount(categories)} รายการ
        </p>
        <button
          onClick={() => setShowCategoryModal(true)}
          className="px-4 py-2 bg-slate-100 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-200 font-medium text-sm shadow-sm"
        >
          ⚙️ จัดการหมวดหมู่ ({uniqueCategoryCount(categories)})
        </button>
      </div>

      {/* 4. นำเข้า / ส่งออกสินค้า */}
      <CsvTools units={units} categories={categories} />

      {/* 5. ปรับราคาแบบแผง */}
      <BulkPriceTool categories={categories} units={units} products={products} onProductsChange={onProductsChange} />

      {/* 5.1. อัปโหลดรูปภาพสินค้าแบบหลายรายการ */}
      <BulkImageUploadTool categories={categories} products={products} />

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
          <button
            onClick={handleDeleteAllProducts}
            disabled={deletingAll}
            className="ml-2 px-4 py-2 bg-red-100 text-red-700 rounded-xl hover:bg-red-200 transition-colors text-sm font-medium shadow-sm disabled:opacity-50"
          >
            {deletingAll ? 'กำลังย้ายไปถังขยะ...' : 'ลบสินค้าทั้งหมด'}
          </button>
          {deleteAllMessage && <p className="text-sm text-slate-500 mt-2">{deleteAllMessage}</p>}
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

      {showShopModal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowShopModal(false) }}>
          <div className="modal-card settings-manager" role="dialog" aria-modal="true" aria-labelledby="shop-details-title">
            <div className="page-head settings-manager-head">
              <div>
                <span className="eyebrow">รายละเอียดร้าน</span>
                <h2 id="shop-details-title">ข้อมูลร้านค้า</h2>
              </div>
              <button className="icon-btn" type="button" onClick={() => setShowShopModal(false)} aria-label="ปิด">✕</button>
            </div>

            <div className="stack">
              {[['name', 'ชื่อร้าน'], ['phone', 'โทรศัพท์'], ['email', 'อีเมล'], ['taxId', 'เลขผู้เสียภาษี'], ['bankAccountName', 'ชื่อบัญชี'], ['bankAccountNumber', 'เลขที่บัญชี']].map(([key, label]) => (
                <label className="field" key={key}>
                  <span>{label}</span>
                  <input className="search-input" value={shopDetails[key] || ''} onChange={(event) => setShopDetails({ ...shopDetails, [key]: event.target.value })} />
                </label>
              ))}

              <div className="field-row">
                <label className="field"><span>บ้านเลขที่</span><input className="search-input" value={shopDetails.houseNo || ''} onChange={(event) => setShopDetails({ ...shopDetails, houseNo: event.target.value })} /></label>
                <label className="field"><span>หมู่</span><input className="search-input" value={shopDetails.moo || ''} onChange={(event) => setShopDetails({ ...shopDetails, moo: event.target.value })} /></label>
              </div>

              <div className="field-row">
                <label className="field"><span>ซอย</span><input className="search-input" value={shopDetails.soi || ''} onChange={(event) => setShopDetails({ ...shopDetails, soi: event.target.value })} /></label>
                <label className="field"><span>ถนน</span><input className="search-input" value={shopDetails.road || ''} onChange={(event) => setShopDetails({ ...shopDetails, road: event.target.value })} /></label>
              </div>

              <div className="field-row">
                <label className="field"><span>ตำบล/แขวง</span><input className="search-input" value={shopDetails.subdistrict || ''} onChange={(event) => setShopDetails({ ...shopDetails, subdistrict: event.target.value })} /></label>
                <label className="field"><span>อำเภอ/เขต</span><input className="search-input" value={shopDetails.district || ''} onChange={(event) => setShopDetails({ ...shopDetails, district: event.target.value })} /></label>
              </div>

              <div className="field-row">
                <label className="field"><span>จังหวัด</span><input className="search-input" value={shopDetails.province || ''} onChange={(event) => setShopDetails({ ...shopDetails, province: event.target.value })} /></label>
                <label className="field"><span>รหัสไปรษณีย์</span><input className="search-input" value={shopDetails.postalCode || ''} onChange={(event) => setShopDetails({ ...shopDetails, postalCode: event.target.value })} /></label>
              </div>

              <div className="form-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setShowShopModal(false)}>ยกเลิก</button>
                <button type="button" className="btn btn-primary" onClick={async () => {
                  await saveShopDetails();
                  setShowShopModal(false);
                }} disabled={!canEdit}>บันทึกข้อมูลร้าน</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
