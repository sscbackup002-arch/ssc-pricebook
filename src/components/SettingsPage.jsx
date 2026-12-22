import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { useShopSettings } from '../utils/shopSettings'
import { cleanDuplicateProducts } from '../utils/cleanProducts'
import PopupLayer from './PopupLayer'
import Icon from './Icon'
import UnitsManager from './UnitsManager'
import CategoriesManager from './CategoriesManager'
import CsvTools from './CsvTools'
import BulkPriceTool from './BulkPriceTool'
import BackupTools from './BackupTools'
import TrashBin from './TrashBin'
import BulkImageUploadTool from './BulkImageUploadTool'
import LegacyImageFitTool from './LegacyImageFitTool'
import PromptPayQrPopup from './PromptPayQrPopup'
import PromptPayAccountsEditor from './PromptPayAccountsEditor'
import { getPromptPayAccounts } from '../utils/promptPay'

const uniqueCategoryCount = (categories) => new Set((categories || []).map((category) => `${category.parentCategory || ''}:${String(category.name || '').trim()}`).filter((key) => !key.endsWith(':'))).size
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const roleLabels = { admin: 'แอดมิน', editor: 'ผู้แก้ไข', guest: 'ดูอย่างเดียว' }

const toMillis = (value) => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : 0)

function SettingRow({ icon, title, subtitle, count, tone, onClick }) {
  return (
    <button type="button" className={`settings-row settings-row-${tone}`} onClick={onClick}>
      <span className="settings-row-icon"><Icon name={icon} /></span>
      <span className="settings-row-copy">
        <span className="settings-row-title">{title}</span>
        <span className="settings-row-subtitle">{subtitle}</span>
      </span>
      {count !== undefined && <span className="settings-row-count">{count}</span>}
      <span className="settings-row-chevron" aria-hidden="true">›</span>
    </button>
  )
}

function SettingsGroup({ title, children, className = '' }) {
  if (!children) return null
  return (
    <section className={`settings-group ${className}`}>
      <h3>{title}</h3>
      <div className="settings-group-rows">{children}</div>
    </section>
  )
}

