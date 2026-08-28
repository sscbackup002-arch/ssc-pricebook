# ราคาสินค้า (Price Book)

เว็บแอปสำหรับรวมราคาสินค้าในร้าน พร้อม **หน่วย/บันไดราคาแบบหลาย Step**, **ระบบสิทธิ์ 3 ระดับด้วย PIN**,
**นำเข้า/ส่งออก CSV**, **หมวดหมู่สินค้าที่ตั้งไว้ล่วงหน้า** และ **ประวัติการเปลี่ยนราคา**
ข้อมูลซิงค์เรียลไทม์ผ่าน Firebase และติดตั้งเป็นแอปบนมือถือได้ (PWA)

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

## 2) ตั้งค่า Firebase

1. เข้า [Firebase Console](https://console.firebase.google.com/) → **Add project**
2. เมนูซ้าย **Build → Firestore Database** → **Create database** → เลือก location ที่ใกล้ (เช่น `asia-southeast1`) → โหมด **Production**
3. เมนูซ้าย **Build → Authentication** → **Get started** — ไม่ต้องเปิดวิธีเข้าสู่ระบบใด ๆ เพิ่ม
   (ระบบ PIN ของแอปนี้ใช้ **Custom Token** ที่สร้างจาก Cloud Function ไม่ได้ใช้ Email/Password หรือ Provider สำเร็จรูป)
4. **สำคัญ — อัปเกรดเป็นแผน Blaze**: ไปที่ไอคอนเฟือง → **Usage and billing** → **Modify plan** → เลือก **Blaze (Pay as you go)**
   จำเป็นต้องใช้แผนนี้เพื่อ deploy Cloud Functions (ระบบ PIN login ทำงานผ่าน Cloud Functions)
   แต่ **โควตาฟรีต่อเดือนสูงมาก** (2 ล้านครั้ง/เดือน) ร้านค้าทั่วไปแทบไม่มีทางใช้เกินฟรีจนต้องเสียเงิน
5. กลับไปหน้า **Project settings** → **Your apps** → กด **</>** (Web) → ตั้งชื่อแอป → คัดลอกค่า config
   ไปใส่ในไฟล์ `.env` (ชื่อตัวแปรตรงกับ `.env.example`)

---

## 3) ติดตั้ง Firebase CLI และ deploy Cloud Functions + Firestore Rules

```bash
npm install -g firebase-tools
firebase login
```

แก้ไฟล์ `.firebaserc` ในโปรเจกต์ ใส่ Project ID ของคุณแทน `YOUR_FIREBASE_PROJECT_ID`
(ดู Project ID ได้ที่ Project settings ในหน้า Firebase Console)

ติดตั้ง dependencies ของ Cloud Functions แล้ว deploy:

```bash
cd functions
npm install
cd ..
firebase deploy --only functions,firestore:rules,firestore:indexes
```

ขั้นตอนนี้จะ deploy:
- ฟังก์ชัน `loginWithPin` — ตรวจ PIN และออก token ให้ล็อกอิน
- ฟังก์ชัน `manageStaff` — ให้แอดมินเพิ่ม/แก้ไข/ลบพนักงานจากหน้าแอป
- Firestore Security Rules — ป้องกันไม่ให้ guest แก้ไขข้อมูล และล็อกข้อมูล PIN ไม่ให้ client อ่านตรง ๆ ได้เลย

---

## 4) ตั้งค่าแอดมินคนแรก (ทำที่ Firestore Console)

เนื่องจากสิทธิ์แอดมินต้องมีอย่างน้อย 1 คนก่อนถึงจะเข้าไปเพิ่มพนักงานคนอื่นในแอปได้ ให้สร้างเอกสารแรกด้วยมือ:

1. Firebase Console → **Firestore Database** → **Start collection** → ตั้งชื่อคอลเลกชัน `staff`
2. เพิ่มเอกสาร (Document ID เลือก Auto-ID ได้เลย) ใส่ฟิลด์ดังนี้:

   | ฟิลด์ | ชนิด | ค่า |
   |---|---|---|
   | `pin` | string | PIN 4-6 หลักที่ต้องการ เช่น `123456` |
   | `name` | string | ชื่อแอดมิน เช่น `เจ้าของร้าน` |
   | `role` | string | `admin` |
   | `active` | boolean | `true` |
   | `createdAt` | timestamp | กดปุ่มตั้งเป็นเวลาปัจจุบันได้เลย |

3. เปิดแอป → ใส่ PIN นี้ → เข้าสู่ระบบในสิทธิ์แอดมินได้ทันที
4. จากนั้นไปที่หน้า **"พนักงาน"** ในแอป เพื่อเพิ่ม PIN ให้พนักงานคนอื่น ๆ (เลือกสิทธิ์ได้แค่ "คนปรับราคา" หรือ "ดูอย่างเดียว" —
   สิทธิ์แอดมินเพิ่มคนใหม่ได้จากขั้นตอนนี้ที่ Firestore Console เท่านั้น เพื่อความปลอดภัย)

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
3. **Site settings → Environment variables** → เพิ่มตัวแปรทั้ง 6 ตัวจาก `.env`
4. กด **Deploy site**

หลังจากนี้ **ทุกครั้งที่ `git push`, Netlify จะ build เว็บให้อัตโนมัติ** —
ส่วน Cloud Functions/Firestore Rules ต้อง `firebase deploy` แยกต่างหากทุกครั้งที่แก้โค้ดใน `functions/` หรือ `firestore.rules`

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

---

## โครงสร้างโปรเจกต์

```
firestore.rules            กฎความปลอดภัย — บังคับสิทธิ์ตาม role, ล็อกข้อมูล staff ทั้งหมด
firestore.indexes.json     ดัชนีที่ Cloud Function loginWithPin ต้องใช้
firebase.json / .firebaserc  ค่า config สำหรับ firebase deploy
functions/
  index.js                 loginWithPin (ตรวจ PIN, ออก token), manageStaff (แอดมินจัดการพนักงาน)
src/
  firebase.js               การเชื่อมต่อ Firebase (auth, firestore, functions)
  context/AuthContext.jsx   สถานะการล็อกอินและ role จาก custom claims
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
    StaffManager.jsx          จัดการพนักงาน (เฉพาะแอดมิน)
```

## แก้ปัญหาที่พบบ่อย

- **ใส่ PIN ถูกแล้วเข้าไม่ได้ / ฟังก์ชันไม่ตอบสนอง:** ตรวจว่า deploy Cloud Functions สำเร็จ (`firebase deploy --only functions`)
  และเปิดแผน Blaze แล้ว — ดู log ได้ที่ Firebase Console → Functions
- **หน้าพนักงานบอก "ต้องเป็นแอดมินเท่านั้น" ทั้งที่ล็อกอินด้วย PIN แอดมิน:** ลองออกจากระบบแล้วเข้าใหม่
  (custom claims จะถูกฝังตอนล็อกอินใหม่แต่ละครั้ง)
- **บันทึกสินค้าไม่ได้ (permission denied):** ตรวจว่า deploy `firestore:rules` แล้ว และ role ของ PIN ที่ใช้อยู่ไม่ใช่ guest
- **ขึ้นหน้าเปล่า/error เกี่ยวกับ firebase config:** ตรวจ `.env` (หรือ Environment variables บน Netlify) ให้ครบ 6 ตัว
