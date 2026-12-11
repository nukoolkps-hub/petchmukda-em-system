# Petchmukda EM System

ห้างเพชรทองมุกดา — ระบบพนักงาน: การลา, เงินเดือน, ค่าคอมกองกลาง (Pool), เบิกเงินล่วงหน้า, LINE Bot

## Tech Stack

- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS 4
- **Backend:** Firebase Cloud Functions (Node.js 22, TypeScript)
- **Database:** Firestore (named database: `petchmukda-bot`)
- **Auth:** Firebase Auth (LINE Login + Dev mode)
- **Storage:** Firebase Storage
- **Linting:** Biome
- **Icons:** `lucide-react` (อันเดียวทั้งระบบ — ไม่ผสมชุดอื่น) · **ห้ามใช้ emoji เป็น icon ใน UI** (label, heading, button, warning ฯลฯ) ทุกที่ต้อง Lucide เท่านั้น · ยกเว้น content/text ที่ความหมายเป็น emoji จริงๆ (เช่น avatar emoji picker, leave-type icons ใน `constants.ts`)
- **Dropdown:** **ห้ามใช้ native `<select>` ใน UI** — popover ใช้ system font + ไม่เข้า theme (เห็นชัดบน mobile) · ใช้ `ThemedSelect` (`src/components/shared/ThemedSelect.tsx`) เสมอ · ตัวเลือกเดือนใช้ `MonthChevronNav`/`ThaiMonthPicker` · ธนาคารใช้ `BankPicker`
- **PDF:** pdfmake 0.3.x — Thai font Sarabun self-host ที่ `public/fonts/`
  - register ผ่าน `pdfMake.addVirtualFileSystem()` + `setFonts()` (ไม่ใช่ `.vfs` แบบ 0.1.x)
- **Routing:** react-router-dom v7 (HashRouter)

## Commands

```bash
npm run dev          # Frontend + Firebase Emulators
npm run build        # Production build (output: dist/) — copy public/fonts ด้วย
npm run typecheck    # TypeScript check
npm run check        # Biome lint + format (--write · แก้ไฟล์ให้เลย)
npm run check:ci     # Biome check แบบไม่เขียนไฟล์ — ตัวเดียวกับที่ CI รัน
npm test             # Vitest — unit tests (รันครั้งเดียว)
npm run test:watch   # Vitest watch mode
npm run test:coverage # Vitest + coverage report (v8 · scope src/utils)
```

Deploy เกิดอัตโนมัติบน push เข้า `main` — ไม่มีการรัน `firebase deploy` ด้วยมือ (ดู Deployment ด้านล่าง)

**Testing:** Vitest (`vitest.config.ts` · node env · test ไฟล์อยู่ข้าง source: `*.test.ts`) ·
โฟกัส pure business logic ใน `src/utils/` (เงินเดือน/กองกลาง/วันลา/หน้าที่/ราคาทอง) ·
`.github/workflows/deploy.yml` มี job `test` (`npm run check:ci` + typecheck + `npm test`)
ที่ทุก deploy job `needs:` — lint/เทสต์ fail = ไม่ deploy · เขียนเทสต์เพิ่มเมื่อแก้ logic ใน `src/utils/` · กลยุทธ์เทสต์ + invariants
(เงินไม่เพี้ยน) + idempotency ของ grace re-settle → `docs/reference/testing.md`

## Architecture

```
main.tsx → AuthProvider → AuthGate → App.tsx (LeaveApp)
                                       ├── /home       → HomeTab (leave quota, team calendar)
                                       ├── /request    → RequestTab (leave form)
                                       ├── /salary     → SalaryView (employee salary view)
                                       ├── /knowledge  → KnowledgeView (ความรู้ต่างๆ — ราคา, สูตร, calc)
                                       └── /admin      → AdminPanel (admin-only)

main.tsx → /exam/:code → GuestExamPage  (**นอก AuthGate** — สแกน QR ทำข้อสอบโดยไม่ต้อง login)
```

### AdminPanel — section components

`AdminPanel.tsx` เป็น **router บางๆ** (~250 บรรทัด) — render section ตาม `section` prop
แต่ละ section แยกเป็น component ของตัวเอง (state เป็น local ของแต่ละตัว):

| section | component | state ภายใน |
|---|---|---|
| summary | `LeaveSummaryPanel` | เดือน/ปีที่เลือก, chip ที่กางอยู่ |
| leaves | `LeaveListPanel` | filter พนักงาน/ประเภท, ยืนยันลบ |
| roles (พนักงาน) | `EmployeeAdminPanel` → `EmployeeEditModal` | draft แก้ไข (`editingRole`), employee ที่เปิด, ยืนยันลบ |
| salary | `SalaryAdminEdit` | draft ค่าคอม |
| advance | `AdminAdvancePanel` | filter เดือน/สถานะ |
| payroll | `PayrollSummaryPanel` | เดือนที่เลือก |
| payroll-matrix (ตารางรวม) | `PayrollMatrixPanel` | โชว์/ซ่อนเลขบัญชี, กำลังสร้าง PDF |
| positions | `RolesAdminPanel` | draft role |
| knowledge-quiz (แบบทดสอบ) | `QuizPanel` → `QuizRunner` / `QuizReview` | โหมด (list/ทำ/ตรวจ), attempt ที่เปิดอยู่ |
| knowledge-quiz-settings (ตั้งค่าข้อสอบ) | `QuizSettingsPanel` | ร่างที่กำลังแก้, ยืนยันลบ |

**กฎ:** component ไม่ควรเกิน ~300-400 บรรทัด — ถ้าโตเกินให้แยก (เช่น `EmployeeEditModal` แยกจาก `EmployeeAdminPanel`)

**แชร์ state ข้าม section — ต้อง "ยก state ขึ้น" (lift state up):**
ตอนนี้แต่ละ section ถือ state ของตัวเอง ถ้าอยากให้ section คุยกัน (เช่น เลือกเดือนใน "สรุปลา" แล้ว "รายการลา" กรองตาม) ทำแบบนี้:
1. ย้าย `useState` ของค่าที่จะแชร์ขึ้นไปไว้ใน `AdminPanel` (parent ร่วม)
2. ส่งลงเป็น props ทั้ง 2 ทาง: `value={x}` + `onChange={setX}` ให้ทุก section ที่ใช้
3. section อ่าน/เขียนผ่าน props แทน local state เดิม
> หลักการ: state ควรอยู่ที่ "บรรพบุรุษร่วมที่ใกล้ที่สุด" ของ component ที่ต้องใช้ร่วมกัน — อย่า duplicate state ไว้หลายที่ (จะ sync ไม่ตรง)

### Knowledge ("ความรู้ต่างๆ") — block-based content

หน้า `/knowledge` (route + admin sidebar item · Icon: `Brain` 🧠) — รวมเนื้อหา reference + เครื่องคิดเลข

**`KnowledgeView`** — render top bar (`GoldPriceHeader` live) + search box (filter section.title) + accordion list (เปิดทีละ section · session-remember)

**Section** = `{ id, title, Icon, blocks[] }` อยู่ใน `src/content/knowledge/index.ts` (hardcode — เปลี่ยนน้อย + commit-driven)

**Block types** (rendered by `KnowledgeBlock` switch):
- **Static:** `h3` · `p` · `list` · `table` (มี `colWidths`/`colAlign`) · `formula` · `example` · `image` · `callout` (รองรับ `\n` multi-line) · `steps`
- **Live (subscribe goldPrice):** `change-price-table` (**ยึดค่าเปลี่ยนจากจอราคาร้าน** ผ่าน `resolveChangePrice` · fallback สูตรในระบบ) · `sell-price-96-table` · `buy-price-96-table` (ใช้ `gold.buyPrice` · fallback pricePerBaht) — ใช้ `CHANGE_PRICE_WEIGHTS` (single source ของน้ำหนัก+ค่าแรง) + `SHORTCUT_MULTIPLIERS` shared sell/buy (เช่น ½ สลึง = ราคาทอง × 0.125)
- **Admin-editable live tables:** `labor-cost-table` · `block-cost-table` · `loyalty-points-redeem-table` — admin กด "แก้ไข" ในตาราง · sync ทุก signed-in ผ่าน `/config/{laborCost,blockCost,loyaltyPoints}`
- **Live with compute fn:** `live-example` (โจทย์+ขั้นตอนคำนวณจากราคาวันนี้ · receives sell/buy/silverBuy/laborBaht/labor/`changePriceOf`) · `calculator` (input form + live output · `goldPriceDefault`/`buyPriceDefault`/`silverSell+BuyPriceDefault`/`disabledWhen`/`hidden`/`readOnly`/`unit`)
- **Other:** `secret` (PIN/รหัส dot mask)

**Calculator UX:**
- input ใช้ `type="text" inputMode="decimal"` · format ด้วย comma (1,234,567) **ทันทีขณะพิมพ์** (live · ไม่รอ blur) · ยังรองรับ "3.79" decimal · คง cursor หลังแทรก comma (ใช้ `formatTypedNumber` + `caretPosFromDigits` จาก `src/utils/format.ts`)
- `rawTexts` state preserve text ขณะพิมพ์ (กัน "3." กลายเป็น "3" ตอน parse)
- default value ใส่เฉพาะ gold/silver price + option dropdowns · field อื่น (labor, grams, etc.) ว่าง · user กรอกเอง
- badge "ราคาวันนี้" แสดงเมื่อ value == live (ทั้งตอนยังไม่แตะ + ตอนแก้กลับมาเท่าราคาวันนี้) · เขียว = sell · แดง = buy

**Typography กฎทอง ของ "ความรู้ต่างๆ":**
- **ตัวอักษร = Prompt font** (default ทั่วระบบ — ห้ามใส่ `font-mono` บน wrapper ของ text)
- **MathText = font-mono** (เฉพาะเครื่องหมายคำนวณ +/−/×/÷/=) · รองรับ `**bold**` markdown → `<strong>` extrabold maroon
- ทุกที่ที่อาจมี operator ใน UI ต้อง wrap `<MathText>` (กระจายในทุก block type) — operator regex ไม่จับ ASCII `-` (เพื่อไม่ชน "MD-XX" / "0.05 ก. - 10 บ.") · ถ้าจำเป็นต้องลบใน formula ให้ใช้ U+2212 "−"

**MathText spec:** wrap +/−/×/÷/= ใน span `font-mono 1.3em font-black text-maroon` · ใช้ใน blocks:
- `formula` (+ `formula.result`)
- `table` cells
- `example.step.calc` / `example.step.meaning` / `example.given`
- `live-example.step.calc` / `live-example.step.meaning` / `live-example.given`
- `callout.text` · `p.text` · `list.items`
- `Calculator`: `field.label` / `out.label` / `out.hint`

### แบบทดสอบความรู้พื้นฐาน (Quiz) — `/admin → ฝึกอบรม → แบบทดสอบ`

ข้อสอบวัดความรู้พนักงาน 30 ข้อหลัก + 6 ข้อความรู้รอบตัว · จับเวลา 100 นาที · **อัตนัยล้วน** ระบบตรวจเองไม่ได้ → ADMIN กดผ่าน/ไม่ผ่านรายข้อ แล้วระบบคิด % ให้