function ProductDetailsPopup({ categories, units, products, onProductsChange, isAdmin, onClose }) {
  const [view, setView] = useState('home')
  const [visited, setVisited] = useState(() => new Set())
  const [primaryAction, setPrimaryAction] = useState(null)
  const headingRef = useRef(null)
  const pagerRef = useRef(null)
  const tileRefs = useRef({})
  const previousDetail = useRef('')
  const viewRef = useRef(view)
  const primaryActions = useRef({})
  viewRef.current = view
  const activeProducts = products.filter((product) => !product.deletedAt)
  const detailItems = [
    { id: 'price', title: 'ปรับราคา', description: 'ปรับราคาสินค้าหลายรายการ', icon: 'price' },
    { id: 'supplier', title: 'ผู้จัดจำหน่าย', description: 'กำหนดบริษัทและรหัสผู้จำหน่าย', icon: 'store' },
    { id: 'images', title: 'จัดการรูปภาพ', description: 'เพิ่มและจัดรูปสินค้าหลายรายการ', icon: 'image' },
    ...(isAdmin ? [{ id: 'image-fit', title: 'จัดรูปเดิมให้พอดี', description: 'ปรับภาพสินค้าที่มีอยู่แล้ว', icon: 'expand' }] : [])
  ]
  const selectedItem = detailItems.find((item) => item.id === view)
  const priceToolActive = view === 'price' || view === 'supplier'

  const updatePrimaryAction = useCallback((id, action) => {
    if (action) primaryActions.current[id] = action
    else delete primaryActions.current[id]
    if (viewRef.current === id) setPrimaryAction(action)
  }, [])

  useEffect(() => {
    if (pagerRef.current) pagerRef.current.scrollLeft = 0
    if (view === 'home') {
      if (previousDetail.current) {
        const tile = tileRefs.current[previousDetail.current]
        if (tile) requestAnimationFrame(() => {
          tile.focus({ preventScroll: true })
          if (pagerRef.current) pagerRef.current.scrollLeft = 0
        })
      }
      return
    }
    previousDetail.current = view
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true })
      if (pagerRef.current) pagerRef.current.scrollLeft = 0
    })
  }, [view])

  const openDetail = (id) => {
    previousDetail.current = id
    viewRef.current = id
    setPrimaryAction(primaryActions.current[id] || null)
    setVisited((current) => new Set(current).add(id))
    setView(id)
  }
  const goBack = () => {
    viewRef.current = 'home'
    setPrimaryAction(null)
    setView('home')
  }
  const onEscape = () => {
    if (view !== 'home') goBack()
    else onClose()
  }

  return (
    <PopupLayer
      title={selectedItem?.title || 'จัดการรายละเอียดสินค้า'}
      description={selectedItem?.description || 'เลือกหมวดหมู่ที่ต้องการจัดการ'}
      onClose={onClose}
      onEscape={onEscape}
      footer={primaryAction && selectedItem && (
        <div className="settings-details-primary-footer">
          {primaryAction.description && <p>{primaryAction.description}</p>}
          {primaryAction.hint && <span>{primaryAction.hint}</span>}
          <button
            type={primaryAction.formId ? 'submit' : 'button'}
            form={primaryAction.formId}
            className="btn btn-primary"
            onClick={primaryAction.onClick}
            disabled={primaryAction.disabled}
          >
            {primaryAction.label}
          </button>
        </div>
      )}
      headerContent={selectedItem && (
        <button type="button" className="btn btn-ghost settings-details-back" onClick={goBack}>
          <Icon name="chevron-left" size={18} /> กลับ
        </button>
      )}
      className="settings-popup settings-popup-wide settings-details-popup"
    >
      <div ref={pagerRef} className={`settings-details-pager ${view !== 'home' ? 'is-detail' : ''}`}>
        <div className="settings-details-track">
          <section
            className="settings-details-panel settings-details-home"
            aria-label="หมวดจัดการรายละเอียดสินค้า"
            aria-hidden={view !== 'home'}
            ref={(element) => { if (element) element.inert = view !== 'home' }}
          >
            <div className="settings-details-grid">
              {detailItems.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  ref={(element) => { tileRefs.current[item.id] = element }}
                  className="settings-details-card"
                  onClick={() => openDetail(item.id)}
                  aria-label={`${item.title}: ${item.description}`}
                >
                  <Icon name={item.icon} size={28} />
                  <span className="settings-details-card-title">{item.title}</span>
                  <span className="settings-details-card-description">{item.description}</span>
                  <span className="settings-details-card-count">{activeProducts.length.toLocaleString('th-TH')} สินค้า</span>
                </button>
              ))}
            </div>
          </section>
          <section
            className="settings-details-panel settings-details-content"
            aria-label={selectedItem?.title || 'รายละเอียดหมวดหมู่'}
            aria-hidden={view === 'home'}
            ref={(element) => { if (element) element.inert = view === 'home' }}
          >
            <h2 ref={headingRef} className="settings-details-content-heading" tabIndex={-1}>{selectedItem?.title}</h2>
            {(visited.has('price') || visited.has('supplier')) && (
              <div
                className={`settings-details-tool ${priceToolActive ? 'is-active' : ''}`}
                aria-hidden={!priceToolActive}
                ref={(element) => { if (element) element.inert = !priceToolActive }}
              >
                <BulkPriceTool
                  categories={categories}
                  units={units}
                  products={products}
                  onProductsChange={onProductsChange}
                  toolMode={view === 'supplier' ? 'supplier' : 'price'}
                  onPrimaryAction={updatePrimaryAction}
                />
              </div>
            )}
            {visited.has('images') && (
              <div className={`settings-details-tool ${view === 'images' ? 'is-active' : ''}`} aria-hidden={view !== 'images'} ref={(element) => { if (element) element.inert = view !== 'images' }}>
                <BulkImageUploadTool categories={categories} products={products} embedded onPrimaryAction={updatePrimaryAction} />
              </div>
            )}
            {isAdmin && visited.has('image-fit') && (
              <div className={`settings-details-tool ${view === 'image-fit' ? 'is-active' : ''}`} aria-hidden={view !== 'image-fit'} ref={(element) => { if (element) element.inert = view !== 'image-fit' }}>
                <LegacyImageFitTool categories={categories} products={activeProducts} onPrimaryAction={updatePrimaryAction} />
              </div>
            )}
          </section>
        </div>
      </div>
    </PopupLayer>
  )
}

