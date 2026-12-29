# งานที่ค้างอยู่

สถานะในเอกสารนี้มาจาก GitHub เมื่อวันที่ 29 ธันวาคม 2026 [หน้า Issues](https://github.com/rawinan-soma/envocc-card/issues) แสดงสถานะล่าสุดเสมอ

## งาน telemetry

งานที่เปิดอยู่ทั้งหมดเป็นงานชุดเดียวกัน คือการเก็บ metrics, traces และ logs ของ API ไว้ในระบบที่ทีมดูแลเอง ข้อกำหนดทั้งหมดอยู่ใน [#20](https://github.com/rawinan-soma/envocc-card/issues/20)

### โค้ดที่ทำเสร็จแล้วอยู่ที่ไหน

ทีมทำส่วนแรกเสร็จและ merge แล้ว คือชุดเครื่องมือเก็บข้อมูลจาก [#23](https://github.com/rawinan-soma/envocc-card/issues/23) และ trace ของ HTTP จาก [#24](https://github.com/rawinan-soma/envocc-card/issues/24) ต่อมา commit `38474cb` ถอดโค้ดทั้งสองส่วนออกจาก `main` ชั่วคราว เพราะระบบยังไม่พร้อม deploy

ข้อความใน commit นั้นและใน `project.md` บอกว่างานอยู่ใน branch `telemetry` แต่ GitHub ไม่มี branch นี้ในวันที่เขียนเอกสาร โค้ดที่ถูกถอดยังอยู่ในประวัติของ `main` ผู้รับช่วงนำกลับมาได้ด้วยคำสั่งนี้

```bash
git switch -c telemetry origin/main
git revert 38474cb
```

การทดลองที่ commit `c985f5e` พบ conflict เพียงไฟล์เดียว คือ `test/support/card-request-world.ts` คำสั่งนี้คืน ADR 0002 กลับมาด้วย ซึ่งเป็นเอกสารที่กำหนดว่า telemetry เก็บข้อมูลอะไรได้บ้าง ถ้า branch `telemetry` ในเครื่องของผู้ดูแลเดิมมีงานที่ใหม่กว่านี้ ผู้ดูแลเดิมต้อง push ขึ้นมาก่อนส่งมอบ

### ลำดับของงาน

งานทุกข้อต้องรอให้โค้ดข้างต้นกลับมาก่อน หลังจากนั้นลำดับเป็นไปตามตารางนี้

| Issue | สิ่งที่งานนี้ทำ | เงื่อนไขก่อนเริ่ม |
|---|---|---|
| [#25](https://github.com/rawinan-soma/envocc-card/issues/25) | งานนี้เปลี่ยน log เป็น JSON ที่มี trace id | งานนี้เริ่มได้ทันที |
| [#27](https://github.com/rawinan-soma/envocc-card/issues/27) | งานนี้เพิ่ม trace ของฐานข้อมูลและคิว | งานนี้เริ่มได้ทันที |
| [#28](https://github.com/rawinan-soma/envocc-card/issues/28) | งานนี้เพิ่ม metrics และ dashboard ชุดแรก | งานนี้เริ่มได้ทันที |
| [#29](https://github.com/rawinan-soma/envocc-card/issues/29) | งานนี้นับการเปลี่ยนสถานะของคำขอ | งานนี้เริ่มได้ทันที |
| [#26](https://github.com/rawinan-soma/envocc-card/issues/26) | งานนี้กันข้อมูลส่วนบุคคลออกจาก log และ trace | งานนี้รอ #25 |
| [#30](https://github.com/rawinan-soma/envocc-card/issues/30) | งานนี้นับการ Revert | งานนี้รอ #29 |
| [#31](https://github.com/rawinan-soma/envocc-card/issues/31) | งานนี้ติดตั้งทุกอย่างบนเซิร์ฟเวอร์ | งานนี้รอ #25 และต้องใช้คนที่มีสิทธิ์ SSH กับ tailnet |

#26 ต้องเสร็จก่อนที่ #31 จะเปิดใช้งานจริง เพราะ ADR 0002 ห้าม telemetry เก็บข้อมูลส่วนบุคคล GitHub ยังไม่ได้ผูกสอง issue นี้ไว้ด้วยกัน

### PR 32

[PR 32](https://github.com/rawinan-soma/envocc-card/pull/32) เป็นโค้ดทดลองที่ใช้พิสูจน์ว่า OpenTelemetry ทำงานบน Bun ได้ ทีมตกลงไว้ว่าจะไม่ merge PR นี้ ผลการทดลองอยู่ใน[ความเห็นของ #21](https://github.com/rawinan-soma/envocc-card/issues/21#issuecomment-6282861410) ผู้รับช่วงปิด PR ได้เมื่อ #27 นำผลไปใช้แล้ว

## ความเสี่ยงที่ยังไม่มี issue

- ระบบยังไม่มีการสำรองข้อมูลอัตโนมัติ ถ้าดิสก์ของเซิร์ฟเวอร์เสีย ทีมจะเสียทั้งฐานข้อมูลและเอกสารของผู้ใช้ [operations.md](operations.md#การสำรองข้อมูล) มีคำสั่งสำรองด้วยมือ
- seed เขียนทับข้อมูลหน่วยงาน ตราประทับ และลายเซ็นทุกครั้งที่ API เริ่มใหม่ การแก้ที่ต้นเหตุคือการให้ seed สร้างเฉพาะแถวที่ยังไม่มี แต่ทีมต้องตกลงกันก่อนว่าไฟล์หรือฐานข้อมูลเป็นค่าหลัก
- repo ยังไม่มี CI โค้ดที่เทสต์ไม่ผ่านจึงเข้า `main` ได้ถ้าผู้เขียนลืมรันเทสต์
- เทสต์ e2e สร้างฐานข้อมูลจาก `schema.prisma` โดยไม่ผ่านไฟล์ migration ปัญหาใน migration จึงอาจผ่านเทสต์ไปได้ สคริปต์ใน `.claude/skills/verify` รัน migration จริงและช่วยตรวจจุดนี้ได้

ข้อจำกัดอื่นที่ทีมรู้อยู่แล้วอยู่ในหัวข้อ 9 ของ [project.md](../../project.md)
