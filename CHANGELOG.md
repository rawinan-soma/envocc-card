# Changelog

การเปลี่ยนแปลงของ EnvOcc Card API เรียงจากใหม่ไปเก่า

Changes to the EnvOcc Card API, newest first.

## Unreleased

### 2026-12-28 · [#79](https://github.com/rawinan-soma/envocc-card/pull/79)

ปิด #77

**ภาษาไทย**

เปลี่ยน

- หน้าบัตรสาธารณะ (`GET common/members/:userId`) ต้องส่ง `token` ที่ได้จาก `POST common/qrcode/validate` หลังใส่รหัส QR ถูก ถ้าไม่มี token หรือใช้ไม่ได้ ระบบตอบ 401 ต้อง deploy พร้อม frontend **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**
- token ของ QR เป็นข้อความที่ยาวขึ้น ไม่ใช่ตัวเลข 8 หลัก และหมดอายุใน 5 นาที **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**
- ไม่มี response ใดส่ง field ที่ระบบใช้ภายในอีก รายการอยู่ใน `docs/api-changes.md` **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**
- ข้อมูลแอดมินมี field ชุดเดียวกันทุกวิธีค้น

**English**

Changed

- The public card page (`GET common/members/:userId`) needs the `token` that `POST common/qrcode/validate` answers after the correct QR password. Without a valid token it answers 401. Deploy it together with the frontend. **(Breaking)**
- The QR token is a longer string, not 8 digits, and expires after 5 minutes. **(Breaking)**
- No response has fields for the API's own use. `docs/api-changes.md` lists them. **(Breaking)**
- An admin record has the same fields however it is looked up.

### 2026-12-28 · [#78](https://github.com/rawinan-soma/envocc-card/pull/78)

ปิด #76

**ภาษาไทย**

แก้

- ผู้ใช้ที่อนุมัติแล้วทุกคนเลื่อนคำขอของตัวเองจากสถานะ 12 ไป 13 ด้วย `POST users/me/requests` ได้ ก่อนหน้านี้ผู้ใช้บางคนได้ 400
- ประวัติสถานะของการเลื่อนนี้ไม่มีผู้อนุมัติ เพราะผู้ใช้เป็นคนเลื่อนเอง

เปลี่ยน

- `POST users/me/requests` รับเฉพาะ 12 → 13 ของคำขอของผู้ใช้เอง กรณีอื่นระบบตอบ 400 หรือ 403 และไม่บันทึกอะไรเลย การเลื่อนสถานะโดยแอดมินทำงานเหมือนเดิม **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**

**English**

Fixed

- Every approved user can move their own request from status 12 to 13 with `POST users/me/requests`. Before, some users got 400.
- The Status History entry for this move has no approver, because the user makes it.

Changed

- `POST users/me/requests` accepts only 12 → 13 on the user's own request. Anything else answers 400 or 403 and saves nothing. The admin status update is unchanged. **(Breaking)**

### 2026-12-24 · [#74](https://github.com/rawinan-soma/envocc-card/pull/74)

**ภาษาไทย**

แก้

- สร้าง Docker image ได้อีกครั้ง โดยเปลี่ยนไปใช้ `oven/bun:1.3.0` เพราะติดตั้งแพ็กเกจบน image เดิม (`oven/bun:1.1.29`) ไม่ได้แล้ว
- image ติดตั้ง dependency ตามเวอร์ชันใน `bun.lock` ก่อนหน้านี้ไม่ได้อ่านไฟล์นี้

**English**

Fixed

- The Docker image builds again. It now uses `oven/bun:1.3.0`, because packages can no longer be installed on the old base image, `oven/bun:1.1.29`.
- The image installs the dependency versions in `bun.lock`. Before, it did not read that file.

### 2026-12-24 · [#73](https://github.com/rawinan-soma/envocc-card/pull/73)

**ภาษาไทย**

แก้

- `POST admins/users/requests/update` และ `POST users/me/requests` ไม่ต้องส่ง `request_type` แล้ว ก่อนหน้านี้ถ้าไม่ส่ง ระบบตอบ 400 ทั้งที่ไม่ได้ใช้ค่านี้ ถ้ายังส่งมา ระบบจะไม่สนใจค่านี้และทำงานเหมือนเดิม

**English**

Fixed

- `POST admins/users/requests/update` and `POST users/me/requests` no longer need `request_type`. Before, they answered 400 without it, although the value was never used. The API ignores it if a client still sends it.

### 2026-12-04 · [#71](https://github.com/rawinan-soma/envocc-card/pull/71)

ปิด #60, #61, #62, #63, #64, #65