export default function SettingsPage({ units = [], categories = [], products = [], onProductsChange }) {
  const { profile } = useAuth()
  const canEdit = profile?.role === 'admin' || profile?.role === 'editor'
  const isAdmin = profile?.role === 'admin'
  const [activeDialog, setActiveDialog] = useState('')
  const [dangerOpen, setDangerOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [infoDialog, setInfoDialog] = useState('')
  const [shopBusy, setShopBusy] = useState(false)
  const [shopError, setShopError] = useState('')
  const [dangerMessage, setDangerMessage] = useState('')
  const [deletingAll, setDeletingAll] = useState(false)
  const [deletePhrase, setDeletePhrase] = useState('')
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false)
  const [promptPayTest, setPromptPayTest] = useState(null)
  const [promptPayDraft, setPromptPayDraft] = useState({ accounts: [], defaultId: '' })
  const remoteShopDetails = useShopSettings()
  const [shopDetails, setShopDetails] = useState(remoteShopDetails)
  const shareUrl = `${window.location.origin}${window.location.pathname}?share=1`
  const activeProducts = useMemo(() => products.filter((product) => !product.deletedAt), [products])
  const trashedCount = useMemo(
    () => products.filter((product) => product.deletedAt && toMillis(product.deletedAt) >= Date.now() - RETENTION_MS).length,
    [products]
  )
  const duplicateGroups = useMemo(() => {
    const groups = new Map()
    activeProducts.forEach((product) => {
      const name = String(product.name || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(product)
    })
    return [...groups.values()].filter((group) => group.length > 1)
  }, [activeProducts])
  const duplicatePreview = useMemo(() => duplicateGroups.slice(0, 10).map((group) => ({
    keep: group[0],
    move: group.slice(1)
  })), [duplicateGroups])

  useEffect(() => setShopDetails(remoteShopDetails), [remoteShopDetails])
  useEffect(() => {
    if (activeDialog !== 'details') setInfoDialog('')
  }, [activeDialog])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      setShopError(`คัดลอกลิงก์ไม่สำเร็จ: ${error.message}`)
    }
  }

  const saveShopDetails = async () => {
    setShopBusy(true)
    setShopError('')
    try {
      const { promptPayAccounts: _a, promptPayDefaultId: _d, promptPayId: _i, ...shopOnly } = shopDetails
      await setDoc(doc(db, 'settings', 'shop'), {
        ...shopOnly,
        updatedAt: serverTimestamp(),
        updatedByName: profile?.name || ''
      }, { merge: true })
      setActiveDialog('')
    } catch (error) {
      setShopError(`บันทึกรายละเอียดร้านไม่สำเร็จ: ${error.message}`)
    } finally {
      setShopBusy(false)
    }
  }

  const savePromptPay = async () => {
    if (!isAdmin) return
    setShopBusy(true)
    setShopError('')
    try {
      const { accounts, defaultId } = promptPayDraft
      const defaultAccount = accounts.find((account) => account.id === defaultId) || accounts[0]
      await setDoc(doc(db, 'settings', 'shop'), {
        promptPayAccounts: accounts,
        promptPayDefaultId: defaultAccount?.id || '',
        promptPayId: defaultAccount?.promptPayId || '',
        updatedAt: serverTimestamp(),
        updatedByName: profile?.name || ''
      }, { merge: true })
      setActiveDialog('')
    } catch (error) {
      setShopError(`บันทึกบัญชีธนาคารไม่สำเร็จ: ${error.message}`)
    } finally {
      setShopBusy(false)
    }
  }

  const deleteAllProducts = async () => {
    if (!isAdmin || deletingAll || deletePhrase.trim() !== 'ลบทั้งหมด') return
    setDeletingAll(true)
    setDangerMessage('กำลังตรวจสอบรายการสินค้า...')
    try {
      const productsSnapshot = await getDocs(collection(db, 'products'))
      const targets = productsSnapshot.docs.filter((item) => !item.data().deletedAt)
      if (!targets.length) {
        setDangerMessage('ไม่พบสินค้าที่ใช้งานอยู่')
        return
      }
      for (let index = 0; index < targets.length; index += 450) {
        const batch = writeBatch(db)
        targets.slice(index, index + 450).forEach((item) => batch.update(doc(db, 'products', item.id), {
          deletedAt: serverTimestamp(),
          deletedBy: { name: profile?.name || '', role: profile?.role || '' },
          updatedAt: serverTimestamp()
        }))
        await batch.commit()
      }
      setDangerMessage(`ย้ายสินค้า ${targets.length} รายการไปถังขยะแล้ว`)
      setDeletePhrase('')
    } catch (error) {
      setDangerMessage(`ย้ายสินค้าไม่สำเร็จ: ${error.code === 'permission-denied' ? 'ไม่มีสิทธิ์ หรือ Firestore rules ยังไม่อัปเดต' : error.message}`)
    } finally {
      setDeletingAll(false)
    }
  }

  const cleanDuplicates = async () => {
    if (!isAdmin || cleaningDuplicates || !duplicateGroups.length) return
    setCleaningDuplicates(true)
    setDangerMessage('กำลังย้ายสินค้าชื่อซ้ำไปถังขยะ...')
    try {
      const result = await cleanDuplicateProducts()
      setDangerMessage(result.duplicateCount
        ? `ย้ายสินค้าชื่อซ้ำไปถังขยะแล้ว ${result.duplicateCount} รายการ`
        : 'ไม่พบสินค้าที่มีชื่อซ้ำกัน')
    } catch (error) {
      setDangerMessage(`เคลียร์สินค้าชื่อซ้ำไม่สำเร็จ: ${error.message}`)
    } finally {
      setCleaningDuplicates(false)
    }
  }

  const promptPayAccounts = useMemo(() => getPromptPayAccounts(shopDetails), [shopDetails])

  const groups = [
    {
      title: 'ร้านและการแชร์',
      className: 'settings-group-shop',
      rows: [
        ...(canEdit ? [{ icon: 'store', title: 'ข้อมูลหัวเอกสาร', subtitle: 'รายละเอียดร้านที่แสดงบนเอกสาร', tone: 'shop', onClick: () => { setShopError(''); setActiveDialog('shop') } }] : []),
        ...(isAdmin ? [{ icon: 'qr', title: 'บัญชีธนาคาร', subtitle: `${promptPayAccounts.length} บัญชี · ใช้สร้าง QR รับเงิน`, count: promptPayAccounts.length, tone: 'shop', onClick: () => { setShopError(''); setPromptPayDraft({ accounts: promptPayAccounts, defaultId: shopDetails.promptPayDefaultId || promptPayAccounts[0]?.id || '' }); setActiveDialog('promptpay') } }] : []),
        { icon: 'share', title: 'ลิงก์แชร์ราคาให้ลูกค้า', subtitle: 'เปิดดูตัวอย่างและคัดลอกลิงก์', tone: 'shop', onClick: () => setActiveDialog('share') }
      ]
    },
    {
      title: 'ข้อมูลพื้นฐาน',
      className: 'settings-group-data',
      rows: [
        { icon: 'unit', title: 'หน่วยนับ', subtitle: `${units.length} รายการ`, count: units.length, tone: 'data', onClick: () => setActiveDialog('units') },
        { icon: 'category', title: 'หมวดหมู่สินค้า', subtitle: `${uniqueCategoryCount(categories)} รายการ`, count: uniqueCategoryCount(categories), tone: 'data', onClick: () => setActiveDialog('categories') }
      ]
    },
    {
      title: 'เครื่องมือสินค้า',
      className: 'settings-group-tools',
      rows: [
        { icon: 'price', title: 'จัดการรายละเอียดสินค้า', subtitle: 'ปรับราคา ผู้จัดจำหน่าย และจัดรูปภาพหลายรายการ', count: activeProducts.length, tone: 'tools', onClick: () => setActiveDialog('details') },
        { icon: 'sheet', title: 'นำเข้า/ส่งออก Excel-CSV', subtitle: 'จัดการข้อมูลสินค้าด้วยไฟล์', tone: 'tools', onClick: () => setActiveDialog('csv') },
        { icon: 'trash', title: 'ถังขยะ', subtitle: 'เก็บรายการที่ลบไว้ 30 วัน', count: trashedCount, tone: 'tools', onClick: () => setActiveDialog('trash') }
      ]
    },
    ...(isAdmin ? [{
      title: 'ข้อมูลและสำรอง',
      className: 'settings-group-backup',
      rows: [
        { icon: 'backup', title: 'สำรอง/กู้คืนข้อมูล', subtitle: 'ดาวน์โหลดหรือกู้คืนข้อมูลระบบ', tone: 'backup', onClick: () => setActiveDialog('backup') }
      ]
    }] : []),
  ]

  const shopFields = [['name', 'ชื่อร้าน'], ['phone', 'โทรศัพท์'], ['email', 'อีเมล'], ['taxId', 'เลขผู้เสียภาษี'], ['bankName', 'ธนาคาร'], ['bankAccountName', 'ชื่อบัญชี'], ['bankAccountNumber', 'เลขที่บัญชี']]
  const addressFields = [['houseNo', 'บ้านเลขที่'], ['moo', 'หมู่'], ['soi', 'ซอย'], ['road', 'ถนน'], ['subdistrict', 'ตำบล/แขวง'], ['district', 'อำเภอ/เขต'], ['province', 'จังหวัด'], ['postalCode', 'รหัสไปรษณีย์']]

  return (
    <div className="settings-page">
      <header className="settings-page-head">
        <h2>ตั้งค่า</h2>
        <span className={`settings-role-chip settings-role-${profile?.role || 'guest'}`}>
          {roleLabels[profile?.role] || 'ดูอย่างเดียว'}
        </span>
      </header>

      <div className="settings-groups">
        {groups.map((group) => (
          <SettingsGroup key={group.title} title={group.title} className={group.className}>
            {group.rows.map((row) => <SettingRow key={row.title} {...row} />)}
          </SettingsGroup>
        ))}
        {isAdmin && (
          <section className="settings-group settings-group-danger settings-danger-fold">
            <button
              className="settings-danger-toggle"
              type="button"
              aria-expanded={dangerOpen}
              onClick={() => setDangerOpen((open) => !open)}
            >
              <span>โซนอันตราย</span><span aria-hidden="true">{dangerOpen ? '−' : '+'}</span>
            </button>
            {dangerOpen && <div className="settings-group-rows">
              <SettingRow icon="clean" title="เคลียร์สินค้าชื่อซ้ำ" subtitle={`พบ ${duplicateGroups.length} กลุ่มที่ชื่อซ้ำ`} count={duplicateGroups.length} tone="danger" onClick={() => { setDangerMessage(''); setActiveDialog('duplicates') }} />
              <SettingRow icon="delete" title="ลบสินค้าทั้งหมด" subtitle={`${activeProducts.length} รายการที่ยังใช้งานอยู่`} count={activeProducts.length} tone="danger" onClick={() => { setDeletePhrase(''); setDangerMessage(''); setActiveDialog('deleteAll') }} />
            </div>}
          </section>
        )}
        {infoDialog === 'price' && activeDialog === 'price' && (
          <PopupLayer title="เกี่ยวกับการปรับราคา" description="รายละเอียดการคำนวณราคาเป็นชุด" onClose={() => setInfoDialog('')} className="settings-popup">
            <p className="muted small">การปรับราคาอ้างอิงลำดับ Step หน่วยในข้อมูลสินค้า และไม่บันทึกลงประวัติราคารายสินค้า หน่วยที่เลือกจะเพิ่ม Step ใหม่เมื่อเลือกตั้งราคาใหม่ หรืออัปเดต Step ชื่อเดียวกัน</p>
          </PopupLayer>
        )}
        {infoDialog === 'images' && activeDialog === 'images' && (
          <PopupLayer title="เกี่ยวกับการจัดการรูปภาพ" description="เพิ่มรูปให้สินค้าหลายรายการในครั้งเดียว" onClose={() => setInfoDialog('')} className="settings-popup">
            <p className="muted small">เลือกรูปภาพหลายไฟล์ ระบบจับคู่รูปกับสินค้าให้ตรวจสอบก่อนบันทึก และยังสามารถเลือกยกเว้นสินค้าบางรายการได้</p>
          </PopupLayer>
        )}
      </div>

      {activeDialog === 'units' && <UnitsManager units={units} onClose={() => setActiveDialog('')} />}
      {activeDialog === 'categories' && <CategoriesManager categories={categories} onClose={() => setActiveDialog('')} />}
      {activeDialog === 'trash' && <TrashBin onClose={() => setActiveDialog('')} openInitially />}

      {activeDialog === 'shop' && (
        <PopupLayer
          title="ข้อมูลหัวเอกสาร"
          description="ข้อมูลร้านที่จะแสดงบนหัวเอกสาร"
          onClose={() => setActiveDialog('')}
          className="settings-popup"
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setActiveDialog('')}>ยกเลิก</button><button type="button" className="btn btn-primary" onClick={saveShopDetails} disabled={!canEdit || shopBusy}>{shopBusy ? 'กำลังบันทึก...' : 'บันทึกข้อมูลร้าน'}</button></>}
        >
          <div className="settings-form-grid">
            {shopFields.map(([key, label]) => <label className="field" key={key}><span>{label}</span><input className="search-input" value={shopDetails[key] || ''} onChange={(event) => setShopDetails({ ...shopDetails, [key]: event.target.value })} disabled={!canEdit} /></label>)}
            {addressFields.map(([key, label]) => <label className="field" key={key}><span>{label}</span><input className="search-input" value={shopDetails[key] || ''} onChange={(event) => setShopDetails({ ...shopDetails, [key]: event.target.value })} disabled={!canEdit} /></label>)}
          </div>
          {shopError && <p className="error-text" role="alert">{shopError}</p>}
          {!canEdit && <p className="muted small">บัญชีนี้ดูข้อมูลได้ แต่ไม่มีสิทธิ์แก้ไข</p>}
        </PopupLayer>
      )}
      {activeDialog === 'promptpay' && isAdmin && (
        <PopupLayer
          title="บัญชีธนาคาร"
          description="ข้อมูลบัญชีธนาคารและ PromptPay ที่ผูกไว้สำหรับสร้าง QR รับเงิน"
          onClose={() => setActiveDialog('')}
          className="settings-popup"
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setActiveDialog('')}>ยกเลิก</button><button type="button" className="btn btn-primary" onClick={savePromptPay} disabled={shopBusy}>{shopBusy ? 'กำลังบันทึก...' : 'บันทึกบัญชีธนาคาร'}</button></>}
        >
          <PromptPayAccountsEditor
            accounts={promptPayDraft.accounts}
            defaultId={promptPayDraft.defaultId}
            onInfo={() => setInfoDialog('promptpay')}
            onTest={(account) => setPromptPayTest(account)}
            onChange={setPromptPayDraft}
          />
          {shopError && <p className="error-text" role="alert">{shopError}</p>}
        </PopupLayer>
      )}
      {infoDialog === 'promptpay' && <PopupLayer title="เกี่ยวกับบัญชีธนาคารและ QR" description="ต้องกรอกอะไร และข้อมูลถูกใช้อย่างไร" onClose={() => setInfoDialog('')} className="settings-popup">
        <div className="stack">
          <p className="small"><strong>ต้องกรอก:</strong> ชื่อเรียกบัญชีและหมายเลข PromptPay ที่ผูกกับบัญชีธนาคาร ส่วนชื่อธนาคาร เลขบัญชี และชื่อบัญชีใช้แสดงให้ลูกค้าและไม่บังคับ</p>
          <p className="small"><strong>หมายเลขสำหรับ QR:</strong> ต้องเป็นเบอร์มือถือ 10 หลักขึ้นต้น 0, เลขผู้เสียภาษี/ประชาชน 13 หลัก หรือ e-Wallet 15 หลักที่ผูกกับบัญชีธนาคาร เลขบัญชีธนาคารอย่างเดียวไม่สามารถสร้าง PromptPay QR ที่แอปธนาคารสแกนโอนได้</p>
          <p className="small"><strong>การเลือกบัญชี:</strong> เพิ่มได้หลายบัญชี ติ๊กบัญชีค่าเริ่มต้น และเปลี่ยนบัญชีได้ในหน้าต่าง QR รับเงินทุกครั้ง</p>
          <p className="muted small">หมายเลขถูกฝังใน QR และถอดอ่านได้ จึงแนะนำเบอร์ร้านหรือเลขผู้เสียภาษีนิติบุคคล มากกว่าเลขบัตรประชาชนส่วนตัว ข้อมูลร้านเก็บใน settings/shop ซึ่งผู้ใช้ที่มี session ทุกบทบาทอ่านได้ตาม Firestore rules ส่วนการเขียนทำได้เฉพาะ editor และ admin</p>
        </div>
      </PopupLayer>}
      {promptPayTest && <PromptPayQrPopup shop={{ ...shopDetails, promptPayAccounts: [promptPayTest], promptPayDefaultId: promptPayTest.id }} total={1} documentKind="quote" canEdit={false} onClose={() => setPromptPayTest(null)} onConfirmPayment={async () => {}} />}

      {activeDialog === 'share' && (
        <PopupLayer title="ลิงก์แชร์ราคาให้ลูกค้า" description="ลูกค้าเปิดดูรายการที่แชร์ได้โดยไม่ต้องใส่ PIN" onClose={() => setActiveDialog('')} className="settings-popup">
          <label className="field"><span>ลิงก์สำหรับแชร์</span><input className="search-input" value={shareUrl} readOnly /></label>
          <div className="settings-dialog-actions">
            <button type="button" className="btn btn-primary" onClick={copyLink}><Icon name="copy" />{copied ? 'คัดลอกแล้ว ✓' : 'คัดลอกลิงก์'}</button>
            <a className="btn btn-secondary" href={`${window.location.pathname}?share=1`} target="_blank" rel="noreferrer">เปิดดูตัวอย่าง</a>
          </div>
          {shopError && <p className="error-text" role="alert">{shopError}</p>}
        </PopupLayer>
      )}

      {activeDialog === 'details' && (
        <ProductDetailsPopup
          categories={categories}
          units={units}
          products={products}
          onProductsChange={onProductsChange}
          isAdmin={isAdmin}
          onClose={() => setActiveDialog('')}
        />
      )}
      {activeDialog === 'csv' && (
        <PopupLayer title="นำเข้า/ส่งออก Excel-CSV" description="ดาวน์โหลดข้อมูลสินค้า หรือเลือกไฟล์เพื่อนำเข้า" onClose={() => setActiveDialog('')} className="settings-popup settings-popup-wide">
          <CsvTools units={units} categories={categories} />
          <details className="settings-info-details">
            <summary>รูปแบบไฟล์ที่รองรับ</summary>
            <p>รองรับ .xlsx, .xls และ .csv ใช้หัวคอลัมน์ภาษาไทยหรืออังกฤษได้ มีหลาย Step/หน่วยราคาและหลายเบอร์ต่อสินค้า ระบบตรวจจับคอลัมน์และแสดงตัวอย่างก่อนนำเข้า หมวดหมู่และหน่วยใหม่ในไฟล์จะเพิ่มเข้ารายการให้อัตโนมัติ</p>
          </details>
        </PopupLayer>
      )}
      {activeDialog === 'backup' && isAdmin && (
        <PopupLayer title="สำรอง/กู้คืนข้อมูล" description="สำรองสินค้า หน่วยนับ หมวดหมู่ และต้นทุนเป็นไฟล์ JSON" onClose={() => setActiveDialog('')} className="settings-popup">
          <BackupTools embedded />
        </PopupLayer>
      )}

      {activeDialog === 'duplicates' && isAdmin && (
        <PopupLayer title="เคลียร์สินค้าชื่อซ้ำ" description="ตัวแรกของแต่ละชื่อจะเก็บไว้ ส่วนรายการซ้ำจะย้ายไปถังขยะ" onClose={() => setActiveDialog('')} className="settings-popup">
          <div className="settings-danger-summary">
            <strong>{duplicateGroups.length} กลุ่มชื่อซ้ำ</strong>
            <span>{duplicateGroups.reduce((sum, group) => sum + group.length - 1, 0)} รายการที่จะย้ายไปถังขยะ</span>
          </div>
          <div className="settings-duplicate-preview">
            {duplicatePreview.length ? duplicatePreview.map(({ keep, move }) => (
              <div className="settings-duplicate-row" key={keep.id}>
                <strong>{keep.name}</strong>
                <span>เก็บ: {keep.name} · ย้าย: {move.map((product) => product.name).join(', ')}</span>
              </div>
            )) : <p className="muted small">ไม่พบสินค้าชื่อซ้ำในข้อมูลที่โหลดอยู่</p>}
            {duplicateGroups.length > 10 && <p className="muted small">แสดง 10 กลุ่มแรก จากทั้งหมด {duplicateGroups.length} กลุ่ม</p>}
          </div>
          {dangerMessage && <p className="settings-inline-status" role="status">{dangerMessage}</p>}
          <button className="btn btn-danger-soft" type="button" onClick={cleanDuplicates} disabled={!duplicateGroups.length || cleaningDuplicates}>
            {cleaningDuplicates ? 'กำลังดำเนินการ...' : 'ย้ายรายการซ้ำไปถังขยะ'}
          </button>
        </PopupLayer>
      )}

      {activeDialog === 'deleteAll' && isAdmin && (
        <PopupLayer title="ลบสินค้าทั้งหมด" description={`สินค้า ${activeProducts.length} รายการจะถูกย้ายไปถังขยะและกู้คืนได้`} onClose={() => !deletingAll && setActiveDialog('')} className="settings-popup">
          <p className="settings-danger-warning">การดำเนินการนี้จะซ่อนสินค้าทั้งหมดจากหน้ารายการ แต่ยังสามารถกู้คืนได้จากถังขยะ</p>
          <label className="field"><span>พิมพ์ “ลบทั้งหมด” เพื่อยืนยัน</span><input className="search-input" value={deletePhrase} onChange={(event) => setDeletePhrase(event.target.value)} autoComplete="off" data-autofocus /></label>
          {dangerMessage && <p className="settings-inline-status" role="status">{dangerMessage}</p>}
          <button className="btn btn-danger" type="button" onClick={deleteAllProducts} disabled={deletingAll || deletePhrase.trim() !== 'ลบทั้งหมด'}>
            {deletingAll ? 'กำลังย้ายไปถังขยะ...' : `ย้ายสินค้า ${activeProducts.length} รายการไปถังขยะ`}
          </button>
        </PopupLayer>
      )}
    </div>
  )
}
