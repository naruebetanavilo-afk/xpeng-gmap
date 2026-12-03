# xpeng-gmap

เว็บแอป Google Maps สำหรับเปิดใน browser บนจอรถ Xpeng (เป้าหมาย: G6 2024, XOS 5.9.12) พร้อมค้นหาสถานีชาร์จ EV และนำทางด้วยเสียงภาษาไทย

โปรเจกต์นี้เป็นโอเพนซอร์ส (MIT) **ไม่มีเซิร์ฟเวอร์กลางและไม่มี API key แจก** แต่ละคน deploy ของตัวเองและใช้ Google Maps API key ของตัวเอง

> โปรเจกต์นี้ไม่เกี่ยวข้องกับ XPENG หรือ Google

## สถานะ

- [x] หน้า `/check` ตรวจว่า browser บนรถรองรับอะไรบ้าง
- [x] แผนที่ + ตำแหน่งรถ + ค้นหาสถานที่
- [x] สถานีชาร์จใกล้ฉัน (กรองเฉพาะ DC)
- [x] เส้นทาง + เสียงนำทางภาษาไทย (ยังไม่ได้ทดสอบขับจริงบนรถ)
- [ ] ข้อมูลรถผ่าน OBD-II Bluetooth (เฟสถัดไป)

รายละเอียดการออกแบบอยู่ที่ [`docs/design.md`](docs/design.md)

## ติดตั้งใช้เอง

1. Fork repo นี้
2. สร้างโปรเจกต์ใน [Google Cloud Console](https://console.cloud.google.com/) เปิด billing แล้วเปิดใช้ **Maps JavaScript API**, **Places API (New)** และ **Routes API**
3. สร้าง API key สองตัว
   - key สำหรับ browser: จำกัดเป็น Maps JavaScript API และจำกัด HTTP referrer เป็นโดเมนของคุณ
   - key สำหรับเซิร์ฟเวอร์: จำกัดเป็น Places API (New) และ Routes API
4. Import repo เข้า [Vercel](https://vercel.com/new) แล้วตั้ง Environment Variables ตาม [`.env.example`](.env.example)
5. เปิด `https://<โดเมนของคุณ>/check` บนจอรถเพื่อตรวจสอบก่อน

แนะนำให้ตั้ง quota รายวันและ budget alert ใน Google Cloud เพื่อกันค่าใช้จ่ายเกิน

## พัฒนาในเครื่อง

```bash
cp .env.example .env.local
npm install
npm run dev
npm test
```

## ข้อควรระวัง

- **ความปลอดภัย:** อย่าใช้งานหน้าจอขณะขับรถ ตั้งปลายทางตอนจอดเท่านั้น ผู้พัฒนาไม่รับผิดชอบความเสียหายจากการใช้งาน
- **เงื่อนไข Google:** ข้อตกลงของ Google Maps Platform จำกัดการนำ API มาตรฐานไปทำระบบนำทางแบบเรียลไทม์ ผู้ที่ deploy ต้องอ่านและรับผิดชอบการใช้ key ของตัวเอง
- **ห้าม commit API key** ลง repo ใช้ environment variables เท่านั้น