| ชั้น | ไฟล์ | หน้าที่ |
|---|---|---|
| เนื้อหา | `src/content/quiz/basicExam.ts` | ชุดข้อสอบ 2569 — **`question.id` คือ key ของคำตอบใน Firestore** ห้ามเปลี่ยน/สลับลำดับ |
| ทะเบียนชุด | `src/content/quiz/index.ts` | `mergeQuizSets` (Firestore ทับชุดที่ฝังมา) + `resolveQuizSet(quizId)` + `resolveActiveQuiz` |
| แก้ข้อสอบ | `src/components/admin/QuizSettingsPanel.tsx` + `src/firebase/quizSets.ts` + `src/utils/quizSetEdit.ts` | หน้า admin แก้โจทย์/เวลา/เกณฑ์ · `quizSets/{id}` · logic ล้วน (id ถัดไป/ย้ายข้อ/validate/ทำสำเนา/`quizSetDeletion`) |
| ลบชุดเก่า | `functions/src/quiz/deleteQuizSet.ts` | callable (admin) → ลบชุดที่เผยแพร่แล้วได้เฉพาะตอนไม่ใช่ชุดที่ใช้สอบ + ไม่มีใบสอบอ้างถึง |
| รอบสอบ + QR | `src/utils/quizRound.ts` + `src/firebase/quizRound.ts` + `src/components/quiz/QuizRoundCard.tsx` | เปิด/ปิดรอบ · รหัสรอบ · ลิงก์ที่ฝังใน QR (`#/exam/<รหัส>`) |
| ทำข้อสอบผ่าน QR (ไม่ต้อง login) | `functions/src/quiz/guestExam.ts` + `src/firebase/quizGuest.ts` + `src/components/quiz/GuestExamPage.tsx` | callable 3 ตัว (info/join/sync) + หน้าที่อยู่**นอก AuthGate** |
| logic | `src/utils/quizAttempt.ts` | pure — เวลา (`remainingMs`/`isExpired`/`formatCountdown`) + คะแนน (`scoreAttempt`) · ไม่แตะ Firebase/React |
| data | `src/firebase/quizAttempts.ts` | `quizAttempts/{id}` — subscribe/start/save/submit/grade |
| UI | `src/components/quiz/{QuizPanel,QuizRunner,QuizReview}.tsx` | router 3 โหมด · หน้าทำข้อสอบ · หน้าตรวจ |
| AI ช่วยตรวจ | `functions/src/quiz/gradeQuizWithAI.ts` + `src/utils/quizGradingReference.ts` | callable (admin) → Claude อ่านคำตอบเทียบกฎ + ราคาที่ตรึงไว้ แล้วเสนอผ่าน/ไม่ผ่าน |

**สแกน QR ทำข้อสอบจากมือถือตัวเอง — ไม่ต้อง login (`/admin → ฝึกอบรม → แบบทดสอบ` → "เปิดรอบสอบ + สร้าง QR"):**
ADMIN กดเปิดรอบ → ได้ **QR + รหัสรอบ 6 ตัว** · พนักงานสแกนจากมือถือตัวเอง → เห็นกติกา → พิมพ์ชื่อ → เริ่มทำได้เลย · ใบที่ได้โผล่ในหน้าตรวจปนกับใบที่ ADMIN เปิดเครื่องให้ทำ (ตรวจ/ให้ AI ช่วยตรวจ/ลบ เหมือนกันหมด)

- **ทุกการอ่าน/เขียนของผู้สอบวิ่งผ่าน Cloud Function** (`quizGuestInfo`/`quizGuestJoin`/`quizGuestSync` · Admin SDK) — เขาไม่มี auth user เลย · **ตั้งใจไม่เปิด `firestore.rules` ให้คนที่ไม่ได้ login เขียน** เพราะ rules ทั้งไฟล์ตัดสินจาก "signed-in" เป็นหลัก ปลดตรงนี้ทีเดียวจะลากคนนอกเข้าไปอ่านใบลา/พนักงาน/กองกลางด้วย · rules เดิมจึงไม่ต้องแตะเลยสักบรรทัด (เพิ่มแค่ `config/quizRound`)
- **เวลามาจากนาฬิกา server ทั้งหมด** — `startedAt` ตรึงตอน join · หมดเวลาแล้วเขียนคำตอบเพิ่มไม่ได้ ต่อให้แก้เวลาเครื่องตัวเอง · ทุก response คืน `serverNow` ให้ client หักลบเป็น `clockSkewMs` ส่ง `QuizRunner` (มือถือที่ตั้งเวลาเพี้ยนไม่งั้นนับถอยหลังมั่ว)
- **กติกาต้องอ่านก่อนเวลาเริ่มเดิน** → `quizGuestInfo` แยกจาก `quizGuestJoin` และ**ไม่ส่งโจทย์ติดไปด้วย** (ไม่งั้นเปิดดูโจทย์ล่วงหน้าโดยไม่เริ่มจับเวลาได้)
- **`uid: ""` + `guestToken`** — ใบพวกนี้ไม่มีเจ้าของที่เป็น auth uid จึงไม่มี client คนไหนเขียนทับได้ (`request.auth.uid` ไม่มีทางเท่าค่าว่าง) · บัตรผ่าน (`attemptId` + `token`) เก็บใน localStorage ของเครื่องผู้สอบ → รีเฟรช/เน็ตหลุด/ปิดแท็บ กลับมาทำต่อได้ที่เดิม
- **รอบมีอายุ (2/4/8 ชม.) + ปิดเองได้** — รหัสรอบคือสิ่งเดียวที่กั้นคนนอก เปิดค้าง = ใครก็เข้ามาเริ่มจับเวลาเล่นได้ตลอด · ปิดรอบแล้วคนที่เริ่มไปแล้ว**ยังทำต่อจนหมดเวลาของใบตัวเอง** (นาฬิกาอิง `startedAt` ของใบนั้น ไม่ใช่ของรอบ)
- **รอบตรึง `quizId` ไว้ตอนเปิด** — สลับชุดที่ใช้สอบกลางรอบต้องไม่ทำให้คนที่สแกนทีหลังได้คนละชุดกับคนที่สแกนก่อน
- **เปิดรอบได้ต่อเมื่อมีชุดที่เผยแพร่ลง Firestore แล้ว** — ชุดตั้งต้นใน `basicExam.ts` อยู่ฝั่ง frontend, server หยิบโจทย์ส่งให้คนที่สแกนไม่ได้ (การ์ดจะบอกให้ไปทำสำเนา+เผยแพร่ก่อน)
- **`QuizRunner` ตัวเดียวกันทั้ง 2 ทาง** — ต่างแค่ฉีด prop `io` (เขียน Firestore ตรงๆ / ผ่าน callable) · แยกเป็น 2 ไฟล์เมื่อไหร่ อีกทางจะถูกลืมตอนแก้ UI
- หน้า `#/exam/<รหัส>` อยู่**นอก `AuthGate`** (ประกาศใน `main.tsx` เหนือ route `*`) · lazy-load เพื่อไม่ให้เข้า chunk หลัก

**แก้ข้อสอบ — ร่าง → เผยแพร่ → ล็อกถาวร (`/admin → ฝึกอบรม → ตั้งค่าข้อสอบ`):**
ชุดข้อสอบเก็บที่ `quizSets/{id}` · ตัวที่ใช้สอบชี้ด้วย `/config/quizActive` · `basicExam.ts` เหลือหน้าที่เป็น**ชุดตั้งต้น + fallback ถาวร** (Firestore ว่าง/ต่อไม่ได้ → ระบบยังเปิดข้อสอบได้)

| สถานะ | แก้ได้ไหม |
|---|---|
| `draft` | แก้โจทย์ · เพิ่ม/ลบ/สลับข้อ · เวลา · เกณฑ์ · กติกา ได้อิสระ |
| `published` | **แก้เนื้อหาไม่ได้เลย** — `firestore.rules` บล็อก `update` ยกเว้น**เปลี่ยนชื่อ** (`title` อย่างเดียว · `quizTitleOnly()`) · จะแก้โจทย์/เวลา/เกณฑ์ต้อง "ทำสำเนาเป็นชุดใหม่" · **ลบได้เฉพาะชุดที่ยังไม่มีใบสอบอ้างถึง** ผ่าน callable `deleteQuizSet` (ดูด้านล่าง) |

**ลบชุดเก่า (`deleteQuizSet` · `functions/src/quiz/deleteQuizSet.ts`):** ชุดที่เผยแพร่แล้วลบจาก client ไม่ได้เลย — rules ปิดไว้ · ปุ่ม "ลบ" ในหน้าตั้งค่าข้อสอบเรียก callable (admin) ที่เช็คให้ก่อน 2 ข้อ: **(1)** ไม่ใช่ชุดที่ `/config/quizActive` ชี้อยู่ **(2)** ไม่มี `quizAttempts` ใบไหนอ้างถึง (นับด้วย `count()` · รวมใบที่ยกเลิกแล้ว) · rules query ข้าม collection ไม่ได้ เงื่อนไขข้อ 2 จึงต้องอยู่ฝั่ง server · UI เช็คด้วย `quizSetDeletion` อีกชั้นเพื่อบอกเหตุผลก่อนกด (ลิสต์ฝั่ง client ค้างก็ยังลบผิดไม่ได้ เพราะ function นับใหม่เสมอ) · **ยังมีใบสอบอ้างถึง = ลบไม่ได้** ลบแล้วหน้าตรวจของใบนั้นจะอ่านโจทย์/เกณฑ์เดิมไม่ได้ (ตกไปใช้ชุดปัจจุบัน + กล่องแดงจาก `isKnownQuizId`) ซึ่งคือปัญหาเดิมที่ทะเบียนชุดมีไว้แก้

**เปลี่ยนชื่อชุด (ปุ่มดินสอข้างชื่อในการ์ด):** ทำได้ทั้งร่างและ**ชุดที่เผยแพร่แล้ว** — ชื่อเป็นแค่ป้ายเรียก ไม่ใช่สิ่งที่ใช้ตรวจ (โจทย์/จำนวนข้อ/เวลา/เกณฑ์ ยังแช่แข็งครบ ผลสอบเก่าไม่เปลี่ยนตาม) · rules ยอมเฉพาะกรณี `affectedKeys().hasOnly(['title'])` เท่านั้น ไม่ให้แอบแก้ field อื่นติดไปด้วย · `sanitizeQuizTitle` ยุบช่องว่างซ้อน (ชื่อถูกใช้เป็นฐานคิดเลขเวอร์ชันตอนทำสำเนา) · **ถ้ารอบสอบที่เปิดค้างใช้ชุดนี้ ต้องแก้ `config/quizRound.quizTitle` ด้วย** (doc นั้นเก็บชื่อเป็น snapshot ตอนเปิดรอบ) ไม่งั้นการ์ดรอบสอบยังโชว์ชื่อเก่า ดูเหมือนเปลี่ยนไม่ติด

ชื่อสำเนาใช้ `nextQuizTitle` → `ชื่อฐาน v2` / `v3` · **ห้ามต่อท้าย "(สำเนา)"** เพราะทำสำเนาจากสำเนาแล้วชื่อยาวขึ้นทุกครั้ง · นับจากเลขสูงสุดที่เคยใช้กับชื่อฐานเดียวกัน (ลบชุดกลางทิ้งแล้วต้องไม่ชน) · การ์ดโชว์วันที่/จำนวนข้อ/เกณฑ์อยู่แล้ว ชื่อจึงแค่ต้องแยกให้ออก

