import { useRef, useState } from 'react'
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext'
import { logActivity } from '../utils/activityLog'

export default function BackupTools() {
  const { profile } = useAuth()
  const fileRef = useRef(null)
  const [includeStaff, setIncludeStaff] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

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

  const restoreBackup = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!confirm('การกู้คืนจะเขียนทับข้อมูลที่มี id ตรงกัน (ไม่ลบของเดิมที่ไม่ตรงกัน) ยืนยันหรือไม่?')) {
      if (fileRef.current) fileRef.current.value = ''
      return
    }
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
    reader.readAsText(file)
  }

  return (
    <div className="stack">
      <p className="muted small">สำรองข้อมูลทั้งหมดเป็นไฟล์ JSON ไฟล์เดียว และกู้คืนได้เมื่อจำเป็น</p>

      <label className="checkbox-field">
        <input type="checkbox" checked={includeStaff} onChange={(e) => setIncludeStaff(e.target.checked)} />
        <span>รวมข้อมูลพนักงาน (มี PIN) ด้วย — ไฟล์นี้จะมีข้อมูลลับ เก็บให้ปลอดภัย</span>
      </label>

      <div className="form-actions csv-actions">
        <button type="button" className="btn btn-ghost" onClick={downloadBackup} disabled={busy}>
          ⬇ ดาวน์โหลดข้อมูลสำรอง
        </button>
        <label className="btn btn-ghost csv-upload-label">
          ⬆ กู้คืนจากไฟล์
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            onChange={restoreBackup}
            style={{ display: 'none' }}
            disabled={busy}
          />
        </label>
      </div>
      {status && <p className="muted small">{status}</p>}
    </div>
  )
}
