# ราคาสินค้า (Price Book)

เว็บแอปสำหรับรวมราคาสินค้าในร้าน พร้อม **หน่วย/บันไดราคาแบบหลาย Step**, **ระบบสิทธิ์ 3 ระดับด้วย PIN**,
**นำเข้า/ส่งออก CSV**, **หมวดหมู่สินค้าที่ตั้งไว้ล่วงหน้า** และ **ประวัติการเปลี่ยนราคา**
ข้อมูลซิงค์เรียลไทม์ผ่าน Firebase และติดตั้งเป็นแอปบนมือถือได้ (PWA)

**ใช้ได้ฟรีทั้งหมดบนแผน Spark (ฟรี) ของ Firebase — ไม่ต้องอัปเกรดเป็น Blaze/ผูกบัตรเครดิตแต่อย่างใด**
ระบบ PIN/สิทธิ์ทำงานผ่าน Firestore Security Rules ล้วน ๆ ไม่ได้ใช้ Cloud Functions

---

## ฟีเจอร์หลัก

- **หน่วย + บันไดราคา**: 1 แพ็ค = 10 แถว, 1 แถว = 5 ม้วน ฯลฯ พร้อมราคาต่างกันในแต่ละ Step
- **หน่วย/หมวดหมู่ที่ตั้งไว้ล่วงหน้า**: เลือกใช้ซ้ำได้เร็วตอนเพิ่มสินค้า จัดการได้ในหน้า "ตั้งค่า"
- **นำเข้า/ส่งออก CSV**: เพิ่มสินค้าทีละเยอะจากไฟล์ Excel/Sheets หรือสำรองข้อมูลออกมาดู
- **ประวัติการเปลี่ยนราคา**: ทุกครั้งที่แก้ราคา ระบบจะเก็บราคาเดิมไว้ให้ย้อนดูได้ในแต่ละสินค้า
- **ระบบสิทธิ์ 3 ระดับ ด้วย PIN 4-6 หลัก** (ไม่ต้องใช้อีเมล/รหัสผ่าน):
  - **แอดมิน** — ทำได้ทุกอย่าง รวมถึงจัดการพนักงาน
  - **คนปรับราคา (Editor)** — เพิ่ม/แก้ไข/ลบสินค้า, หน่วย, หมวดหมู่, นำเข้า-ส่งออก CSV ได้ แต่จัดการพนักงานไม่ได้
  - **ดูอย่างเดียว (Guest)** — ดูราคาได้อย่างเดียว แก้ไขอะไรไม่ได้เลย
- **PWA** ติดตั้งเป็นแอปบนมือถือได้ทุกเครื่อง

---

## 1) ติดตั้งและรันบนเครื่องตัวเอง

