# LINE Integration

## LINE Channels ที่ใช้

| Channel | ประเภท | ใช้ทำอะไร |
|---|---|---|
| Petchmukda Login | LINE Login | Login เข้าเว็บ |
| Zoe Lin (Bot) | Messaging API | Webhook + แจ้งเตือน |

## LINE Bot Commands

| Command | Scope | Description |
|---|---|---|
| `ไอดีฉัน` | แชทส่วนตัว | ดู LINE User ID ของตัวเอง |
| `ไอดีกลุ่ม` | กลุ่ม | ดู Group ID ของกลุ่ม |
| `คำสั่ง` | แชทส่วนตัว (admin) | แสดงคำสั่งทั้งหมด |
| `@บอท ไอดี @ผู้ใช้` | กลุ่ม (admin) | ดู LINE User ID ของคนที่แท็ก |
| `@บอท เชื่อมพนักงาน @พนักงาน` | กลุ่ม (admin) | ผูก LINE กับพนักงาน |
| `@บอท เชื่อมพนักงาน @พนักงาน ชื่อ` | กลุ่ม (admin) | ผูก LINE กับชื่อที่ระบุ |
| `รีโมต` | แชทส่วนตัว (admin) | การ์ดปุ่ม routine ของ BSS Auto Clicker + สถานะเครื่องร้าน |
| `สั่ง <ชื่อ routine>` | แชทส่วนตัว (admin) | ส่ง routine เข้าคิวให้เครื่องร้าน · ผล push กลับเมื่อเสร็จ |
| `หยุดคลิก` | แชทส่วนตัว (admin) | สั่งหยุดฉุกเฉิน |
| `ดูBSS` | แชทส่วนตัว (admin) | รายชื่อหน้าต่าง BSS ที่เปิดอยู่บนเครื่องร้าน |
| `ปิดBSS` | แชทส่วนตัว (admin) | ไล่ปิด BSS ทีละหน้าต่าง (WM_CLOSE เหมือนกด X · เจอกล่องถามยืนยัน = หยุดรายงาน ไม่ตอบให้ · สูงสุด 10 รอบ) |

Source: `functions/src/line/commands/`

## Command Architecture

```
functions/src/line/
├── webhook.ts              ← HTTPS endpoint, verify signature
├── core/
│   ├── types.ts            ← LineCommand interface, parse result types
│   ├── dispatcher.ts       ← Match text → command → handle
│   ├── reply.ts            ← Reply/push helpers
│   ├── message.ts          ← Mention parsing utilities
│   └── admin.ts            ← Admin authorization check
└── commands/
    ├── myId.ts             ← ไอดีฉัน
    ├── groupId.ts          ← ไอดีกลุ่ม
    ├── id.ts               ← ไอดี @ผู้ใช้
    ├── help.ts             ← คำสั่ง
    └── setupEmployee.ts    ← เชื่อมพนักงาน
```

### Adding a New Command

1. สร้างไฟล์ใน `functions/src/line/commands/`
2. Implement `LineCommand<TPayload>` interface: `name`, `parse()`, `handle()`
3. Register ใน `functions/src/line/core/dispatcher.ts`
4. Deploy: `firebase deploy --only functions`

## Cloud Functions

