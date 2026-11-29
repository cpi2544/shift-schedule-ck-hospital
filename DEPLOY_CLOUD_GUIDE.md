# คู่มือการนำระบบจัดตารางเวรขึ้น Cloud (Vercel + Supabase ฟรี)

ระบบรองรับการทำงานบน Cloud เต็มรูปแบบ พร้อม:
- **หน้าใส่รหัสผ่านก่อนเข้าใช้งาน** (ตรวจรหัสผ่านฝั่งเซิร์ฟเวอร์ใน Supabase ด้วย bcrypt + RLS ปิดการเข้าถึงตารางโดยตรง)
- **ซิงก์ข้อมูลตารางเวรรายเดือนและอัตราค่าเวรข้ามเครื่องอัตโนมัติ** (เปิดจากคอมที่หอผู้ป่วย ที่บ้าน หรือมือถือ เห็นตารางเดียวกัน)
- **ป้องกันการถูกค้นเจอใน Google** (`noindex, nofollow` ใน `vercel.json`)

---

## ขั้นตอนที่ 1: ตั้งค่าฐานข้อมูล Supabase (ฟรี ~3 นาที)

1. เข้า https://supabase.com และกด **Start your project** (ล็อกอินด้วย GitHub ได้เลย)
2. กด **New project**
   - ตั้งชื่อ เช่น `ward-roster`
   - ตั้ง Database Password (จดเก็บไว้)
   - เลือก Region: **Southeast Asia (Singapore)** (ใกล้ไทย โหลดเร็วสุด)
   - กด **Create new project** รอ ~1 นาที
3. ไปที่เมนูซ้าย **SQL Editor** → กด **New query**
4. เปิดไฟล์ `supabase/schema.sql` ในโปรเจกต์นี้ คัดลอกโค้ดทั้งหมดมาวาง
   - *(แนะนำ)* แก้คำว่า `'ck2569'` ในบรรทัด `insert into public.ward_config` เป็นรหัสผ่านหอผู้ป่วยที่ต้องการก่อนกด Run (หรือไปเปลี่ยนทีหลังในหน้าเว็บก็ได้)
5. กดปุ่ม **Run** (ต้องขึ้น `Success. No rows returned`)
6. ไปที่เมนูซ้าย **Project Settings** (รูปฟันเฟือง) → **API** (หรือ **Data API**) แล้วคัดลอก 2 ค่านี้เก็บไว้:
   - **Project URL** (เช่น `https://xxxxxx.supabase.co`)
   - **anon public** key (หรือ **Publishable key**)

---

## ขั้นตอนที่ 2: Deploy ขึ้น Vercel (ฟรี ~2 นาที)

1. เข้า https://vercel.com แล้วกด **Continue with GitHub** (ใช้บัญชี `cpi2544`)
2. กด **Add New...** → **Project**
3. เลือก Repository **`Shift-schedule-CK-hospital`** แล้วกด **Import**
4. เปิดหัวข้อ **Environment Variables** แล้วเพิ่ม 2 ตัวแปรจากขั้นตอนที่ 1:
   - Name: `VITE_SUPABASE_URL` → Value: *(Project URL จาก Supabase)*
   - Name: `VITE_SUPABASE_ANON_KEY` → Value: *(anon public key จาก Supabase)*
5. กด **Deploy** รอ ~30–60 วินาที
6. เสร็จแล้วจะได้ลิงก์เว็บพร้อมใช้ เช่น `https://shift-schedule-ck-hospital.vercel.app`

---

## ขั้นตอนที่ 3: การใช้งานจริง & ความปลอดภัย

- **เข้าสู่ระบบ:** กรอกรหัสผ่านหอผู้ป่วยที่ตั้งไว้ (ค่าเริ่มต้น `ck2569`)
- **ซิงก์ข้อมูลข้ามเครื่อง:**
  - ทุกครั้งที่แก้ตารางเวร ระบบจะบันทึกขึ้น Cloud อัตโนมัติภายใน ~1 วินาที (ดูสถานะปุ่ม **Cloud ✓** มุมขวาบน)
  - หากมีคนแก้จากเครื่องอื่น กดปุ่ม **Cloud ✓ → ดึงข้อมูลล่าสุดจาก Cloud** หรือรีเฟรชหน้าเว็บได้ทันที
- **เปลี่ยนรหัสผ่าน:** กดปุ่ม **Cloud ✓ → เปลี่ยนรหัสผ่านหอผู้ป่วย** ในหน้าเว็บได้เลย
- **ล็อกหน้าจอเมื่อเลิกใช้ (เครื่องส่วนกลาง):** กดปุ่ม **Cloud ✓ → ล็อกหน้าจอ / ออกจากระบบ** และ **ไม่ควรติ๊ก** "จำการเข้าสู่ระบบบนเครื่องนี้" บนคอมที่ใช้ร่วมกัน
- **แนะนำตั้ง GitHub Repo เป็น Private:** ไปที่ GitHub → `Shift-schedule-CK-hospital` → **Settings** → ล่างสุด **Change repository visibility → Private** (Vercel ยัง Deploy จาก Private Repo ได้ฟรีตามปกติ)
