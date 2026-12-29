# คู่มือดูแลระบบ staging

ผู้ดูแลรันคำสั่งทั้งหมดในเอกสารนี้จากโฟลเดอร์หลักของ repo บนเครื่องของตัวเอง ตัวแปร `HOST` ในตัวอย่างคือชื่อ SSH ของเซิร์ฟเวอร์ staging ซึ่งผู้ดูแลเดิมส่งต่อให้โดยตรง

```bash
HOST=my-staging-host
```

## สิ่งที่เกิดขึ้นทุกครั้งที่ API เริ่มทำงาน

container ของ API จะ build โค้ด รัน migration และรัน seed ก่อนเปิดรับคำขอเสมอ ลำดับนี้มีผลสองเรื่องที่กระทบการดูแลระบบ

เรื่องแรกคือ API ใช้เวลาเริ่มทำงานนาน คำสั่ง `make check` จึงรอ API ตอบได้นานถึง 3 นาที

เรื่องที่สองคือ seed เขียนทับข้อมูลตั้งต้นทุกครั้ง ข้อมูลหน่วยงาน ตำแหน่ง ตราประทับ และลายเซ็นที่มีอยู่ใน `prisma/data/` จะกลับไปเป็นค่าในไฟล์ทุกครั้งที่ API เริ่มใหม่ ถ้าแอดมินแก้ชื่อหน่วยงานหรือเปลี่ยนตราประทับผ่านหน้าเว็บ ค่าที่แก้ไว้กับหน่วยงานในไฟล์จะหายไปหลัง deploy ครั้งถัดไป การทดลองกับฐานข้อมูลชั่วคราวเมื่อวันที่ 29 ธันวาคม 2026 ยืนยันพฤติกรรมนี้ ผู้ดูแลที่ต้องการให้ค่าใหม่อยู่ถาวรจึงต้องแก้ไฟล์ใน `prisma/data/` ด้วย

## การ deploy

ระบบไม่มีการ deploy อัตโนมัติ การ merge เข้า `main` จึงยังไม่เปลี่ยนอะไรบนเซิร์ฟเวอร์ จนกว่าผู้ดูแลจะรันคำสั่ง deploy

ก่อน deploy ผู้ดูแลดูได้ว่าเซิร์ฟเวอร์กำลังรัน commit ใด แล้วเทียบกับ `main`

```bash
ssh "$HOST" 'cat ~/envocc-staging/release.env'
git fetch origin main
git log --oneline COMMIT..origin/main
```

`COMMIT` ในคำสั่งสุดท้ายคือค่าของ `API_TAG` ที่ได้จากคำสั่งแรก รายการที่ได้คือสิ่งที่จะขึ้นเซิร์ฟเวอร์ในรอบนั้น รายการใดที่ [CHANGELOG.md](../../CHANGELOG.md) ระบุว่าเข้ากันกับของเดิมไม่ได้ ต้องขึ้นพร้อมกับ frontend

