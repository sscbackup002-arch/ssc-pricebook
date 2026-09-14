const functions = require('firebase-functions')
const admin = require('firebase-admin')

admin.initializeApp()
const db = admin.firestore()

const ROLES = ['admin', 'editor', 'guest']
const PIN_RE = /^\d{4,6}$/

/**
 * เข้าสู่ระบบด้วย PIN
 * - ไม่มีการเปิดเผยรายชื่อ PIN ให้ client เห็น (ค้นหา/เทียบฝั่งเซิร์ฟเวอร์เท่านั้น)
 * - ถ้าพบ PIN ที่ตรงกันและยัง active อยู่ จะสร้าง/อัปเดตผู้ใช้ Firebase Auth ที่ผูกกับพนักงานคนนั้น
 *   พร้อมฝัง custom claims { role, staffId } แล้วคืน custom token ให้ client เอาไป signIn ต่อ
 */
exports.loginWithPin = functions.https.onCall(async (data) => {
  const pin = String(data?.pin || '').trim()
  if (!PIN_RE.test(pin)) {
    throw new functions.https.HttpsError('invalid-argument', 'รูปแบบ PIN ไม่ถูกต้อง (ต้องเป็นตัวเลข 4-6 หลัก)')
  }

  const snap = await db
    .collection('staff')
    .where('pin', '==', pin)
    .where('active', '==', true)
    .limit(1)
    .get()

  if (snap.empty) {
    throw new functions.https.HttpsError('not-found', 'PIN ไม่ถูกต้อง หรือถูกปิดใช้งาน')
  }

  const staffDoc = snap.docs[0]
  const staff = staffDoc.data()
  const uid = `staff_${staffDoc.id}`
  const claims = { role: staff.role, staffId: staffDoc.id }

  try {
    await admin.auth().getUser(uid)
    await admin.auth().updateUser(uid, { displayName: staff.name || 'พนักงาน' })
  } catch (e) {
    await admin.auth().createUser({ uid, displayName: staff.name || 'พนักงาน' })
  }

  await admin.auth().setCustomUserClaims(uid, claims)
  const token = await admin.auth().createCustomToken(uid, claims)

  return { token, name: staff.name || '', role: staff.role }
})

/**
 * จัดการรายชื่อพนักงาน (เฉพาะแอดมินเท่านั้น — ตรวจจาก custom claim ใน ID token ของผู้เรียก)
 * action: 'list' | 'create' | 'update' | 'delete'
 */
exports.manageStaff = functions.https.onCall(async (data, context) => {
  if (!context.auth || context.auth.token.role !== 'admin') {
    throw new functions.https.HttpsError('permission-denied', 'ต้องเป็นแอดมินเท่านั้นถึงจะจัดการพนักงานได้')
  }

  const action = data?.action

  if (action === 'list') {
    const snap = await db.collection('staff').orderBy('createdAt', 'desc').get()
    return {
      staff: snap.docs.map((d) => ({
        id: d.id,
        name: d.data().name || '',
        role: d.data().role,
        active: d.data().active !== false,
        pin: d.data().pin
      }))
    }
  }

  if (action === 'create') {
    const { pin, name, role } = data
    if (!PIN_RE.test(String(pin || ''))) {
      throw new functions.https.HttpsError('invalid-argument', 'PIN ต้องเป็นตัวเลข 4-6 หลัก')
    }
    if (!ROLES.includes(role) || role === 'admin') {
      throw new functions.https.HttpsError(
        'invalid-argument',
        'เพิ่มได้เฉพาะสิทธิ์ "คนปรับราคา" หรือ "ดูอย่างเดียว" เท่านั้น สิทธิ์แอดมินต้องตั้งค่าที่ Firebase Console'
      )
    }
    const dup = await db.collection('staff').where('pin', '==', pin).where('active', '==', true).limit(1).get()
    if (!dup.empty) {
      throw new functions.https.HttpsError('already-exists', 'PIN นี้ถูกใช้งานอยู่แล้ว กรุณาใช้ PIN อื่น')
    }
    const ref = await db.collection('staff').add({
      pin,
      name: name || '',
      role,
      active: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    })
    return { id: ref.id }
  }

  if (action === 'update') {
    const { staffId, pin, name, role, active } = data
    if (!staffId) throw new functions.https.HttpsError('invalid-argument', 'ไม่พบ staffId')

    const patch = { updatedAt: admin.firestore.FieldValue.serverTimestamp() }

    if (pin !== undefined) {
      if (!PIN_RE.test(String(pin))) {
        throw new functions.https.HttpsError('invalid-argument', 'PIN ต้องเป็นตัวเลข 4-6 หลัก')
      }
      patch.pin = pin
    }
    if (name !== undefined) patch.name = name
    if (role !== undefined) {
      if (!ROLES.includes(role) || role === 'admin') {
        throw new functions.https.HttpsError('invalid-argument', 'สิทธิ์ไม่ถูกต้อง')
      }
      patch.role = role
    }
    if (active !== undefined) patch.active = !!active

    await db.collection('staff').doc(staffId).update(patch)

    const uid = `staff_${staffId}`
    if (name !== undefined) {
      await admin.auth().updateUser(uid, { displayName: name || 'พนักงาน' }).catch(() => {})
    }
    if (active === false) {
      // เพิกถอน session ที่ล็อกอินค้างอยู่ทันทีเมื่อปิดใช้งานพนักงานคนนี้
      await admin.auth().revokeRefreshTokens(uid).catch(() => {})
    }

    return { ok: true }
  }

  if (action === 'delete') {
    const { staffId } = data
    if (!staffId) throw new functions.https.HttpsError('invalid-argument', 'ไม่พบ staffId')
    await db.collection('staff').doc(staffId).delete()
    await admin.auth().deleteUser(`staff_${staffId}`).catch(() => {})
    return { ok: true }
  }

  throw new functions.https.HttpsError('invalid-argument', 'action ไม่ถูกต้อง')
})