| Function | Trigger | Description |
|---|---|---|
| `lineWebhook` | HTTPS | รับ webhook จาก LINE |
| `lineWebhook` (path `/api/clicker`) | HTTPS | แอป BSS Auto Clicker บนเครื่องร้านถามคิวคำสั่ง/ส่งผล (header `x-clicker-key` = `CLICKER_SECRET`) |
| `lineAuth` | Callable | LINE Login → Firebase custom token |
| `devAuth` | Callable | Dev login (emulator only) |
| `setAdmin` | Callable | ตั้ง admin claim |
| `bootstrapAdmin` | Callable | Bootstrap admin คนแรก |
| `seedLineConfigFromEnv` | Callable | Seed LINE config (emulator only) |
| `notifyAdvanceRequest` | Callable | แจ้ง admin คำขอเบิกเงิน |
| `processAdvanceNotifications` | Scheduled (every minute) | ส่ง LINE notification approve/reject (+ รูปสลิป) |
| `processLoanNotifications` | Scheduled (every minute) | แจ้งพนักงานเมื่อ admin สร้างเงินกู้ใหม่ / กู้เพิ่มเข้าก้อนเดิม (+ รูปสลิป) |
| `onLeaveCreated` | Firestore trigger | อัพเดท leave stats |
| `onAdvanceCreated` | Firestore trigger | แจ้ง admin advance ใหม่ |
| `monthlyPayrollSummary` | Scheduled (28th, 23:00) | สรุปเงินเดือนรายเดือน |
| `cleanupOldAdvances` | Scheduled (1st, 02:00) | ลบ advances เก่า > 6 เดือน |
| `backupFirestoreScheduled` | Scheduled (Sun 03:00) | สำรอง Firestore → GitHub (ดู "สำรองข้อมูล + ล้างข้อมูล") |
| `triggerFirestoreBackupNow` | Callable (admin) | สำรอง Firestore → GitHub แบบ manual |
| `wipeTestData` | Callable (admin) | ล้างข้อมูลทั้งระบบ (start-fresh · confirm `"ล้างข้อมูล"`) |
| `wipeEmployeeData` | Callable (admin) | ล้างข้อมูลพนักงานรายคน (confirm `"ล้างข้อมูล"`) |

## Notification toggles (`config/notifications`)

Admin เปิด/ปิด notification รายประเภทผ่าน `/admin?section=line-notifications`
· เก็บใน `config/notifications` doc · default semantic: missing field /
`true` = enabled (backward compat) · เฉพาะ `=== false` ที่ถือว่า disabled

| Field | Default | ผล |
|---|---|---|
| `dailySummaryEnabled` | true | สรุปประจำวัน 07:30 push เข้ากลุ่มที่ตั้งไว้ใน `dailySummaryGroups` (เสาร์ปกติข้าม) |
| `advanceRequestEnabled` | true | แจ้ง ADMIN เมื่อพนักงานยื่นเบิก (+ clipboard เลขบัญชี) |
| `advanceApprovalEnabled` | true | แจ้งพนักงานเมื่อ approve/reject (+ รูปสลิป) |
| `loanCreatedEnabled` | true | แจ้งพนักงานเมื่อ admin สร้างเงินกู้ใหม่ / กู้เพิ่ม (+ รูปสลิป) |
| `lateLeaveNoticeEnabled` | true | "มีคนลาเพิ่ม" 08:30 — ตามแจ้งเฉพาะคนที่กดลาหลังสรุปเช้า (ไม่มีใคร = ไม่ส่ง) |
| `lateLeaveNotice0930Enabled` | true | "มีคนลาเพิ่ม" 09:30 — รอบตามอีกครั้ง นับต่อจากรอบ 08:30 (ไม่ประกาศชื่อเดิมซ้ำ) |
| `dailySummaryGroups` | (ไม่มี) | **array กลุ่มปลายทางของสรุปเช้า** — ADMIN ตั้งเองในหน้าเดียวกัน (ดูหัวข้อถัดไป) |

### กลุ่มปลายทางของสรุปเช้า (`dailySummaryGroups`)

เดิม hardcode ที่ `DAILY_SUMMARY_GROUPS` (`functions/src/dailySummary/config.ts`) —
เปลี่ยนกลุ่มทีต้องแก้โค้ด + deploy · ตอนนี้ ADMIN เพิ่ม/ลบ/ตั้งค่าเองได้ที่
`/admin → LINE BOT → การแจ้งเตือน → "กลุ่มที่รับสรุปเช้า"`