ใบที่สอบแล้วถูกตรวจด้วย `resolveQuizSet(attempt.quizId, remoteSets, activeId)` = **ชุดที่ใช้จริงตอนนั้น** ไม่ใช่ชุดที่ใช้อยู่ตอนนี้ (หลักเดียวกับที่สลิปตรึง roleId/เรท/วันลาไว้ในเดือนนั้น) · ถ้าชุดหายไป UI ขึ้นกล่องแดงเตือนผ่าน `isKnownQuizId` ไม่เงียบ

**`question.id` ยังห้ามเปลี่ยน/ใช้ซ้ำภายในชุดเดียวกัน** — `nextQuestionId` ไล่จาก**เลขสูงสุดที่เคยใช้** ไม่ใช่จำนวนข้อ (ลบข้อกลางแล้วเพิ่มใหม่ ถ้าใช้ `length+1` จะชน id เดิม → คำตอบ 2 ข้อเขียนทับกันเงียบๆ) · `validateQuizSet` บล็อก id ซ้ำก่อนเผยแพร่ · id ซ้ำ**ข้ามชุด**ไม่เป็นปัญหา เพราะอ่านผ่าน `attempt.quizId` เสมอ

**กฎที่พังเงียบถ้าแก้ผิด:**
- **นาฬิกายึด `startedAt` ใน Firestore ไม่ใช่ตัวนับใน state** — นับถอยหลังด้วย state แล้วผู้ใช้รีเฟรช/สลับแท็บ (มือถือ throttle timer) จะได้เวลาเพิ่มฟรี · คำนวณ "เวลาเริ่ม + ระยะเวลา − ตอนนี้" ใหม่ทุกครั้งเสมอ
- **ชุดที่ทำค้างต้องหยิบกลับมาต่อ ไม่สร้างใหม่ทับ** (`QuizPanel.inProgress`) — ไม่งั้นกดเริ่มซ้ำ = 100 นาทีใหม่
- **`uid` (auth uid) ≠ `employeeId` (doc id ใน `employees`)** — rules ตัดสินสิทธิ์จาก `uid` · `employeeId` มีไว้ให้ล้างข้อมูลรายคน join ได้ · สลับกันเมื่อไหร่ = เปิดให้แก้ชุดของคนอื่น
- **ผู้สอบพิมพ์ชื่อเองก่อนกดเริ่ม** — ใช้จริงคือ ADMIN เปิดเครื่องให้พนักงานทำ `uid` จึงเป็นของ ADMIN ไม่ใช่คนทำ · ชื่อที่พิมพ์ = สิ่งที่โชว์ในประวัติ/หน้าตรวจ · `employeeId` มาจาก `resolveExamineeId` (จับคู่**ตรงตัว**หลัง trim/ยุบช่องว่าง/ไม่สนตัวพิมพ์ · **ชนกันหลายคน = คืนค่าว่าง ไม่เดา** เพราะผูกผิดคนแย่กว่าไม่ผูก)
- **ยกเลิกกลางคัน = stamp `cancelledAt` ไม่ลบ doc** — ประวัติต้องเห็นว่าเคยเริ่มแล้วเลิก · (คนละเรื่องกับปุ่มถังขยะในรายการประวัติที่ ADMIN กด = **ลบ doc ทิ้งจริง กู้คืนไม่ได้** · 2 จังหวะ ลบ → ยืนยันลบ · ลบใบที่ยัง "กำลังทำ" ได้ด้วย เครื่องผู้สอบจะเด้งกลับหน้ากรอกชื่อเอง) · ยกเลิกแล้ว**ไม่ใช่ "หมดเวลา"** (`isExpired` คืน false) คนละเหตุผลกัน เหมารวมแล้ว UI อ่านผิด · `isInProgress` คือตัวที่บอกว่ายังทำอยู่จริง (ยังไม่ส่ง · ยังไม่ยกเลิก · ยังไม่หมดเวลา) · rules ปิดการเขียนของเจ้าของผ่าน `quizStillOpen()`
- **เกณฑ์ผ่านนับจาก `quiz.main` เท่านั้น** (ความรู้รอบตัวไม่เข้าเกณฑ์) · ตรวจไม่ครบ → `passed: null` = "ยังไม่ตัดสิน" **ไม่ใช่ "ไม่ผ่าน"** — UI ต้องแยก 2 อย่างนี้ ไม่งั้นคนเพิ่งส่งจะขึ้นว่าตก
- คำตอบเขียนลง Firestore ระหว่างพิมพ์ (debounce ~2 วิ) ไม่ใช่ตอนกดส่ง — ข้อสอบยาว 100 นาที เน็ตหลุดแล้วเสียทั้งชุดไม่ได้
- `startedAtServer == request.time` บังคับใน `firestore.rules` — `startedAt` มาจากนาฬิกาเครื่อง ตั้งอนาคตแล้วยืดเวลาสอบเองได้
- **ขนาดตัวหนังสือในหน้าแบบทดสอบ/ตั้งค่าข้อสอบ ใช้มาตรฐานเดียวกับ admin panel อื่น** (`text-sm` หลัก · `text-xs` ข้อมูลรอง · `text-base` หัวการ์ด) · **ข้อยกเว้นมีแค่ 2 จุดใน `QuizRunner`** คือ **โจทย์ข้อสอบ** (`text-xl`) กับ **นาฬิกานับถอยหลัง** (`text-xl` mono) และช่องพิมพ์คำตอบ (`text-base` — พิมพ์ยาว 100 นาที) · อย่าขยายส่วนอื่นตามไปด้วย จะหลุดจากระบบทันที
- **ราคาที่ตรึงไว้โชว์บนแถบ sticky ของหน้าทำข้อสอบ** (คู่กับนาฬิกา) และบนหัวหน้าตรวจ — ผู้สอบต้องหยิบมาใช้ได้ทุกข้อโดยไม่ต้องเลื่อนหา และ ADMIN ต้องตรวจด้วยราคาชุดเดียวกัน ไม่ใช่ราคาวันที่นั่งตรวจ · **ห้ามโชว์ราคาสด** ตรงนี้ ไม่งั้นข้อแรกกับข้อท้ายจะคิดคนละราคา
- **ตรึงราคาทอง (`priceSnapshot`) ตอนกดเริ่มเสมอ** — กติกาข้อสอบคือ "ทุกข้ออ้างอิงราคาทองคำแท่ง ณ วันที่ทำข้อสอบ" ถ้าไม่ตรึง พอตรวจวันถัดไปเฉลยจะคิดจากราคาใหม่ → **คำตอบที่ถูกกลายเป็นผิดทั้งกระดาน** เงียบสนิท · `DEFAULT_GOLD_PRICE` เป็น placeholder (50,000) ไม่ใช่ราคาจริง → ปุ่มเริ่มต้อง disable จนกว่า `updatedAt > 0` (`priceReady`)

**AI ช่วยตรวจ (`gradeQuizWithAI`) — ข้อเสนอ ไม่ใช่คำตัดสิน:**
- ผลลง **`aiGrades` แยกจาก `grades`** ที่ ADMIN กดเอง · function ไม่เคยแตะ `grades` — ถ้าเขียนทับได้ การกดตรวจซ้ำจะลบคำตัดสินของคนทิ้งเงียบๆ · ปุ่ม "ใช้ผล AI" เติมเฉพาะข้อที่ยังไม่ตัดสิน ไม่ทับของที่ตรวจแล้ว
- `aiGrades`/`aiGradedAt`/`aiGradeError` **ไม่อยู่ใน `quizGradeFieldsOnly()`** โดยตั้งใจ — เขียนได้เฉพาะ Cloud Function (Admin SDK) client แตะไม่ได้แม้เป็น admin
- **เอกสารอ้างอิงประกอบฝั่ง client แล้วส่งไป** (`buildGradingReference`) เพราะ `src/content/knowledge` เป็นไฟล์ frontend (lucide icon + `compute` เป็นฟังก์ชัน) functions import ตรงไม่ได้ · copy ไปไว้อีกชุด = 2 แหล่งที่ drift หากันเงียบๆ แล้ว AI จะตรวจด้วยกฎที่เลิกใช้แล้ว
- block ที่เป็นฟังก์ชัน (`calculator`/`live-example`) และตารางราคาสด **ข้ามทั้งหมด** — รัน compute ตรงนั้นจะได้เลขจากราคา "วันที่ตรวจ" ซึ่งผิดประเด็น · `secret` ก็ไม่ส่งออกไปกับ prompt
- ตรวจได้เฉพาะชุดที่ **ส่งแล้ว** (ยังทำอยู่/ยกเลิก → ปฏิเสธ) · ชุดเก่าที่ไม่มี `priceSnapshot` ขึ้นกล่องเตือนว่าผลเชื่อไม่ได้

schema เต็ม + สิทธิ์ → `docs/reference/firebase-collections.md` → `quizAttempts/{attemptId}`

### Data Flow

```
useAppData() → useFirebaseAppData() → Firestore real-time (onSnapshot)
                                       ├── employees     (admin: all · employee: own only)
                                       ├── leaves        (all signed-in — ปฏิทินทีม + กันยื่นลาทับวัน)
                                       ├── salaries      (admin: all via collectionGroup · employee: own only)
                                       ├── advances      (admin: all · employee: own only)
                                       ├── roles         (all signed-in)
                                       ├── payrollConfirms (all signed-in)
                                       ├── poolSnapshots  (all signed-in — peer pool fields)
                                       ├── storeCalendar  (all signed-in — `/config/storeCalendar`)
                                       ├── goldPrice      (all signed-in — `/config/goldPrice` · ราคาทอง+เงิน live)
                                       ├── laborCost      (all signed-in — `/config/laborCost` · admin-edit ค่าแรงเริ่มต้น)
                                       ├── blockCost      (all signed-in — `/config/blockCost` · admin-edit ค่าบล็อก+ค่าประกัน)
                                       └── loyaltyPoints  (all signed-in — `/config/loyaltyPoints` · admin-edit แต้มแลกทอง)
```

**Scope ของ subscription แตกต่างกัน:**
- `employees`, `advances`, `salaries` → employee เห็นเฉพาะของตัวเอง (filter by `lineUserId == auth.uid` / scoped query)
- `leaves` → ทุกคน signed-in อ่านได้ (ปฏิทินทีมโชว์ใบลาทุกคน + กันยื่นลาทับวัน · ไม่มีฟิลด์อ่อนไหว) · leave doc เก็บ snapshot `employeeName + employeeNickname` ให้ peer อ่านชื่อได้โดยไม่ต้องเปิด `/employees` ทั้งคน · render: live > snapshot (ดู `docs/reference.md` → "Privacy: leaves") · filter/lookup ใช้ `employeeId` เสมอ ไม่ใช่ชื่อ
- `poolSnapshots` → ทุกคน signed-in อ่านได้ (public, non-sensitive — peer data สำหรับ pool calc)
- `roles`, `payrollConfirms` → ทุกคน signed-in อ่านได้