ต้องมี [Node.js](https://nodejs.org/) เวอร์ชัน 18 ขึ้นไป

```bash
npm install
cp .env.example .env   # แล้วนำค่าจาก Firebase มาใส่ (ดูขั้นตอนข้อ 2)
npm run dev
```

---

## 2) ตั้งค่า Firebase (แผนฟรี Spark — ไม่ต้องผูกบัตร)

1. เข้า [Firebase Console](https://console.firebase.google.com/) → **Add project**
2. เมนูซ้าย **Build → Firestore Database** → **Create database** → เลือก location ที่ใกล้ (เช่น `asia-southeast1`) → โหมด **Production**
3. เมนูซ้าย **Build → Authentication** → **Get started** → แท็บ **Sign-in method** →
   เปิดใช้งานผู้ให้บริการ **Anonymous** (ไม่ใช่ Email/Password) — ใช้แค่เพื่อให้แอปมีตัวตนสำหรับ Firestore Rules
   ตรวจสิทธิ์เท่านั้น ผู้ใช้จะไม่เห็นหรือรับรู้ขั้นตอนนี้เลย เพราะแอปล็อกอินแบบไม่ระบุตัวตนให้อัตโนมัติ
4. กลับไปหน้า **Project settings** → **Your apps** → กด **</>** (Web) → ตั้งชื่อแอป → คัดลอกค่า config
   ไปใส่ในไฟล์ `.env` (ชื่อตัวแปรตรงกับ `.env.example`)

---

## 3) Deploy Firestore Security Rules

```bash
npm install -g firebase-tools
firebase login
```

แก้ไฟล์ `.firebaserc` ใส่ Project ID ของคุณแทน `YOUR_FIREBASE_PROJECT_ID` (ดูได้ที่ Project settings)

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

กฎในไฟล์ `firestore.rules` คือหัวใจของระบบสิทธิ์: มันจะตรวจสด ๆ ทุกครั้งว่าอุปกรณ์ที่กำลังขอข้อมูลมี
"session" ที่ผูกกับ PIN ที่ยัง active อยู่จริงหรือไม่ ถ้าแอดมินปิดใช้งาน/ลบ/เปลี่ยน PIN
คนที่ใช้ PIN นั้นจะถูกตัดสิทธิ์ทันทีในคำขอถัดไป โดยไม่ต้องมีเซิร์ฟเวอร์ฝั่งเราเองเลย

---

## 4) ตั้งค่าแอดมินคนแรก (ทำที่ Firestore Console)

เนื่องจากสิทธิ์แอดมินต้องมีอย่างน้อย 1 คนก่อนถึงจะเข้าไปเพิ่มพนักงานคนอื่นในแอปได้ ให้สร้างเอกสารแรกด้วยมือ:

1. Firebase Console → **Firestore Database** → **Start collection** → ตั้งชื่อคอลเลกชัน `staff`
2. เพิ่มเอกสาร — **สำคัญ: ตั้ง Document ID เป็นเลข PIN ที่ต้องการเอง** (ไม่ใช่ Auto-ID) เช่น `123456`
   แล้วใส่ฟิลด์ดังนี้:

   | ฟิลด์ | ชนิด | ค่า |
   |---|---|---|
   | `name` | string | ชื่อแอดมิน เช่น `เจ้าของร้าน` |
   | `role` | string | `admin` |
   | `active` | boolean | `true` |
   | `createdAt` | timestamp | กดปุ่มตั้งเป็นเวลาปัจจุบันได้เลย |

3. เปิดแอป → ใส่ PIN นี้ → เข้าสู่ระบบในสิทธิ์แอดมินได้ทันที
4. จากนั้นไปที่หน้า **"พนักงาน"** ในแอป เพื่อเพิ่ม PIN ให้พนักงานคนอื่น ๆ ได้เลย (แอดมินเพิ่ม/แก้ไข/ลบพนักงาน
   จากในแอปได้ทั้งหมด ไม่ต้องกลับมาที่ Firestore Console อีก ยกเว้นตอนตั้งแอดมินคนแรกครั้งเดียวนี้)

---

## 5) เชื่อมกับ GitHub

```bash
git init
git add .
git commit -m "Initial commit: price book app"
git remote add origin https://github.com/<username>/<repo-name>.git
git branch -M main
git push -u origin main
```

---

## 6) Deploy เว็บแอปขึ้น Netlify

1. [Netlify](https://app.netlify.com/) → **Add new site → Import an existing project** → เลือก repo
2. Build settings อ่านจาก `netlify.toml` อยู่แล้ว ไม่ต้องแก้
3. **Site settings → Environment variables** → เพิ่มตัวแปรทั้ง 5 ตัวจาก `.env`
4. กด **Deploy site**

หลังจากนี้ **ทุกครั้งที่ `git push`, Netlify จะ build เว็บให้อัตโนมัติ** —
ถ้าแก้ `firestore.rules` ในอนาคต ต้อง `firebase deploy --only firestore:rules` แยกต่างหากอีกครั้ง

---

## 7) ใช้เป็นแอปบนมือถือ

เปิดลิงก์เว็บแอปด้วยเบราว์เซอร์บนมือถือ แล้วใส่ PIN:

- **Android (Chrome):** เมนู ⋮ → "ติดตั้งแอป" / "เพิ่มไปยังหน้าจอหลัก"
- **iPhone (Safari):** ปุ่มแชร์ → "เพิ่มไปยังหน้าจอโฮม"

---

## รูปแบบไฟล์ CSV (นำเข้า/ส่งออก)

คอลัมน์: `ชื่อสินค้า, หมวดหมู่, หมายเหตุ, หน่วย1, ราคา1, จำนวนต่อหน่วยถัดไป1, หน่วย2, ราคา2, ...`
รองรับสูงสุด 4 Step ต่อสินค้า — แนะนำกด **"ส่งออก CSV"** ในหน้าตั้งค่าก่อนหนึ่งครั้ง เพื่อดูตัวอย่างรูปแบบที่ถูกต้อง
ก่อนแก้ไฟล์แล้วนำเข้ากลับ (การนำเข้าจะเพิ่มเป็นสินค้าใหม่เสมอ ไม่ได้อัปเดตสินค้าเดิม)

---

## สิทธิ์การใช้งาน (Roles)

| ทำอะไรได้ | แอดมิน | คนปรับราคา | ดูอย่างเดียว |
|---|:---:|:---:|:---:|
| ดูราคาสินค้า | ✅ | ✅ | ✅ |
| เพิ่ม/แก้ไข/ลบสินค้า | ✅ | ✅ | ❌ |
| จัดการหน่วย/หมวดหมู่ | ✅ | ✅ | ❌ |
| นำเข้า/ส่งออก CSV | ✅ | ✅ | ❌ |
| ดูประวัติราคา | ✅ | ✅ | ✅ |
| จัดการพนักงาน (เพิ่ม/ลบ/เปลี่ยน PIN) | ✅ | ❌ | ❌ |

### หลักการทำงานของระบบสิทธิ์ (ไม่มี Cloud Functions)

- แอปล็อกอินแบบ **Anonymous Auth** ให้อัตโนมัติทุกครั้งที่เปิด (ผู้ใช้ไม่เห็นขั้นตอนนี้)
- ตอนใส่ PIN แอปจะไปอ่านเอกสาร `staff/{PIN}` (PIN คือ document id) ถ้าพบและ `active == true`
  จะสร้างเอกสาร `sessions/{อุปกรณ์นี้}` ผูกไว้
- **Firestore Rules จะตรวจสอบเองทุกครั้ง** ว่าเอกสาร `sessions` นั้นอ้างอิง `staff` ที่มีอยู่จริง, active,
  และ role ตรงกันหรือไม่ — ผู้ใช้ปลอมแปลงค่าจาก browser console ไม่ได้ เพราะเซิร์ฟเวอร์ Firestore เป็นคนตรวจ
  ไม่ใช่โค้ดฝั่ง client

### ข้อจำกัดที่ควรรู้

เนื่องจากไม่มี Cloud Functions มาช่วยจำกัดการเดา PIN (rate limiting) การตรวจ PIN จึงทำผ่าน Firestore
โดยตรง — ถ้ากังวลเรื่องการเดา PIN แนะนำให้ตั้ง **PIN 6 หลัก** แทน 4 หลัก (โอกาสเดาถูกต่ำกว่ามาก)
เหมาะสำหรับร้านค้าที่ให้พนักงานที่ไว้ใจได้ใช้งานภายในทีม ไม่ใช่ระบบความปลอดภัยระดับสูง

---

## โครงสร้างโปรเจกต์

```
firestore.rules            หัวใจของระบบสิทธิ์ — ตรวจ role สดทุกครั้งจาก sessions + staff
firestore.indexes.json     ดัชนี Firestore (ปัจจุบันไม่ต้องมี custom index)
firebase.json / .firebaserc  ค่า config สำหรับ firebase deploy
src/
  firebase.js               การเชื่อมต่อ Firebase (auth, firestore)
  context/AuthContext.jsx   Anonymous sign-in + ตรวจ PIN + ฟัง session แบบเรียลไทม์
  components/
    PinLogin.jsx             หน้าใส่ PIN
    NavBar.jsx                เมนู (ปรับตาม role)
    ProductList.jsx           รายการสินค้า + ค้นหา + บันทึกประวัติราคาตอนแก้ไข
    ProductForm.jsx           ฟอร์มเพิ่ม/แก้ไขสินค้า (มี datalist หมวดหมู่)
    ProductCard.jsx           การ์ดสินค้า + ปุ่มดูประวัติราคา
    PriceHistory.jsx          รายการราคาย้อนหลังของสินค้าหนึ่งชิ้น
    UnitTierEditor.jsx        ตัวสร้าง Step หน่วย/ราคา
    PriceLadder.jsx           ภาพ "บันไดราคา"
    SettingsPage.jsx          รวมหน่วย/หมวดหมู่/CSV
    UnitsManager.jsx / CategoriesManager.jsx  จัดการหน่วย/หมวดหมู่ที่ตั้งไว้ล่วงหน้า
    CsvTools.jsx               นำเข้า/ส่งออก CSV
    StaffManager.jsx          จัดการพนักงาน (เฉพาะแอดมิน) — เขียน Firestore ตรง ๆ
```

## แก้ปัญหาที่พบบ่อย

- **ใส่ PIN ถูกแล้วเข้าไม่ได้:** ตรวจว่าเปิดใช้ **Anonymous** ใน Authentication → Sign-in method แล้ว
  และ deploy `firestore:rules` แล้วจริง
- **หน้าพนักงานว่างเปล่า/โหลดไม่ขึ้น:** ต้องล็อกอินด้วย PIN สิทธิ์แอดมินเท่านั้นถึงจะ list รายชื่อพนักงานได้
  (ตามกฎใน `firestore.rules`)
- **บันทึกสินค้าไม่ได้ (permission denied):** ตรวจว่า deploy `firestore:rules` แล้ว, PIN ที่ใช้ไม่ใช่ guest,
  และ session ยังไม่ถูกปิดใช้งาน (ลองออกจากระบบแล้วใส่ PIN ใหม่)
- **ขึ้นหน้าเปล่า/error เกี่ยวกับ firebase config:** ตรวจ `.env` (หรือ Environment variables บน Netlify)
  ให้ครบ 5 ตัว