```ts
{ lineTargetId: "C…"   // C=กลุ่ม · R=ห้อง · U=1:1 + hex 32 ตัว (คีย์หลัก ห้ามซ้ำ)
  name: "we r mukda"   // ชื่อไว้จำ (โชว์ใน UI + log)
  calendarId?: string  // Google Calendar ของ "ภารกิจวันนี้" · ว่าง = ไม่ดึงปฏิทิน
  includeLeaves?: boolean      // รวม "พนักงานหยุดวันนี้"
  sendAiTip?: boolean          // "เคล็ดลับมืออาชีพ" (Claude API)
  sendScheduledImage?: boolean // แนบรูปที่ตั้งวันไว้ (dailySummaryImages)
}
```

**ลำดับที่ server ใช้** (`resolveDailySummaryGroups` · `dailySummary/groups.ts`):
1. field เป็น array → ใช้ค่านั้น (**array ว่าง = ตั้งใจไม่ส่ง**)
2. ไม่มี field เลย → ใช้ `DAILY_SUMMARY_GROUPS` เดิม **แล้ว seed ลง Firestore ให้
   ครั้งเดียว** → รอบถัดไป ADMIN เห็นกลุ่มจริงในหน้า UI แล้วแก้ต่อได้ ·
   ไม่อยากรอถึงรอบถัดไป → กดปุ่ม **"โหลดกลุ่มเริ่มต้นจากระบบ"** ในการ์ด
   (callable `seedDailySummaryGroupsNow` · admin only · idempotent — มีอยู่แล้วไม่ทับ)
3. อ่าน Firestore ไม่ได้ → fallback ค่าเดิมในโค้ด (ไม่เงียบหาย)

**ค่าที่ไม่ถูกต้องถูกตัดทิ้งทั้ง 2 ฝั่ง** — ID ผิดรูปแบบ / ซ้ำ (ไม่งั้นกลุ่มเดียวได้ 2 ข้อความ) ·
UI: `normalizeDailySummaryGroups` (`src/utils/dailySummaryGroups.ts` · มีเทสต์) ·
server: `fromStored` ใน `groups.ts` · ⚠️ regex ต้องตรงกัน 2 ฝั่ง

**หา Group ID:** เชิญบอทเข้ากลุ่ม → พิมพ์ `ไอดีกลุ่ม` ในกลุ่มนั้น

### เมื่อ LINE ส่งไม่สำเร็จ — ห้ามเงียบ

LINE เป็นช่องที่อาจล้มได้ (token หมดอายุ/config ผิด) — ต้องแจ้งให้คนรู้ ไม่ใช่กลืน error:

- **คำขอเบิกใหม่ (`notifyAdvanceRequest`):** frontend `await` ผลการส่ง (เลิก
  fire-and-forget) → ถ้าส่งไม่สำเร็จ **พนักงาน**เห็น toast ตามจริง · ฝั่ง server ถ้า
  `pushLineMessage` แจ้ง admin ล้มเหลว เขียนธง `lineNotifyFailed` ลง advance doc →
  **admin** เห็น badge "LINE แจ้งเตือนแอดมินไม่สำเร็จ" ใน AdminAdvancePanel (เพราะ
  LINE คือช่องที่พัง แจ้งทาง LINE ไม่ได้) · แยก `{skipped}`/`{ok}` (admin ปิด toggle/
  ไม่มี config) ออกจาก fail จริง — ไม่ถือเป็น error
- **ป้ายบอกสาเหตุเป็นไทย** — `diagnoseLineNotifyError` (`src/utils/lineNotifyError.ts` · มีเทสต์)
  แปล `lineNotifyError` (`LINE push failed: <status> <body>`) → Token เสีย (401) / โควต้าเดือนหมด
  (429 monthly limit) / ส่งถี่ (429) / ID แอดมินผิด (400 `'to'`) / LINE ขัดข้อง (5xx · network) ·
  UI: `AdvanceLineNotifyBadge`
- **ปุ่ม "ส่งแจ้งเตือนอีกครั้ง"** → callable `retryAdvanceAdminNotify` (admin) อ่านคำขอจาก advance doc
  (ไม่เชื่อ payload) ส่ง flex เดิมซ้ำ · สำเร็จ = ล้างธง ป้ายหายเอง · flex + การติดธงอยู่ที่
  `functions/src/advance/adminNotify.ts` ที่เดียว (ใช้ทั้งตอนยื่นและตอนส่งซ้ำ)