**กองกลาง (Pool) — Item-based architecture (PR #488-#513):**
- **`Role.poolItems`** — admin custom pool sales items per role (เดิม hardcode 3 รายการ)
  - `PoolItem = { id, label, kind: "pool"|"personal", threshold: number }`
  - `kind="pool"` แชร์กองกลาง (มี threshold % ของ top) · `kind="personal"` ส่วนตัว (ไม่เข้ากองกลาง)
  - `Role.primaryPoolItemId` — primary item สำหรับ `losesBaseSalary` check (< 50% ของ top primary → ขาด base) ตอน `poolExclusion="all"`
  - default 3 items: `{normal,kind=pool,80}`, `{special,kind=personal,80}`, `{buy,kind=pool,80}` · null/undefined → migrate-on-read
- **`Employee.poolItemRates: Record<string, number>`** — rate ต่อ item id · legacy `normalSalePieceRate`/`specialSalePieceRate`/`buyPieceRate` fallback
- **`Employee.poolExclusion`**: `null | "all" | string[]` — null=ไม่ปิด · `"all"`=ปิดทั้งหมด · `string[]`=ปิดเฉพาะ item ids
  - legacy `"sell"|"buy"|"both"` รองรับ backward compat (migrate-on-read)
- **`SalaryMonth.poolItemPieces: Record<string, number>`** — count ต่อ item id (snapshot per month) · legacy `normalSalePieces`/`specialSalePieces`/`buyPieces` fallback

**Pool adjustment (PoolAdjustmentModal):**
- `PoolAdjustmentItem.poolItemId` — admin เลือก pool item ที่จะหัก (Phase 3D) · legacy `side: "normal"|"buy"` รองรับ backward compat
- Calc engine routes via `excludedByItemId[itemId]` · per-item deduction

**Calc + snapshot:** — รายละเอียดเต็ม → `docs/reference.md`
- ทุกหน้าที่โชว์ค่าคอมเรียก `computePoolSharesForGroup` ตัวเดียวกัน (single source of truth) → SalaryView, PayrollSummaryPanel, SalaryAdminEdit, PoolFlowModal เลขตรงกันเสมอ
- Return shape: backward-compat fields เก่า + per-item `itemShares` · `itemPieces` · `topItemPieces` · `grossItemPool` · `totalItemPool` · `excludedItemsByItemId` · `poolItems` · `primaryPoolItemId`
- ตอน admin save salary, `updateSalary` เขียน snapshot `{ roleId, poolExclusion, totalLeaveDays }` ลง salary doc + mirror ลง collection `poolSnapshots/{ym}` (public, non-sensitive)
- **Privacy (phase 2 — ปัจจุบัน):** salaries อ่านได้แค่ admin/เจ้าของ (`firestore.rules`) · พนักงาน subscribe เฉพาะของตัวเอง · peer data ที่ pool calc ต้องใช้ดึงจาก `poolSnapshots` แล้ว merge ใน `useFirebaseAppData.salaryData` — ดู `docs/reference.md` → "Privacy: salaries vs poolSnapshots"
- ปุ่ม "ยืนยันยอด" ใน PayrollSummaryPanel เรียก `backfillPoolSnapshots()` ก่อน freeze สลิป — รับประกันว่า snapshot ถูกเขียนเสมอ (แม้สลิป freeze จะ fail)

### Gold price (`/config/goldPrice`) — auto-fetch infra

ราคาทองคำสมาคม 96.5% ใช้ทั่วระบบความรู้ต่างๆ (live tables + calculator default + live-example) · ดึงอัตโนมัติทุก 15 นาที

- **Cloud Function `fetchGoldPriceScheduled`** (`functions/src/goldPrice/fetchGoldPrice.ts`) — `onSchedule "*/15 * * * *" Asia/Bangkok`
- **Source chain** (fallback): จอราคาร้าน `petchmukda-price-exc /api/price` (primary · ราคาตรงกับจอหน้าร้านเสมอ) → Gold Traders Association `/api/GoldPrices/Latest` → HSH `apicheckpricev3` REF (XML)
- **ค่าเปลี่ยน นน. เท่ากัน ยึดจอราคาร้าน:** `/api/price` ส่ง `changeRates` มาด้วย → เก็บลง `changeRates` + `changeRatesForPrice` · frontend ใช้ `resolveChangePrice()` (จอก่อน · fallback สูตรในระบบเมื่อจอเรียกไม่ได้/ค่าค้าง) · จอมีค่าแรง+rate%+การปัดเศษของตัวเอง เลขจึงไม่เท่าสูตรฝั่งเรา — **ห้ามคำนวณค่าเปลี่ยนเองตรงๆ ใน UI ใหม่** ให้เรียก `resolveChangePrice` เสมอ · แก้ค่าเปลี่ยนจริงต้องแก้ที่หน้า admin ของจอ
- **Skip write ถ้า no-change** — เช็ค `sellPrice + sourceDate + sourceTime` เท่าเดิม → ไม่เขียนซ้ำ (กัน Firestore write churn)
- **Sanity check:** 10,000 ≤ sellPrice ≤ 200,000 ฿/บาท
- **Manual trigger:** `fetchGoldPriceNow` callable (admin only) — ปุ่ม refresh ใน `GoldPriceHeader`
- **Error visibility:** fail ทั้งหมด → `lastFetchError + lastFetchErrorAt` ลง doc · UI โชว์กล่องแดงใน admin

Frontend: `useGoldPrice()` hook + `goldPriceDefault: true` flag ใน `CalcField` → input field sync ราคา live จนกว่า user แก้เอง (`touched` state)

### Auth Flow

```
กดปุ่ม LINE Login → redirect ไป LINE
  → callback กลับ + code
  → Cloud Function lineAuth แลก code → LINE profile
  → เช็ค ADMIN_LINE_USER_ID → ให้ admin claim (ถ้าตรง)
  → เช็ค employee.lineUserId → สร้าง Firebase custom token
  → signInWithCustomToken → เข้าระบบ
```

- **`AuthContext` resolve admin claim ก่อนปล่อย** — `loading` เป็น false ก็ต่อเมื่อ `user` + `isAdmin` พร้อมทั้งคู่ · `LeaveApp` อ่าน `isAdmin` จาก `useAuth()` (ไม่ resolve เอง) → data layer subscribe ด้วย scope สุดท้ายตั้งแต่ render แรก ไม่รื้อ listener ทีหลัง
- **LINE callback:** `AuthContext` ล้าง `?code&state` ออกจาก URL **ก่อน** เรียก `completeLineLogin({ code, state })` (code/state single-use · reload กลางทางต้องไม่ replay) และส่ง `autoReload={false}` ให้ `BootLoadingScreen` ระหว่างแลก token (cold start ของ `lineAuth` ช้าได้เกิน 10s · auto-reload จะตัดหน้าแล้ว login ล้มทั้งรอบ) · ปุ่ม "Login ด้วย LINE" disable ระหว่างรอ `prepareLineLogin` (กดซ้ำ = state ใหม่ทับ localStorage → "State mismatch")
- **`lineAuth` ต้องเบา** — ไม่มีงาน batch บน login path · การกวาด admin claim ค้างอยู่ที่ scheduled `revokeStaleAdminClaimsScheduled` (04:30 ทุกวัน · `functions/src/auth/revokeStaleAdminClaims.ts`) · `googleapis`/`@anthropic-ai/sdk` import แบบ lazy เฉพาะในสรุปเช้า (ทุก function แชร์ module graph — top-level import ทำให้ทุก instance cold start ช้า)
- **Code splitting:** `App.tsx` lazy-load `AdminPanel` · `KnowledgeView` · `SalaryView` · `ManualModal` · `EmployeeViewPreview` (React.lazy + Suspense) · pdf module import แบบ dynamic เท่านั้น (ห้าม static import `print/*PDF` / `printSalarySlip` จาก component — จะดึงเข้า chunk หลัก · helper ที่หน้าจอใช้ร่วมให้วางใน `utils/` เช่น `formatMatrixValue`)

## Key Source Files

| Path | Description |
|---|---|
| `src/App.tsx` | Main orchestrator — routes, hooks, modals |
| `src/components/admin/AdminPanel.tsx` | Admin router — render section components (ดู "AdminPanel — section components") |
| `src/components/admin/EmployeeAdminPanel.tsx` + `EmployeeEditModal.tsx` | จัดการพนักงาน: list + ฟอร์มแก้ไข |
| `src/components/admin/LeaveSummaryPanel.tsx` / `LeaveListPanel.tsx` | สรุปลา / รายการลา |
| `src/types/index.ts` | Domain types ทั้งหมด |
| `src/constants.ts` | Colors, business rules, validation patterns |
| `src/data/useFirebaseAppData.ts` | Firestore real-time subscriptions + CRUD — `updateSalary` inject pool snapshot + mirror `poolSnapshots` · `syncConfirmedMonth()` auto re-settle เดือน grace (ดู Business Rules) · `restampLeaveSnapshot()` · `diffCalendarDates()` |
| `src/utils/payrollCompute.ts` | **Pure module** — single source ของการประกอบแถวเงินเดือน + settle (denorm/auto-carry/loan ledger ผ่าน injected writers) + `computeMonthSummary` · `settleEmployeeMonth` · changeLog diff helpers (display-only · คืน string): `diffSalaryFields`/`diffSalaryCounts`/`diffPoolAdjustment`/`diffCalendarChanges`/`diffLoanFields`/`loanSummary` + `SALARY_AFFECTING_SCALAR_FIELDS`/`OBJECT_FIELDS` (single source ของ field กระทบเงิน · มี guard test กัน drift กับ `diffSalaryFields`) · ใช้ทั้ง PayrollSummaryPanel + useFirebaseAppData ให้เลขตรงกันเป๊ะ |
| `src/firebase/hooks/useFirestore.ts` | Subscription hooks per collection (scope: admin vs employee) |
| `src/firebase/poolSnapshots.ts` | Public, non-sensitive copy ของ pool fields (privacy phase 2 infra) |
| `src/components/modals/PoolFlowModal.tsx` | แผนผังเงินเดือน (📊) — flow การแบ่งค่าคอมกองกลาง |
| `src/utils/payrollMatrix.ts` + `src/print/payrollMatrixPDF.ts` | **ตารางการคำนวณโดยรวม** — pure builder จัดเรียง `EmployeeMonthRow[]` เป็นตาราง (แถว = รายการ · คอลัมน์ = พนักงาน + "รวม") · **ไม่คำนวณเงินเอง** อ่านจาก `salaryCalculation`/`poolShare` ล้วน → เลขตรงกับสลิป/หน้าจ่ายเงินเสมอ · รายการที่แต่ละคนมีไม่เท่ากัน = union (คนที่ไม่มี = ช่องว่าง) · PDF แนวนอน (≤6 คน = A4 · เกินนั้น = A3) |
| `src/components/admin/PayrollMatrixPanel.tsx` | UI ตารางรวม — เลื่อนแนวนอน + ตรึงคอลัมน์แรก · toggle เลขบัญชี · ปุ่มดาวน์โหลด PDF (lazy-import) |
| `src/utils/salaryUtils.ts` | สูตรเงินเดือน + `computePoolSharesForGroup` (ใช้ snapshot ก่อนเสมอ) |
| `src/utils/leaveUtils.ts` | นับวันลา, คำนวณ over-quota, `canCancelLeave` + `leaveCancelHint` (เส้นตายยกเลิกใบลา + ข้อความที่พนักงานเห็น — single source คู่กับ `firestore.rules`) |
| `src/utils/pdfFonts.ts` | Lazy-load + register Sarabun font กับ pdfmake (`addVirtualFileSystem`) |
| `src/firebase/auth.ts` | LINE Login + auth helpers |
| `src/utils/firestoreTransport.ts` | เลือก transport ของ Firestore — **บังคับ long-polling ในแอป LINE** (WebChannel โดนบล็อก → `onSnapshot` ค้างเงียบๆ) + จำเครื่องที่เคยค้าง · ดู `docs/reference/troubleshooting.md` → "ค้างหน้าเชื่อมต่อ Firebase" |
| `src/contexts/AuthContext.tsx` | Auth state provider — `user` · `isAdmin` (resolve claim ก่อน `loading=false`) · `handlingCallback` · จัดการ LINE callback |
| `public/fonts/Sarabun-*.ttf` | Self-host Thai font (CSP block CDN ภายนอก) |
| `functions/src/index.ts` | Cloud Functions barrel exports + `setGlobalOptions({ serviceAccount: "petchmukda-bot@appspot.gserviceaccount.com" })` |
| `functions/src/line/` | LINE Bot webhook + commands (`ทดสอบแจ้งเตือน`, `คำสั่ง`, `ไอดีกลุ่ม`, ฯลฯ) |
| `functions/src/clicker/` | รีโมต BSS Auto Clicker — `/api/clicker` (rewrite → `lineWebhook` → `handleClickerRequest` · **ห้ามแยกเป็น HTTPS function ใหม่** — CI ไม่มีสิทธิ์ตั้ง IAM public แล้ว deploy Functions ล้มทั้งชุด) ให้เครื่องร้าน poll คิวที่ admin สั่งผ่าน LINE (`รีโมต`/`สั่ง`/`หยุดคลิก`) · secret `CLICKER_SECRET` · ดู `docs/reference/line-integration.md` |
| `functions/src/dailySummary/` | สรุปประจำวัน 07:30 — Google Calendar + คนหยุด + เคล็ดลับ Claude · `groups.ts` = กลุ่มปลายทาง (Firestore ก่อน · fallback+seed ค่าเดิมในโค้ด) |
| `functions/src/maintenance/cleanupOldTips.ts` | ลบ `recentTips` ที่เก่ากว่า 60 วัน (กัน collection โต) |
| `functions/src/maintenance/wipeTestData.ts` / `wipeEmployeeData.ts` | ล้างข้อมูล (start-fresh) ทั้งระบบ / รายคน · admin + confirm `"ล้างข้อมูล"` · `TOP_LEVEL_COLLECTIONS` ต้องครบทุก collection พนักงาน/transactional (รวม `stats` ที่ `onLeaveCreated` เขียน) ไม่งั้นข้อมูลค้างหลัง start fresh (ดู business-rules → "สำรองข้อมูล + ล้างข้อมูล") |
| `functions/src/backup/backupToGitHub.ts` | สำรอง Firestore → GitHub (scheduled Sun 03:00 + manual) · status ลง `/config/backupStatus` |
| `src/components/admin/WipeDataPanel.tsx` + `src/firebase/wipeTestData.ts` / `backup.ts` | UI ล้างข้อมูล (2 mode · 2-step confirm) + client wrapper สำรอง/ล้างข้อมูล |
| `functions/src/goldPrice/fetchGoldPrice.ts` | ดึงราคาทองคำสมาคมทุก 15 นาที (scheduled) + manual trigger (onCall) — source chain: Gold Traders Association → HSH |
| `src/firebase/goldPrice.ts` | `/config/goldPrice` doc — subscribe/update + `triggerFetchGoldPriceNow` callable |
| `src/firebase/laborCost.ts` / `blockCost.ts` / `loyaltyPoints.ts` | `/config/{laborCost,blockCost,loyaltyPoints}` docs — admin-editable inline ในความรู้ต่างๆ · sync ทุก live table + calc |
| `src/utils/changePriceUtils.ts` | สูตรค่าเปลี่ยน นน. เท่ากัน + ราคาขาย/รับซื้อ 96.5% · `CHANGE_PRICE_WEIGHTS` + `SHORTCUT_MULTIPLIERS` (shared sell+buy) · `computeBuyPrice96` ใช้ `gold.buyPrice` (fallback sell) · `ceilTo50` · **`resolveChangePrice`** = ค่าเปลี่ยนที่โชว์จริง (จอราคาร้านก่อน · `excId` จับคู่แถวกับจอ) |
| `src/utils/format.ts` | `formatThaiNumber` + `formatTypedNumber` (ใส่ comma live ขณะพิมพ์ คงทศนิยม/ติดลบ) + `caretPosFromDigits` (คืนตำแหน่ง cursor หลังแทรก comma) — shared โดย Calculator + MoneyInput |
| `src/components/shared/MoneyInput.tsx` | ช่องกรอกเงิน reusable — drop-in แทน `<input inputMode="decimal">` · ใส่ comma ทันทีตอนพิมพ์ + คง cursor · emit raw (ไม่มี comma) กลับ parent · **คืน caret เฉพาะตอน field ถูก focus จริง** (`el === document.activeElement`) กัน cursor เด้งผิดที่เมื่อ re-render จากเหตุอื่น (live price/parent state) — Calculator ใช้ guard เดียวกัน · **ใช้กับช่อง "จำนวนเงิน" ทั้งระบบ:** EmployeeEditModal, AnnualRaiseSection, SalaryAdminEdit, AdvanceRequestModal (ขอเบิก), EmployeeLoansPanel (เงินต้น/ผ่อน), SalaryView (เงินเดือนใบรับรอง), DutyEditModal (เงินค่าแทน) · ช่อง**นับชิ้น/config** คงเป็น raw integer (ไม่มี comma → ไม่มี caret bug) |
| `src/components/shared/calendarTheme.ts` | **Single source ของ theme ปฏิทินทั้งระบบ** (maroon+gold) — token ใช้ร่วมโดย CalendarPicker · TeamCalendar · MonthChevronNav · ThaiMonthPicker · day cell เลือก = ทอง soft · เดือน dropdown เลือก = maroon · วันนี้ = เทา · ดู `docs/reference/ui-components.md` → "Calendar theme" |
| `src/components/shared/ThemedSelect.tsx` | dropdown ใช้แทน native `<select>` **ทุกที่** — popover ฟอนต์ Prompt + theme (selected = gold-pale/maroon) · `value`/`onChange`/`options:{value,label,disabled?}[]`/`placeholder`/`disabled`/`className` · flip-up + scroll อัตโนมัติ · ดู `docs/reference/ui-components.md` → "ห้ามใช้ native `<select>`" |
| `src/content/quiz/basicExam.ts` | โจทย์แบบทดสอบความรู้พื้นฐาน (hardcode) — `question.id` = key คำตอบใน Firestore **ห้ามเปลี่ยน/สลับลำดับ** |
| `src/utils/quizAttempt.ts` | **Pure module** — เวลาสอบ (อิง `startedAt` ไม่ใช่ state) + คะแนน (`scoreAttempt` · นับ `quiz.main` เท่านั้น · ตรวจไม่ครบ = `passed: null`) |
| `src/firebase/quizAttempts.ts` + `src/components/quiz/` | `quizAttempts/{id}` CRUD + UI 3 โหมด (list/ทำข้อสอบ/ตรวจ) |
| `src/content/knowledge/index.ts` | เนื้อหา "ความรู้ต่างๆ" hardcode 20+ sections (มาตรฐานน้ำหนัก, ค่าแรง, ขาย, รับซื้อ, จำนำ, VAT, ฯลฯ) |
| `src/content/knowledge/types.ts` | block types: h3 · p · list · table (`colWidths`/`colAlign`) · formula · example · live-example · calculator · change-price-table · sell-price-96-table · buy-price-96-table · labor-cost-table · block-cost-table · loyalty-points-redeem-table · secret · callout · image · steps |
| `src/components/knowledge/KnowledgeView.tsx` | Accordion render + search box (filter section.title) |
| `src/components/knowledge/KnowledgeBlock.tsx` | Block dispatch — render แต่ละ block type · callout รองรับ multi-line ผ่าน `whitespace-pre-line` |
| `src/components/knowledge/Calculator.tsx` | Live calculator block — `goldPriceDefault`/`buyPriceDefault`/`silverSell+BuyPriceDefault` sync ราคา live · `disabledWhen` conditional disable · comma thousand-separator **live ขณะพิมพ์** + decimal preserve (rawTexts state) + คง cursor · badge "ราคาวันนี้" สีแยกขายเขียว/รับซื้อแดง · แสดงเมื่อ value = live |
| `src/components/knowledge/LiveExample.tsx` / `MathText.tsx` | example อิงราคาวันนี้ (sell/buy/silverBuy/labor) · wrap +/−/×/÷/= ใน font-mono · MathText รองรับ `**bold**` |
| `src/components/knowledge/GoldPriceHeader.tsx` / `ChangePriceTable.tsx` / `SellPrice96Table.tsx` / `BuyPrice96Table.tsx` | Live tables ใน "ความรู้ต่างๆ" · BuyPrice96Table ใช้ `gold.buyPrice` (ไม่ใช่ pricePerBaht) · GoldPriceHeader มีปุ่ม refresh ทั้งทอง+เงิน (toast แสดงราคาก่อน/หลัง) |
| `src/components/knowledge/LaborCostTable.tsx` / `BlockCostTable.tsx` / `LoyaltyPointsRedeemTable.tsx` | Admin-editable live tables — inline edit + sync ทุก signed-in |
| `firestore.rules` | Firestore security rules |
| `storage.rules` | Storage security rules |

## Business Rules (Summary)

| Rule | Value |
|---|---|
| โควต้าวันลา/เดือน (weekday) | 2 วัน |
| ตัวคูณวันอาทิตย์ | 1.5× ของ dailyRate |
| เกณฑ์เข้า Pool (per item · admin custom) | default 80% ของ top item (PR #488+) |
| เกณฑ์ได้เงินเดือนพื้นฐาน | ≥ 50% ของ top primary item (poolExclusion="all") |
| วันลา "ฟรี" ก่อนเริ่มหัก % ใน Pool | 2 วันแรก (ไม่กระทบ) |
| เส้นตายพนักงาน "ยกเลิกใบลาเอง" | ถึง **08:59 ของวันแรกที่ลา** (`LEAVE_CANCEL_CUTOFF_HOUR`) · **+ ผ่อนผัน 10 นาทีแรกหลังกดยื่น** (`LEAVE_CANCEL_GRACE_MINUTES` · อิง `createdAtServer` = serverTimestamp ที่ rules บังคับ ปลอมไม่ได้) · หลังจากนั้น admin เท่านั้น · ล็อก 2 ชั้น (UI `canCancelLeave` + `firestore.rules` `canSelfCancelLeave`/`withinCancelGrace` ใช้เวลาไทยฝั่ง server) |
| เพดานเบิกล่วงหน้า (ขึ้นตามอายุงาน) | <3y=50% · 3y=60% · 4y=70% · 5y=80% · 6y+=100% ของ effective base salary · **3 ครั้ง/เดือน** (`BUSINESS_RULES.ADVANCE_MAX_PER_MONTH` · ยอดรวมยังห้ามเกินเพดาน %) · หักในเดือนที่เบิก |
| เงินสุทธิติดลบ → auto-carry | ถ้า `netSalary < 0` ในเดือน X · admin ยืนยันยอด → ระบบสร้าง advance ใน X+1 (`autoCarryFromMonth=X` · approved) · พร้อมบล็อกพนักงานยื่นเบิกใหม่ · admin "อนุญาตให้ยื่นเบิกใหม่" → ปลดบล็อก (auto-carry ยังหักปกติ) |
| โบนัสแห่งความขยัน (0 วันลา) | 2 × dailyRate |
| โบนัสแห่งความขยัน (1 วันลา) | 1 × dailyRate |
| โบนัสแห่งความขยัน (≥ 2 วันลา) | 0 |
| `dailyRate` | baseSalary ÷ 30 |

ค่าทั้งหมดอยู่ใน `src/constants.ts` → `BUSINESS_RULES` · สูตรเต็ม → `docs/reference/business-rules.md`

### ปฏิทินเปิด-ปิดร้าน (storeCalendar)

**ร้านหยุดวันเสาร์เป็นค่าตั้งต้น** · admin override ได้ผ่าน `/config/storeCalendar`:
- `extraOpenSaturdays`: เสาร์ที่ admin เปิดพิเศษ (พนักงานมาทำงาน)
- `paidExtraSaturdays`: เสาร์เปิดพิเศษ + **"จ่ายเพิ่ม 1 วัน"** (`saturdayExtraPayEarnings` ลงในสลิป) · ต้องเป็น subset ของ `extraOpenSaturdays`
- `extraClosedWeekdays`: จ-ศ ที่ admin ปิดพิเศษ (อบรม/หยุดยาว ฯลฯ)
- `extraClosedSundays`: อาทิตย์ที่ admin ปิดพิเศษ (ร้านปิด · ลาไม่นับ + ไม่หัก × 1.5)

| วัน | สถานะ default | การลา |
|---|---|---|
| อาทิตย์ | เปิด (× 1.5) | หักทุกวัน × 1.5 dailyRate, ไม่นับโควต้า (กฎเดิม) |
| อาทิตย์ ∈ extraClosedSundays | ปิด | **ไม่นับ · ไม่หัก × 1.5** |
| **เสาร์** | **ปิด** | **ไม่นับ** (ลาวันร้านปิดไม่กระทบเงินเดือน) |
| เสาร์ ∈ extraOpenSaturdays | เปิด | นับเหมือนวันธรรมดา (โควต้า 2 วัน/เดือน + เกินหัก × 1) |
| เสาร์ ∈ paidExtraSaturdays | เปิด + จ่ายเพิ่ม | นับเหมือนวันธรรมดา + ทุกคนที่ทำงานวันนั้นได้ `dailyRate` เพิ่มในสลิป |
| จ-ศ | เปิด | นับเข้าโควต้า · เกินหัก × 1 dailyRate |
| จ-ศ ∈ extraClosedWeekdays | ปิด | ไม่นับ |

**ผลต่อระบบ:**
- **หน้าที่:** วันที่ร้านปิด → ไม่โผล่ assignment ใดๆ (server filter ใน Cloud Function `recomputeDutyAssignments`)
- **การลา:** `leaveUtils.ts` รับ `storeCalendar` param · ใช้นับ "วันทำงาน" สำหรับโควต้า/หัก/โบนัสขยัน
- **UI admin:** Section "วันเปิด-ปิดร้าน" ใน sidebar (กลุ่ม "ปฏิทิน")

Single source: `src/utils/storeCalendar.ts` · sync helper `applicableDuties` ใน duty client/server ผ่าน CI sync check (`scripts/check-duty-sync.mjs`)

### Subsystems อื่นๆ (สรุปสั้น · เต็มที่ `docs/reference/business-rules.md`)

| ระบบ | สรุป |
|---|---|
| **เงินกู้ผ่อนคืน** (`employeeLoans`) | admin สร้าง · **ก้อนที่ยังผ่อนอยู่ 1 ก้อน/คน** (`isLoanOpen` · dropdown สร้างใหม่ disabled คนที่ยังผ่อนอยู่) · **ผ่อนครบ → การ์ดย้ายไปกล่องพับ "ผ่อนครบแล้ว (n)" ล่างสุด** (ไม่ลบ doc · ประวัติมีบรรทัด "ผ่อนครบ <เดือน>" จาก `loanPaidOffMonths`) · กู้ใหม่หลังผ่อนครบ = กด "สร้างเงินกู้" (การ์ดใหม่) · **กู้เพิ่มระหว่างผ่อน = ปุ่ม "เพิ่มเงินกู้" บนการ์ด** (เฉพาะก้อนที่ยังผ่อน · `validateTopUp` บล็อกก้อนที่ผ่อนครบ) ต่อท้าย `topUps[]` ในก้อนเดิม (`principal` = ยอดรวม · ประวัติกู้+หักโชว์ในการ์ด) · **ยอดเพิ่ม + ยอดผ่อนใหม่มีผลตั้งแต่ `effectiveMonth` เท่านั้น** — `buildLoanContext` ส่งยอด "ณ เดือนนั้น" (`loanPrincipalAsOf`/`loanMonthlyAsOf` · `utils/loanTopUp.ts`) ไม่งั้น re-settle เดือน grace หลังกู้เพิ่มจะหักย้อนหลังเพิ่มเงียบๆ · **ลบได้เฉพาะการกู้เพิ่มครั้งล่าสุด** ที่ยังไม่เคยหักเงินเดือนตั้งแต่ `effectiveMonth` (`topUpUndoBlocker` · transaction เช็คซ้ำ) · กำหนด `principal` + `monthlyDeduction` + `startMonth` · ระบบหักอัตโนมัติทุกเดือน · **LINE notification** (Cloud Function `processLoanNotifications` push flex + รูปสลิปไปที่ employee · toggle `loanCreatedEnabled` · กู้เพิ่มแจ้งด้วย `lineNotificationType: "topup"`) · admin upload สลิปโอน · พนักงานเปิดดูได้จาก loan card · code ยัง support FIFO หลายก้อน (legacy compat) |
| **ขึ้นเงินเดือนประจำปี** | `annualRaiseAmount` (auto บวกทุก 1 ม.ค. ที่ครบ 1 ปี) + `annualRaises[year]` (per-year override) · `getEffectiveBaseSalary()` รวมยอดให้ "เงินเดือนพื้นฐานปัจจุบัน" · ใช้ใน slip + cert + advance limit · **auto-refresh:** `updateEmployee` detect baseSalary/annualRaises changed → call `updateSalary(id, currentYM, {})` re-stamp snapshot (เฉพาะเดือนที่ยังไม่ confirm) · admin เห็นยอดสดทันที (PR #616) |
| **รายการประจำเดือน** | `recurringEarnings` (ค่าเดินทาง · เบี้ยขยัน · admin ตั้งใน profile · บวกทุกสลิป) · `recurringDeductions` (ค่าชุด · ค่าอาหาร · หักทุกสลิป) · จะถูกใช้จนกว่า admin จะลบ |
| **หน้าที่ประจำ** (`duties` + `dutyAssignments`) | weekly/monthly rotation · `pickPrimary` เลือกคนทำตาม fairness (เคยทำน้อยสุดได้ก่อน) · **คนแทน (primary ลา):** monthly = fair "เคยแทนน้อยสุดก่อน" (`pickRotationSubstitute` + `replayRotationSubHistory`) · weekly = neighbor-scan · `duty.substituteExcludedEmpIds` = คนที่หมุนเป็นเวรหลักได้แต่ไม่ให้เป็นคนแทน · **`duty.exclusive`** ("ผูกขาดคนทำ" เช่น ONLINE/บัญชี) = คนที่ทำหน้าที่นี้วันนั้น (คนหลัก**หรือคนแทน**) ไม่ถูกจัดหน้าที่อื่นเลย — คำนวณหน้าที่ผูกขาดก่อนแล้วส่ง `blockedEmpIds` เข้าหน้าที่ที่เหลือ · **คนหลักที่ติดผูกขาด = "มีคนแทน" ไม่ใช่ "เวรเปลี่ยนมือ"** — คง `primaryEmpId` ไว้แล้วหาคนแทน (ห้ามคำนวณคนหลักใหม่จาก pool ที่ตัดเขาออก · rotation จะเลื่อนทั้งแถว + UI ไม่ขึ้น "แทน X") · `primaryPulledToDuty` → UI เขียน "แทน X (ติดหน้าที่อื่น)" แทน "(ลา)" · หน้าที่ `kind="coverage"` **ผูกขาดเสมอ ไม่มี toggle** (คนที่ถูกดึงไปแทนเข้า `effLeaves`) · `fillEmptyWithPulled()` ดึงเขากลับมาถ้าไม่งั้นหน้าที่จะว่าง · **ห้ามมีหน้าที่ว่าง** — ก่อนคืน `all_on_leave` มีทางเลือกสุดท้ายสแกน `rawPool` (ปลดทั้ง blockedEmpIds + monthly lock) หาคนที่มาทำงานวันนี้มาทำแทน · `coveragePay` จ่ายแทนเมื่อ target ลา (โชว์สดใน preview ก่อนยืนยันยอดผ่าน snapshot `coverageThisMonth`) · **snapshot** `dutyAssignmentsToday` = assignments วันนี้ + `coverageForecast[]` (คนแทนล่วงหน้าถึงสิ้นปี) + `coverageThisMonth` (เงินค่าแทนสดต่อคน) · `applicableDuties` filter ด้วย storeCalendar ก่อน render · client/server sync ผ่าน `scripts/check-duty-sync.mjs` |
| **ปิดรอบเงินเดือน (7 วัน)** | admin ยืนยันยอดเดือน X → 7 วันหลังจากนั้น เดือน X ปิดถาวร แก้ไม่ได้อีก (`isMonthLocked()` ใน `payrollLock.ts`) · กันแก้ย้อนหลัง (รวมปฏิทินร้าน) · ระหว่าง grace period ยัง edit ได้ |
| **แก้ระหว่าง grace → auto re-settle + ประวัติ** | แก้สิ่งใดที่กระทบยอดของเดือน grace (เรท/ชิ้น/ลา/เบิก/เงินกู้/หักกองกลาง/ปฏิทิน/ปิดสิทธิ์/รายการประจำ) → `syncConfirmedMonth()` re-settle **ทุกแถว** + re-stamp ยอดทางการ + append `payrollConfirms[ym].changeLog` อัตโนมัติ (admin) · idempotent (settle ซ้ำได้ผลเท่าเดิม) · ลาต้อง `restampLeaveSnapshot` (pool อ่าน snapshot) · เต็ม → `docs/reference/business-rules.md` → "แก้ระหว่าง grace" |
| **หนังสือรับรองเงินเดือน** | พนักงานสั่งพิมพ์เองได้ใน /salary · `certCounters` (running counter ต่อปี) · ใช้ `getEffectiveBaseSalary` (เลขปัจจุบัน · ไม่ใช่เริ่มต้น) · **ระบุยอดเองได้** ใน modal — ต่ำกว่าได้เสมอ · สูงกว่าได้ถึง **base × (1 + `CERT_MAX_OVER_BASE`)** = +30% (ค่าคอมกองกลาง/โบนัสไม่อยู่ใน `baseSalary` → ยอดพื้นฐานล้วนต่ำกว่ารายได้จริง) · กฎอยู่ที่ `src/utils/certSalary.ts` **ที่เดียว** เรียกจาก 3 จุด (modal · พิมพ์ HTML · build PDF) — defense in depth ใบที่ออกต้องตรงกับที่ UI บอก · **ถ้อยคำในใบต้องสอดคล้องกับเพดาน:** เขียน "มีรายได้เฉลี่ยเดือนละ X ซึ่งรวมเงินเดือนพื้นฐานและค่าตอบแทนอื่น ๆ แล้ว" (ของเดิม "ยังไม่รวมค่าตอบแทน" ขัดกับตัวเลขทันทีที่ยอมให้ระบุเกินพื้นฐาน) — มีเทสต์คุม |
| **สลิปเงินเดือน** | พิมพ์/บันทึก PDF ได้ในหน้า /salary หลัง admin "ยืนยันยอด" · เปิด modal ก่อนพิมพ์: **2 mode** — "รายละเอียดทั้งหมด" (default) / "บางส่วน" (tick เลือก · ที่ tick ออกรวมเป็น "รายรับอื่นๆ" / "รายการหักอื่นๆ") · เงินสุทธิเท่าเดิม · base salary ติ๊กออกไม่ได้ (locked) · single source `src/utils/slipRows.ts` ใช้ทั้ง HTML/PDF/modal |
| **`salaryDisabled` flag** | flag ใน employee doc → ปิดทั้งหมดของเงินเดือน (สำหรับฝึกงาน/Part-time/ลาออก) · slip ไม่ render รายการเลย · หน้าแรกไม่โชว์การ์ดเงินเดือน/ค่าคอม (`PositionRateCard`) |
| **ดูมุมมองพนักงาน (admin preview)** | admin เลือกพนักงาน → render หน้าตา**เหมือนที่พนักงานคนนั้นเห็นเป๊ะทุกอย่าง** (เบิก/ลา/เงินเดือน/การ์ด/สิทธิ์ ฯลฯ) · **กฎถาวร:** ทุกครั้งที่แก้/เพิ่ม UI ฝั่งพนักงาน ต้องเช็คว่า admin preview เห็นตรงกัน — data layer ฝั่ง admin บาง subscription scope ต่าง (เช่น advances = pending-only) ต้อง subscribe scoped ของพนักงานที่ preview เพิ่ม · vars `view*` (`viewEmployee`/`viewEmployeeId`/`viewSalaryDisabled`) override ตอน render ใน `App.tsx` |

## Conventions

- ภาษาไทยใน UI, ภาษาอังกฤษใน code
- **Terminology:** UI ใช้คำว่า "กองกลาง" — code ใช้ `pool` (`poolGroup`, `computePoolSharesForGroup`, ฯลฯ) อย่าเปลี่ยน identifier เป็นไทย
- **วันที่ใน UI ต้องเป็นไทยเสมอ** — พ.ศ. (= ค.ศ. + 543) + เดือนไทย (ม.ค./ก.พ./... หรือเต็ม) · ห้ามใช้ `toLocaleDateString("th-TH", { year: "numeric" })` ตรงๆ (มันคืน ค.ศ.) · ใช้ helper จาก `src/utils/dateUtils.ts` (`fmtDate`, `fmtShort`, `fmtDateWithWeekday`) หรือ `THAI_MONTH_NAMES` จาก `src/constants.ts` · data layer (Firestore, state) ใช้ `YYYY-MM-DD` ค.ศ. ต่อ — แปลงเฉพาะตอน render
- **Color contrast บน maroon bg → text-white** (ไม่ใช่ text-gold-lt) เพื่อ readability — gold-lt อ่านยากบน maroon
- **Typography:** font หลักคือ **Prompt** (set ใน `index.css` → `--font-sans: "Prompt", "Sarabun", "Noto Sans Thai", sans-serif` + apply กับ body) · default inherit ทั่วระบบ ไม่ต้อง specify · ในกรณี button/input/select ที่ browser override → ใส่ `font-[inherit]` · ข้อยกเว้น (ใช้ font อื่น):
  - **`font-mono`** — `MathText` (เครื่องหมายคำนวณ +/−/×/÷/= · Prompt stroke บางเกินไป) · `Secret` (PIN/รหัส dot mask · กัน confusion) · `ErrorBoundary` (stack trace)
  - **`font-[Prompt,monospace]`** (Prompt หลัก + mono fallback) — identifier ที่ admin พิมพ์ เช่น role id, LINE command, lineUserId · pattern ใน `RolesAdminPanel`, `LineBotCommandsPanel`, `EmployeeEditModal`
- Named Firestore database: `petchmukda-bot` (ไม่ใช่ default)
- Cloud Functions region: `asia-southeast1`
- Emulator detect จาก hostname (`localhost` / `127.0.0.1`)
- Color theme: Maroon (#7B1C1C) + Gold (#C9973A) + Cream (#FDF8F0)
- **Metal tones — เฉพาะใน "ความรู้ต่างๆ" (knowledge content) เท่านั้น:** ส่วนอื่นทั้งระบบ (admin, salary, leave, LINE bot ฯลฯ) **คงสี maroon brand theme เดิม ห้ามเปลี่ยน** · convention นี้สโคปแคบที่ block `h3`/`table`/`calculator`/`live-example` ใน knowledge view เพื่อสื่อความหมายวัสดุ
  - **ทอง (96.5%, 99.99%)** → `tone="maroon"` (default) · CSS `bg-maroon`/`text-maroon` (#7B1C1C)
  - **เงิน** → `tone="silver"` · CSS `bg-silver`/`text-silver` (#5A5A60 graphite gray) · h3 text-only variant: `tone="silver-text"`
  - **นาก** → `tone="nak"` · CSS `bg-rose-gold`/`text-rose-gold` (#B76E79 rose gold — สื่อสีจริงของนาก ทอง + ทองแดง) · h3 text-only variant: `tone="nak-text"`
  - กฎ: เมื่อเพิ่ม example/calculator/table ใหม่ใน knowledge ต้อง tag tone ให้ตรงกับวัสดุ — อย่าทิ้ง default maroon ไว้กับ section เงิน/นาก
- Mobile-first layout (max 430px) + Desktop sidebar (>= 768px)
- **Header มี 2 ตัว — เพิ่มปุ่มต้องใส่ครบทั้งคู่:** `MobileHeader` (< 768px) และ
  `DesktopHeader` (>= 768px) สลับกันด้วย CSS ล้วนๆ (`display: none` ใน `index.css`) ·
  ใส่ปุ่มไว้ตัวเดียว = ผู้ใช้อีกครึ่งหนึ่งหาไม่เจอ **โดยไม่มี error ใดๆ** (เจอมาแล้ว:
  ปุ่ม "ใบรับรอง" มีแต่ในมือถือ → พนักงานเข้าจาก PC พิมพ์ใบรับรองไม่ได้เลย) ·
  header ยิง `CustomEvent` ให้ view ดักเอง (ไม่ prop drill) · guard test:
  `src/components/layout/headerActionParity.test.ts`
- **Production (ใช้งานจริงแล้ว) — ต้อง backward compatible เสมอ:** มีข้อมูลจริง
  ใน Firestore + เงินเดือน/ลา/เบิก/กองกลางของเดือนเก่าที่ freeze ไว้แล้ว ·
  **ห้าม breaking changes ที่ทำข้อมูลเก่าพัง/อ่านไม่ออก/คำนวณเพี้ยน** เมื่อแก้ code:
  - **เปลี่ยน schema/field:** ต้อง migrate-on-read (รองรับทั้งของเก่า + ใหม่) ·
    เก็บ legacy field + fallback เสมอ (ดู pattern `resolvePoolItem*`/`resolveBonusItem*`/
    `ensureLegacy` ใน `salaryUtils.ts`) · ห้ามลบ/เปลี่ยนความหมาย field เดิมที่ data เก่าใช้
  - **เปลี่ยน logic คำนวณเงิน:** ต้องไม่ทำให้ยอดเดือนที่ freeze แล้วเปลี่ยน ·
    snapshot รายเดือน (roleId/เรท/totalLeaveDays ใน salary doc) คือ source of truth
    ของอดีต — อ่าน snapshot ก่อน live เสมอ
  - **rename/ลบ:** ต้อง propagate ไป denormalized copies (เช่น `employee.role`) หรือ
    ใช้ live lookup by id · ห้ามทิ้งข้อมูลค้าง
  - เพิ่ม/อัปเดตเทสต์ใน `src/utils/` ทุกครั้งที่แตะ logic เงิน (invariant: เงินไม่เพี้ยน +
    idempotency — ดู `docs/reference/testing.md`)

## Deployment

`.github/workflows/deploy.yml` รัน 2 แบบตาม event:

| event | job `test` (lint + typecheck + vitest) | deploy jobs |
|---|---|---|
| **PR → main** | รัน | **ไม่รัน** (guard `if: github.event_name == 'push'`) |
| **push → main** | รัน | รันต่อเมื่อ `test` ผ่าน (`needs: test`) |

PR จึงเห็นผลตรวจก่อน merge โดยไม่แตะ production · **ถ้าเพิ่ม deploy job ใหม่
ต้องใส่ `if: github.event_name == 'push'` ด้วยเสมอ** ไม่งั้น PR จะ deploy ขึ้นจริง

deploy jobs (push → `main` เท่านั้น):
- **Hosting** (`deploy-hosting`)
- **Functions** (`deploy-functions`) — ไม่ต้องรัน `firebase deploy` เอง
- **Firestore Rules** (`deploy-firestore-rules`)
- **Storage Rules** (`deploy-storage-rules`)

**Biome ใน CI:** ใช้ `check:ci` (= `biome ci .`) ไม่ใช่ `check`/`lint`/`format`
เพราะพวกนั้นเป็น `--write` จะแก้ไฟล์ใน runner แล้วผ่านทั้งที่ควร fail

**มี biome 2 ชุด แยกกันโดยตั้งใจ — แก้ config ต้องดูให้ถูกตัว:**

| | root `biome.json` | `functions/biome.json` |
|---|---|---|
| ขอบเขต | ทั้ง repo **ยกเว้น** `dist` + `functions` | `functions/` ยกเว้น `lib` |
| indent | **space** (width 2) | **tab** |
| rules | recommended + ปิดบางตัว (`noExplicitAny`, `noArrayIndexKey`, `noNonNullAssertion`, a11y) | recommended ล้วน (**เข้มกว่า**) |
| รันด้วย | `npm run check:ci` | `npm run check:ci --prefix functions` |

job `test` รันทั้งคู่ · **ห้ามเอา `functions` ไปรวมใน root config** — จะ reformat
tab → space ทั้งโฟลเดอร์และทำให้ rules หลวมลงโดยไม่จำเป็น

ผู้พัฒนาทำงานผ่าน Claude Code on the web ทั้งหมด — **ไม่มี local clone**, file ทุกอย่างอยู่บน GitHub และ container ของ session นี้เท่านั้น ดังนั้นทำ deploy ด้วยมือไม่ได้ และไม่ต้องบอก user ให้รันคำสั่งบนเครื่องตัวเอง

- **LINE config:** Firestore `config/secrets` document (`LINE_CHANNEL_ACCESS_TOKEN`, `ADMIN_LINE_USER_ID`, `ANTHROPIC_API_KEY`, ฯลฯ)
- **URL:** https://petchmukda-bot.web.app

**Branch hygiene:** repo เปิด **"Automatically delete head branches"** (Settings → General) — merge PR เสร็จ GitHub ลบ head branch ให้อัตโนมัติ (restore ได้จากหน้า PR) · ไม่ต้องล้าง branch ด้วยมือ

### Daily Summary (07:30)

Cloud Functions `sendDailySummary` ส่ง flex สรุปประจำวันเข้ากลุ่ม LINE ที่ **admin ตั้งเองได้** ที่ `/admin → LINE BOT → การแจ้งเตือน → "กลุ่มที่รับสรุปเช้า"` (เก็บที่ `config/notifications.dailySummaryGroups` · ต่อกลุ่มตั้งได้: ชื่อ · Google Calendar ID · คนหยุดวันนี้ · เคล็ดลับ AI · รูปแนบ) — ยังไม่เคยตั้ง → ใช้ค่าเดิม `DAILY_SUMMARY_GROUPS` (`functions/src/dailySummary/config.ts`) แล้ว **seed ลง Firestore ให้ครั้งแรก** (`resolveDailySummaryGroups` ใน `dailySummary/groups.ts` · ปุ่ม "โหลดกลุ่มเริ่มต้นจากระบบ" เรียก callable `seedDailySummaryGroupsNow` ให้ทันที) · array ว่าง = ตั้งใจไม่ส่ง — มี 3 section ในกล่องเดียว:
1. **📋 ภารกิจวันนี้** — ดึงจาก Google Calendar (3 calendars แยกตามกลุ่ม) · **ขนาดตัวหนังสือเท่าส่วนคนหยุด** (หัวข้อ `lg` · ชื่องาน `xl` bold · เวลา/รายละเอียด `sm`) — 2 ส่วนหลักต้องอ่านง่ายเท่ากัน
2. **👥 พนักงานหยุดวันนี้** — เฉพาะกลุ่มที่ `includeLeaves: true` (we r mukda) · render เป็น **การ์ดแยกคน 2 คอลัมน์** (ชื่อ `xl` bold ด้านบน · ประเภทลา `sm` ด้านล่าง · แถวสุดท้ายไม่เต็มเติมช่องว่างให้การ์ดกว้างเท่ากัน) ไม่บอกวันที่ · **ตัวหนังสือใหญ่กว่าส่วนอื่นในกล่องโดยตั้งใจ** (หัวข้อ `lg` · ชื่อ `xl`) — คนหยุดคือสิ่งที่ทีมต้องเห็นก่อนเพื่อวางคนหน้าร้าน
3. **💡 เคล็ดลับมืออาชีพ** — Claude API (เฉพาะ `sendAiTip: true`) + dedup ด้วย `recentTips` collection (30 ล่าสุด)

**Setup ที่ต้องทำครั้งเดียวต่อ Firebase project:**
1. Share Google Calendars ทั้ง 3 ใบกับ `petchmukda-bot@appspot.gserviceaccount.com` (permission: "See all event details")
2. Enable **Google Calendar API** ใน GCP Console: https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=petchmukda-bot
3. เพิ่ม `ANTHROPIC_API_KEY` ใน Firestore `config/secrets`

**Manual test:** พิมพ์ `ทดสอบแจ้งเตือน` ใน LINE 1:1 chat — bot push ตัวอย่างมาให้ admin ดู (เรียก Claude API จริง + เห็นทุก section)

**รูปแนบ (scheduled image):** admin อัปโหลดรูป + ตั้งวันส่งใน `/admin → LINE BOT → รูปแนบสรุปเช้า` → `sendDailySummary` แนบรูปเข้าข้อความของกลุ่ม **we r mukda** (`sendScheduledImage: true`) ในวันนั้น · collection `dailySummaryImages/{id}` (`date` + `imageUrl` + `sentAt`) · **ส่งครั้งเดียว** (เลือก `sentAt == null` แล้ว stamp หลังส่ง) · สูงสุด 4 รูป/วัน (LINE push limit 5) · เสาร์ปกติร้านปิด → ไม่ส่ง · **auto-cleanup:** `cleanupSummaryImages` (scheduled 04:00 ทุกวัน) ลบรูป (doc + Storage) ที่ `date < วันนี้` — รูปที่ส่งแล้วถูกลบวันถัดไป · ดู `functions/src/dailySummary/scheduledImages.ts` + `cleanupSummaryImages.ts` + `src/firebase/dailySummaryImages.ts`

**Idempotency:** `dailySummarySent/{ymd}` claim ผ่าน transaction — กัน Cloud Scheduler ยิงซ้ำส่งสแปม

### "มีคนลาเพิ่ม" (08:30 + 09:30) — ตามคนที่กดลาหลังสรุปเช้า

`sendLateLeaveNotice` + `sendLateLeaveNotice0930` (`functions/src/dailySummary/sendLateLeaveNotice.ts`) — สรุปเช้าถ่ายภาพคนหยุด ณ 07:30 ใครกดลาหลังจากนั้น**ไม่โผล่ในกล่องเช้าเลย** ทีมเลยไม่รู้ว่าวันนี้ขาดคนเพิ่ม → รอบตาม 08:30 และ 09:30 แจ้งเฉพาะ **"คนที่ตกหล่น"** ไม่ใช่ส่งซ้ำทั้งหมด

**แต่ละรอบนับต่อจากรอบก่อนหน้า ไม่ใช่จากสรุปเช้าเสมอ** — นี่คือหัวใจ ถ้ารอบ 09:30 ไปใช้ cutoff ของสรุปเช้าจะประกาศชื่อที่รอบ 08:30 แจ้งไปแล้วซ้ำอีก · `resolveRoundCutoffMs(ymd, docs[])` รับ docs เรียงใหม่→เก่าแล้วเอาตัวแรกที่มีเวลาจริง:

| รอบ | toggle | doc ที่ claim | สาย cutoff |
|---|---|---|---|
| 08:30 | `lateLeaveNoticeEnabled` | `lateLeaveNoticeSent/{ymd}` | สรุปเช้า → 07:30 |
| 09:30 | `lateLeaveNotice0930Enabled` | `lateLeaveNotice0930Sent/{ymd}` | รอบ 08:30 → สรุปเช้า → 07:30 |

รอบที่ไม่ได้ส่ง (ไม่มีใครตกหล่น / ปิด toggle) **จะไม่สร้าง doc** → รอบถัดไป fallback ไปใช้ของรอบเก่ากว่าเอง ซึ่งถูกต้องเพราะคนช่วงนั้นยังไม่เคยถูกประกาศ · ไม่มี doc สักตัว (ปิด toggle สรุปเช้า) → **07:30 เสมอ แม้เป็นรอบ 09:30** (ใช้ 08:30 จะทำให้คนที่กดลาช่วง 07:30-08:30 หายเงียบ) · **ปิด 08:30 เปิดแต่ 09:30 → รอบ 09:30 กวาดคนที่กดลาหลัง 07:30 มาทั้งหมดรวดเดียว**

**นับเฉพาะรอบที่ "ประกาศออกไปจริง"** (`roundWasAnnounced`) — claim เกิด**ก่อน**ยิง push เสมอ (กัน scheduler ยิงซ้ำ) ดังนั้น doc มี `claimedAt` ตั้งแต่ก่อนรู้ผล · ถ้ารอบนั้นส่งไม่ออก (token เสีย/LINE ล่ม/ทุกกลุ่ม fail) แล้วรอบถัดไปยังนับว่า "ประกาศแล้ว" คนที่ควรถูกแจ้งจะ**หายเงียบทั้งวันทั้งที่ไม่เคยมีข้อความออกไปสักครั้ง** → เกณฑ์คือต้องมีอย่างน้อย 1 กลุ่มที่ `sent === true` (doc เก่าที่ไม่มี `results` แต่มี `sentAt` + ไม่มี `error` → นับว่าส่งแล้ว · migrate-on-read)

**เพิ่มรอบใหม่:** ประกาศ `LateLeaveRound` ตัวใหม่ (ใส่ `prevCollections` ครบทุกรอบก่อนหน้า เรียงใหม่→เก่า) + export `onSchedule` + เพิ่ม toggle ใน `isNotificationEnabled` (functions) และ `NotificationSettings` (frontend) + แถวใน `LineBotNotificationsPanel`

- **ไม่มีใครตกหล่น = ไม่ส่งเลย** (เงียบ · ไม่มีกล่อง "ไม่มีคนลาเพิ่ม" มารบกวนทุกเช้า)
- flex สั้น **ตัวหนังสือใหญ่** (ชื่อ `xxl`) — ไม่มีภารกิจ ไม่มีเคล็ดลับ AI · ต่างจากกล่องเช้าโดยตั้งใจเพราะมันแทรกกลางวันทำงาน
- **"ตกหล่น"** = `leave.createdAt` (epoch ms · เขียนตอน `addLeave`) **>** cutoff · cutoff = `dailySummarySent/{ymd}.claimedAt` (เวลาที่สรุปเช้าเริ่มทำงาน) · ไม่มี doc (เสาร์/ปิด toggle) → 07:30 ของวันนั้น · ใบลาเก่าที่**ไม่มี `createdAt` ถือว่าไม่ใช่ของใหม่** (ไม่งั้นสแปมชื่อเดิมทุกวันตลอดช่วงที่คนนั้นลายาว)
- ยึด `claimedAt` ไม่ใช่ `sentAt` — claim เกิดก่อนอ่าน leaves จึงอาจแจ้งซ้ำเล็กน้อย ซึ่งดีกว่าคนหายเงียบ
- ปลายทาง = กลุ่มที่เปิด `includeLeaves` (กลุ่มเดียวกับที่เห็นคนหยุดในกล่องเช้า) · เสาร์ปกติข้าม (กฎเดียวกัน) · แต่ละรอบเปิด-ปิดแยกกันได้
- **Idempotency:** `{sentCollection}/{ymd}` claim ผ่าน transaction แยกต่อรอบ
- **Manual test:** พิมพ์ `ทดสอบคนลาเพิ่ม` ใน LINE 1:1 — ไม่มีคนตกหล่นจริงจะใช้ข้อมูลตัวอย่างแล้วบอกให้รู้

## Reference Docs

- **`docs/reference.md`** — สารบัญ + สถาปัตยกรรมกองกลาง (Pool): single source of truth, privacy phase 1/2 (เริ่มที่นี่)
- `docs/reference/business-rules.md` — สูตรเงินเดือน, กองกลาง (Pool), วันลา, ราคาทอง 96.5%, สูตรค่าเปลี่ยน
- `docs/reference/firebase-collections.md` — Firestore schema (รวม `/config/goldPrice`) + security rules
- `docs/reference/line-integration.md` — LINE Bot commands, webhook, auth
- `docs/reference/ui-components.md` — Component tree + shared components + Knowledge view
- `docs/reference/knowledge-content.md` — เนื้อหา "ความรู้ต่างๆ": สารบัญ 29 sections + block types + tone + วิธีแก้/เพิ่ม (อ่านก่อนแตะ `src/content/knowledge/`)
- `docs/reference/testing.md` — กลยุทธ์เทสต์ + invariants (เงินไม่เพี้ยน) + idempotency (อ่านก่อนแตะ logic ใน `src/utils/`)
- `docs/reference/troubleshooting.md` — runbook เมื่อเจออาการผิดปกติ · `docs/reference/glossary.md` — คำไทย (UI) ↔ identifier ใน code

**คู่มือในแอป (`ManualModal`)** = เอกสารสำหรับ *พนักงาน* — แก้กฎที่กระทบผู้ใช้ (ลา/ค่าคอม/เบิก/ปิดรอบ/หน้าที่) ต้องอัปเดตแท็บที่เกี่ยวข้องด้วย ไม่ใช่แค่ `docs/`