**ภาษาไทย**

เพิ่ม

- แอดมินยกเลิกคำขอบัตรใหม่ที่ส่งผิดหน่วยงานได้แล้ว ด้วย `POST admins/users/:userId/requests/reject`
- ใช้ได้กับคำขอประเภท 2–11 ขณะอยู่ที่สถานะ 1, 4 หรือ 6 เท่านั้น
- แอดมินระดับ UNIT, DEPARTMENT หรือ MINISTRY ใช้ได้ กับผู้ใช้ในหน่วยงานของตนหรือหน่วยงานย่อย
- ผู้ใช้กลับไปที่สถานะ 16 แล้วเริ่มคำขอใหม่เองได้
- บัตรทุกใบของผู้ใช้หมดอายุการใช้งานทันที รวมถึงบัตรเดิมที่ยังใช้ได้อยู่
- ผู้ใช้ต้องส่งบัตรข้าราชการและรูปถ่ายใหม่ ระบบไม่คืนไฟล์เดิมให้
- คำขอถัดไปใช้เลขสมาชิกเดิมของบัตรใบล่าสุดที่ออกแล้ว

เปลี่ยน

- ผู้ใช้เลือกหน่วยงานตอนเริ่มคำขอบัตรใหม่ได้ทุกประเภท โดยส่ง `user.orgId` มากับ `POST users/me/card`
- เมื่อเริ่มคำขอบัตรใหม่ (ประเภท 2–11) แล้ว ผู้ใช้เปลี่ยนหน่วยงานด้วย `PATCH users/me` ไม่ได้ ระบบตอบ 403 และไม่บันทึกอะไรเลย ข้อมูลอื่นยังแก้ได้ตามเดิม **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**
- คำขอย้ายหน่วยงาน (ประเภท 11) เริ่มได้ตั้งแต่สถานะ 15 แล้ว หน่วยงานเดิมไม่ต้องยกเลิกบัตรก่อน
- คำขอประเภท 11 ต้องระบุหน่วยงานใหม่ที่ไม่ใช่หน่วยงานปัจจุบัน ถ้าไม่ระบุ ระบบตอบ 400 **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**
- `POST admins/users/requests/update` ย้ายผู้ใช้ไปสถานะ 16 ได้จากสถานะ 15 เท่านั้น จากสถานะอื่นระบบตอบ 400 ให้ใช้การยกเลิกคำขอแทน **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**
- ผู้ใช้ที่ถูกยกเลิกคำขอ ย้อนกลับจาก 16 ไป 15 ด้วย `POST admins/users/:userId/requests/revert` ไม่ได้ ระบบตอบ 400 ส่วนบัตรที่แอดมินยกเลิกจากสถานะ 15 ยังย้อนกลับได้ตามเดิม **(เปลี่ยนแบบไม่เข้ากันกับของเดิม)**

แก้

- หลังคำขอถูกยกเลิก คำขอบัตรหมดอายุ (ประเภท 2) เริ่มได้เฉพาะช่วงใกล้บัตรใบล่าสุดหมดอายุ เหมือนเดิม ก่อนหน้านี้เริ่มได้ทุกเวลา

**English**

Added

- An admin can now end a request for a new card that was sent to the wrong organization, with `POST admins/users/:userId/requests/reject`.
- It works only for request types 2–11 at status 1, 4, or 6.
- UNIT, DEPARTMENT, and MINISTRY admins can use it for users in their organization or one below it.
- The user goes back to status 16 and starts a new request themselves.
- Every card the user holds stops being valid at once, including an old card that was still valid.
- The user sends their government card and photo again. Earlier files are not restored.
- The next request keeps the Member Number of the user's latest issued card.

Changed

- A user picks their organization when they start any request for a new card, by sending `user.orgId` with `POST users/me/card`.
- Once a request for a new card (types 2–11) has started, the user cannot change their organization with `PATCH users/me`. It answers 403 and saves nothing. Other details stay editable. **(Breaking)**
- A change of organization request (type 11) can now start at status 15. The old organization no longer has to cancel the card first.
- A type 11 request must name a new organization other than the current one. Without it, the API answers 400. **(Breaking)**
- `POST admins/users/requests/update` moves a user to status 16 only from 15. From any other status it answers 400 and points to the reject route. **(Breaking)**
- After a rejected request, `POST admins/users/:userId/requests/revert` cannot move the user from 16 back to 15. It answers 400. A card an admin cancelled from 15 can still be reverted. **(Breaking)**

Fixed

- After a rejected request, an expired-card request (type 2) can again start only near the end of the latest card. Before, it could start at any time.