- **แอดมินหลายคน:** `ADMIN_LINE_USER_ID` คั่น `,`/ช่องว่างได้ → `parseAdminLineUserIds` + push
  แยกทีละคน (`pushLineMessageToAll`) · **ห้ามส่งค่าทั้งช่องเป็น `to`** (LINE ตอบ 400 → แจ้งล้มทุกใบ)
- หลักการ: ผลการส่ง LINE ที่ fail ต้อง surface ขึ้น UI เสมอ (toast หรือ badge)

## LINE Login Flow (Detail)

```
1. Frontend: startLineLogin() → redirect to LINE authorize URL
   - client_id = LINE_LOGIN_CHANNEL_ID
   - redirect_uri = https://petchmukda-bot.web.app/callback
   - scope = profile openid

2. LINE redirects back: /callback?code=xxx&state=yyy

3. AuthContext detects ?code= → calls completeLineLogin()
   - Calls Cloud Function lineAuth({ code, redirectUri })

4. lineAuth Cloud Function:
   - Exchange code → LINE access_token
   - Get LINE profile (userId, displayName)
   - Check ADMIN_LINE_USER_ID → set admin claim if match
   - Check employees collection → verify provisioned
   - Create Firebase custom token

5. Frontend: signInWithCustomToken(customToken) → signed in
```

## Webhook URL

```
https://petchmukda-bot.web.app/webhook
```

Routed via Firebase Hosting rewrite → Cloud Function `lineWebhook` (asia-southeast1)

## รีโมต BSS Auto Clicker (`functions/src/clicker/` + `line/commands/clicker.ts`)

แอป BSS Auto Clicker (Claude Artifact ติดตั้งบน Windows เครื่องร้าน) **ถามคิว** (poll ~8 วิ) ที่ `POST https://petchmukda-bot.web.app/api/clicker` (Hosting rewrite → `lineWebhook` → `handleClickerRequest` · ไม่แยก function เพราะ HTTPS function ใหม่ต้องตั้ง IAM public ซึ่ง SA ของ CI ไม่มีสิทธิ์) — LINE/server ไม่ต้องเข้าถึงเครื่องร้านเลย (ไม่เปิด port)

```
admin พิมพ์ "สั่ง Open Stock" (แชทส่วนตัว) → lineWebhook → clickerCommands/{id} status=pending
เครื่องร้าน op=poll → handleClickerRequest claim (transaction) → running → รัน routine
เครื่องร้าน op=result → done/error/rejected → push LINE ให้ lineUserId ที่สั่ง
```

- **ตั้งครั้งเดียว:** เพิ่ม `CLICKER_SECRET` (สุ่ม ≥ 16 ตัว) ใน Firestore `config/secrets` · ใส่ค่าเดียวกันในแอปบนเครื่องร้าน · ยังไม่ตั้ง = endpoint ตอบ 503
- **กันพลาด:** คำสั่งค้างเกิน 2 นาที → `expired` (ไม่รันของเก่าตอนเปิดเครื่อง) · เครื่องรับทีละคำสั่ง (กำลังทำอยู่ → `rejected`) · admin + แชทส่วนตัวเท่านั้น (พิมพ์ในกลุ่มไม่มีผล)
- `action`: `run` · `stop` · `windows` (ดูหน้าต่าง) · `closebss` (ปิด BSS) — แอปบนเครื่องร้านเป็นคนทำจริง server แค่ส่งต่อ · ผลยาวได้ถึง 1,500 ตัว (รายชื่อหน้าต่าง)
- `clickerAgent/state` = รายชื่อ routine + ตัวที่กำลังทำ (เครื่องร้านส่งเฉพาะตอนเปลี่ยน) + `seenAt` (stamp ≤ ทุก 5 นาที · เกิน 6 นาที = แจ้งว่าเครื่องอาจปิด)
- ทั้งสอง collection ปิด client ใน `firestore.rules` — เขียนผ่าน Admin SDK เท่านั้น
