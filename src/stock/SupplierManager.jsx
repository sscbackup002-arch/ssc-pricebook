import { useEffect, useMemo, useState } from 'react'
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore'
import { db } from '../firebase'

export default function SupplierManager() {
  const [suppliers, setSuppliers] = useState([])
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => onSnapshot(
    query(collection(db, 'suppliers'), orderBy('name')),
    (snapshot) => setSuppliers(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    (error) => setMessage(`โหลดผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
  ), [])

  const filtered = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('th')
    return suppliers.filter((supplier) =>
      !keyword || [supplier.name, supplier.code, supplier.phone].some((value) =>
        String(value || '').toLocaleLowerCase('th').includes(keyword)
      )
    )
  }, [search, suppliers])

  const reset = () => {
    setEditingId(null)
    setName('')
    setCode('')
    setPhone('')
    setNote('')
  }

  const edit = (supplier) => {
    setEditingId(supplier.id)
    setName(supplier.name || '')
    setCode(supplier.code || '')
    setPhone(supplier.phone || '')
    setNote(supplier.note || '')
  }

  const save = async (event) => {
    event.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setMessage('')
    try {
      const payload = {
        name: name.trim(),
        code: code.trim(),
        phone: phone.trim(),
        note: note.trim(),
        active: true,
        updatedAt: serverTimestamp()
      }
      if (editingId) {
        await updateDoc(doc(db, 'suppliers', editingId), payload)
      } else {
        await addDoc(collection(db, 'suppliers'), {
          ...payload,
          createdAt: serverTimestamp()
        })
      }
      reset()
    } catch (error) {
      setMessage(`บันทึกผู้จัดจำหน่ายไม่สำเร็จ: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stock-section">
      <h3>ผู้จัดจำหน่าย</h3>
      <label className="field"><span>ค้นหา</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ชื่อหรือรหัสบริษัท" /></label>
      <form className="stock-operation-form" onSubmit={save}>
        <label className="field"><span>ชื่อบริษัท *</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field"><span>รหัสบริษัท</span><input value={code} onChange={(event) => setCode(event.target.value)} /></label>
        <label className="field"><span>โทรศัพท์</span><input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก...' : editingId ? 'บันทึกการแก้ไข' : 'เพิ่มผู้จัดจำหน่าย'}</button>
      </form>
      <label className="field"><span>หมายเหตุ</span><textarea rows="2" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      {editingId && <button type="button" className="btn btn-ghost" onClick={reset}>ยกเลิกแก้ไข</button>}
      <div className="stock-table-wrap">
        <table className="stock-table">
          <thead><tr><th>ชื่อบริษัท</th><th>รหัส</th><th>โทรศัพท์</th><th>สถานะ</th><th /></tr></thead>
          <tbody>
            {filtered.map((supplier) => (
              <tr key={supplier.id}>
                <td>{supplier.name}</td><td>{supplier.code || '-'}</td><td>{supplier.phone || '-'}</td>
                <td>{supplier.active === false ? 'ปิดใช้งาน' : 'ใช้งาน'}</td>
                <td><button type="button" className="btn btn-secondary" onClick={() => edit(supplier)}>แก้ไข</button></td>
              </tr>
            ))}
            {!filtered.length && <tr><td colSpan="5" className="stock-empty">ไม่พบผู้จัดจำหน่าย</td></tr>}
          </tbody>
        </table>
      </div>
      {message && <p className="error-text">{message}</p>}
    </section>
  )
}