การเปลี่ยนแปลงที่ต้องประสานกับ frontend มากที่สุดตอนนี้คือหน้าบัตรสาธารณะ หน้าเว็บต้องส่ง `?token=` ไปกับ `GET common/members/:userId` ตาม[หัวข้อ 11 ของ docs/api-changes.md](../api-changes.md#11-the-public-card-page-needs-the-qr-token) ถ้า frontend ยังไม่ส่งค่านี้ หน้าบัตรสาธารณะจะได้ 401 ทุกครั้งหลัง deploy `main`

เมื่อ frontend พร้อมแล้ว ผู้ดูแลสำรองข้อมูลตามหัวข้อถัดไป แล้ว deploy ด้วยคำสั่งนี้

```bash
git switch main && git pull --ff-only
make -C deploy/staging deploy HOST="$HOST"
```

คำสั่งนี้ build image จาก commit ล่าสุดของ `main` ในเครื่อง ส่ง image ขึ้น Docker Hub คัดลอกไฟล์ Compose และข้อมูล seed ไปที่เซิร์ฟเวอร์ แล้วตรวจว่า API ตอบได้ ไฟล์ที่ยังไม่ได้ commit จะไม่ขึ้นไปด้วย

## การสำรองข้อมูล

repo นี้ยังไม่มีระบบสำรองข้อมูลอัตโนมัติ ข้อมูลที่ต้องสำรองมีสองส่วน คือฐานข้อมูลและไฟล์ใน `assets/` ทั้งสองส่วนต้องสำรองในเวลาใกล้กัน เพราะฐานข้อมูลเก็บเพียงที่อยู่ของไฟล์

```bash
ssh "$HOST" "docker exec database-docker sh -c 'pg_dump -U \"\$POSTGRES_USER\" -Fc \"\$POSTGRES_DB\"'" > envocc-db.dump
ssh "$HOST" 'docker run --rm -v ~/envocc-staging:/w:ro postgres:17-alpine tar -C /w -czf - assets' > envocc-assets.tgz
```

คำสั่งที่สองรัน `tar` ใน container เพราะไฟล์ใน `assets/` เป็นของ root ซึ่ง API สร้างไว้

ไฟล์สำรองมีข้อมูลส่วนบุคคลของผู้ใช้ รวมถึงเลขบัตรประชาชนและสำเนาบัตร ผู้ดูแลจึงต้องเก็บไฟล์ไว้ในที่ที่จำกัดสิทธิ์ และเก็บไว้นอก repo

## การกู้คืนข้อมูล

ผู้ดูแลหยุด API ก่อนกู้คืน เพื่อไม่ให้มีคำขอใหม่เขียนข้อมูลระหว่างนั้น คำสั่ง `pg_restore` ด้านล่างจะแทนที่ข้อมูลปัจจุบันทั้งหมดด้วยข้อมูลในไฟล์สำรอง

```bash
make -C deploy/staging dc HOST="$HOST" ARGS="stop api"
ssh "$HOST" "docker exec -i database-docker sh -c 'pg_restore -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" --clean --if-exists --exit-on-error'" < envocc-db.dump
ssh "$HOST" 'docker run --rm -i -v ~/envocc-staging:/w postgres:17-alpine tar -C /w -xzf -' < envocc-assets.tgz
make -C deploy/staging dc HOST="$HOST" ARGS="start api"
make -C deploy/staging check HOST="$HOST"
```

คำสั่งสำรองและกู้คืนผ่านการทดลองกับ PostgreSQL 17 และโฟลเดอร์ชั่วคราวบนเครื่องพัฒนาแล้ว ส่วนขั้นตอนเต็มบนเซิร์ฟเวอร์ staging ยังไม่มีใครเคยลอง

## การย้อนเวอร์ชัน

```bash
make -C deploy/staging rollback HOST="$HOST" TAG=COMMIT
```

คำสั่งนี้รัน image เดิมที่ยังอยู่บน Docker Hub การย้อนเวอร์ชันเปลี่ยนเฉพาะโค้ด ส่วนฐานข้อมูลยังมี migration ใหม่ค้างอยู่ ถ้าโค้ดเก่าทำงานกับโครงสร้างใหม่ไม่ได้ ผู้ดูแลต้องกู้คืนฐานข้อมูลจากไฟล์สำรองด้วย

## การเปลี่ยนค่าใน docker.env

ผู้ดูแลส่งไฟล์ค่าใหม่ขึ้นเซิร์ฟเวอร์ด้วยคำสั่งแรก แล้วเริ่ม service ใหม่ด้วยคำสั่งที่สอง

```bash
make -C deploy/staging env HOST="$HOST" FILE=docker.env FORCE=1
make -C deploy/staging run HOST="$HOST" TAG=COMMIT
```

`TAG` ในคำสั่งที่สองคือ commit ที่เซิร์ฟเวอร์รันอยู่ ถ้าคำสั่งไม่มี `TAG` ระบบจะใช้ commit ล่าสุดของ `main` แทน และเวอร์ชันของ API อาจเปลี่ยนไปด้วย

## คำสั่งที่ลบข้อมูล

คำสั่ง `make -C deploy/staging reset` ลบฐานข้อมูล staging ทั้งหมด คำสั่งนี้จะถามยืนยันก่อนลบ ส่วนคำสั่ง `docker compose down -v` บนเซิร์ฟเวอร์ให้ผลเหมือนกัน แต่จะไม่ถามยืนยัน

## ปัญหาที่พบได้และวิธีตรวจ

ผู้ดูแลดู log ของ API, cloudflared และ pgAdmin ได้ด้วย `make -C deploy/staging logs HOST="$HOST"` ก่อนไล่ตามตารางนี้

| อาการ | สาเหตุที่เป็นไปได้ | วิธีแก้ |
|---|---|---|
| API หยุดทันทีหลังเริ่ม | `docker.env` ขาดตัวแปรที่จำเป็น หรือ migration ทำงานไม่สำเร็จ | ผู้ดูแลอ่าน log ช่วงท้าย แล้วเติมตัวแปรตามตารางใน `README.md` หรือแก้ migration ที่ค้าง |
| API ตอบในเซิร์ฟเวอร์ได้ แต่ภายนอกเข้าไม่ได้ | tunnel ของ Cloudflare หลุด หรือ `TUNNEL_TOKEN` ใช้ไม่ได้แล้ว | ผู้ดูแลอ่าน log ของ `cloudflared` และตรวจสถานะ tunnel ในหน้าจัดการของ Cloudflare |
| ผู้ใช้ไม่ได้รับอีเมลรีเซ็ตรหัสผ่าน | Gmail ไม่ยอมรับ `SMTP_USER` กับ `SMTP_PASS` หรือ `FRONTEND_URL` ตั้งไว้ผิด | ผู้ดูแลหา `Failed to send email` ใน log แล้วแก้ค่า จากนั้นผู้ใช้ต้องขอลิงก์ใหม่ เพราะคิวไม่ส่งซ้ำให้ |
| หน้าบัตรสาธารณะได้ 401 | frontend ไม่ส่ง token หรือ token หมดอายุหลัง 5 นาที | ผู้เปิดบัตรใส่รหัส QR ใหม่ ถ้ายังได้ 401 ทีม frontend ต้องตรวจว่าหน้าเว็บส่ง token แล้ว |
| ชื่อหน่วยงานหรือตราประทับกลับเป็นค่าเดิม | seed เขียนทับข้อมูลตอน API เริ่มใหม่ | ผู้ดูแลแก้ค่าในไฟล์ `prisma/data/` แล้ว deploy อีกครั้ง |
| ผู้ใช้อัปโหลดไฟล์แล้วได้ 413 | ไฟล์มีขนาดเกิน 10 MB | ผู้ใช้ย่อไฟล์แล้วส่งใหม่ |
