import { useRef, useState } from 'react'
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'
import PopupLayer from './PopupLayer'
import Icon from './Icon'

export default function BackupTools({ embedded = false }) {
  const { profile } = useAuth()
  const fileRef = useRef(null)
  const [includeStaff, setIncludeStaff] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [restoreFile, setRestoreFile] = useState(null)

  const downloadBackup = async () => {
    setBusy(true)
    setStatus('กำลังเตรียมไฟล์สำรอง...')
    try {
      const [productsSnap, unitsSnap, categoriesSnap] = await Promise.all([
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'units')),
        getDocs(collection(db, 'categories'))
      ])

      const products = []
      for (const d of productsSnap.docs) {
        const product = { id: d.id, ...d.data() }
        const costSnap = await getDoc(doc(db, 'products', d.id, 'private', 'cost'))
        if (costSnap.exists()) product.cost = costSnap.data().cost
        products.push(product)
      }

      const backup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        products,
        units: unitsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        categories: categoriesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      }

      if (includeStaff) {
        const staffSnap = await getDocs(collection(db, 'staff'))
        backup.staff = staffSnap.docs.map((d) => ({ pin: d.id, ...d.data() }))
      }

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `pricebook-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      setStatus(`สำรองข้อมูลสำเร็จ (สินค้า ${products.length} รายการ)`)
    } catch (e) {
      setStatus('เกิดข้อผิดพลาด: ' + e.message)
    }
    setBusy(false)
  }

  const restoreBackup = (file) => {
    if (!file) return
    setRestoreFile(null)
    setBusy(true)
    setStatus('กำลังกู้คืนข้อมูล...')
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const backup = JSON.parse(reader.result)
        let count = 0

        const batch = writeBatch(db)
        ;(backup.units || []).forEach((u) => {
          const { id, ...rest } = u
          batch.set(doc(db, 'units', id), rest)
          count++
        })
        ;(backup.categories || []).forEach((c) => {
          const { id, ...rest } = c
          batch.set(doc(db, 'categories', id), rest)
          count++
        })
        await batch.commit()

        for (const p of backup.products || []) {
          const { id, cost, ...rest } = p
          await setDoc(doc(db, 'products', id), { ...rest, updatedAt: serverTimestamp() })
          if (cost !== undefined) {
            await setDoc(doc(db, 'products', id, 'private', 'cost'), { cost, updatedAt: serverTimestamp() })
          }
          count++
        }

        if (backup.staff?.length) {
          for (const s of backup.staff) {
            const { pin, ...rest } = s
            await setDoc(doc(db, 'staff', pin), rest)
            count++
          }
        }

        setStatus(`กู้คืนสำเร็จ ${count} รายการ`)
        await logActivity({
          action: 'backup_restore',
          entityType: 'system',
          entityName: `${count} รายการ`,
          profile,
          details: file.name
        })
      } catch (e) {
        setStatus('ไฟล์ไม่ถูกต้อง หรือเกิดข้อผิดพลาด: ' + e.message)
      }
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
    reader.onerror = () => {
      setStatus(`อ่านไฟล์สำรองไม่สำเร็จ: ${reader.error?.message || 'ไม่สามารถอ่านไฟล์ได้'}`)
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
    reader.readAsText(file)
  }

  const content = (
    <div className="stack">
      <p className="muted small">ไฟล์ JSON มีข้อมูลสินค้า ราคา หน่วยนับ หมวดหมู่ และต้นทุน สำหรับดาวน์โหลดเก็บหรือใช้กู้คืนภายหลัง</p>
      <label className="settings-check-row">
        <input type="checkbox" checked={includeStaff} onChange={(e) => setIncludeStaff(e.target.checked)} />
        <span>รวมข้อมูลพนักงาน (มี PIN)</span>
      </label>
      {includeStaff && <p className="settings-security-warning">ไฟล์สำรองจะมี PIN พนักงาน โปรดเก็บรักษาไฟล์อย่างปลอดภัยและอย่าแชร์ต่อ</p>}
      <div className="settings-dialog-actions">
        <button type="button" className="btn btn-primary" onClick={downloadBackup} disabled={busy}>
          <Icon name="backup" />{busy ? 'กำลังเตรียมไฟล์...' : 'ดาวน์โหลดข้อมูลสำรอง'}
        </button>
        <label className={`btn btn-secondary ${busy ? 'is-disabled' : ''}`}>
          <Icon name="sheet" />เลือกไฟล์เพื่อกู้คืน
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={(event) => setRestoreFile(event.target.files?.[0] || null)} disabled={busy} />
        </label>
      </div>
      {status && <p className="muted small">{status}</p>}
    </div>
  )

  return (
    <>
      {embedded ? content : <PopupLayer title="สำรอง/กู้คืนข้อมูล" description="สำรองข้อมูลระบบหรือกู้คืนจากไฟล์ JSON" onClose={() => {}}>{content}</PopupLayer>}
      {restoreFile && (
        <PopupLayer
          title="ยืนยันกู้คืนข้อมูล"
          description="ข้อมูลที่มีรหัสตรงกันจะถูกเขียนทับ ข้อมูลอื่นที่ไม่ตรงกันจะไม่ถูกลบ"
          onClose={() => { setRestoreFile(null); if (fileRef.current) fileRef.current.value = '' }}
          className="settings-popup"
          footer={<><button type="button" className="btn btn-secondary" onClick={() => { setRestoreFile(null); if (fileRef.current) fileRef.current.value = '' }}>ยกเลิก</button><button type="button" className="btn btn-danger" onClick={() => restoreBackup(restoreFile)} disabled={busy}>กู้คืนข้อมูล</button></>}
        >
          <p>เลือกไฟล์: <strong>{restoreFile.name}</strong></p>
          <p className="settings-danger-warning">การกู้คืนจะเขียนทับข้อมูลที่มี ID ตรงกันเท่านั้น</p>
        </PopupLayer>
      )}
    </>
  )
}
