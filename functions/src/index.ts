/**
 * Firebase Cloud Functions — ห้างเพชรทองมุกดา ระบบพนักงาน
 * Barrel file: re-exports all functions so Firebase discovers them.
 */

import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

initializeApp();
// Default SA (compute) สำหรับ function ทั่วไป — auth.createCustomToken ใช้
// signBlob ได้กับ default SA. ส่วน function ที่ต้องใช้ Google Calendar
// (sendDailySummary, lineWebhook) override เป็น appspot SA แยกเฉพาะตัว
// เพราะ user แชร์ calendar ให้ appspot SA ไว้แล้ว — กัน 1 ทาง break อีกทาง
setGlobalOptions({ region: "asia-southeast1" });

export { cleanupOldAdvances } from "./advance/cleanupOldAdvances.js";
// Advance requests
export { notifyAdvanceRequest } from "./advance/notifyRequest.js";
export { processAdvanceNotifications } from "./advance/processAdvanceNotifications.js";
export { retryAdvanceAdminNotify } from "./advance/retryAdminNotify.js";
// Employee loans — แจ้งพนักงานเมื่อ admin สร้างเงินกู้ใหม่ (+ สลิปโอน)
export { processLoanNotifications } from "./loan/processLoanNotifications.js";
// Firestore triggers are not exported because this project's Firestore
// database is in asia-southeast3, which is not currently supported by
// Cloud Functions/Eventarc.

// Authentication
export { bootstrapAdmin } from "./auth/bootstrapAdmin.js";
export { devAuth } from "./auth/devAuth.js";
export { lineAuth } from "./auth/lineAuth.js";
// OAuth state token issuer — server-side CSRF defense (pair กับ lineAuth)
export { prepareLineLogin } from "./auth/prepareLineLogin.js";
// กวาด admin claim ค้าง (ย้ายออกจาก login path ของ lineAuth · ทุกวัน 04:30)
export { revokeStaleAdminClaimsScheduled } from "./auth/revokeStaleAdminClaims.js";
export { seedLineConfigFromEnv } from "./auth/seedLineConfigFromEnv.js";
export { setAdmin } from "./auth/setAdmin.js";
// Backup
export {
	backupFirestoreScheduled,
	triggerFirestoreBackupNow,
} from "./backup/backupToGitHub.js";
// BSS Auto Clicker — เครื่องร้านถามคิวคำสั่งที่ admin สั่งผ่าน LINE (รีโมต/สั่ง/หยุดคลิก)
export { clickerApi } from "./clicker/api.js";
// ลบรูปแนบสรุปเช้าที่พ้นวันส่งแล้ว (Firestore doc + Storage) — 04:00 ทุกวัน
export { cleanupSummaryImages } from "./dailySummary/cleanupSummaryImages.js";
export { seedDailySummaryGroupsNow } from "./dailySummary/groups.js";
// Daily summary — ภารกิจ + คนหยุด + เคล็ดลับ → ส่งเข้า LINE 07:30 ทุกวัน
// (manual test: Cloud Scheduler "Force run" หรือ LINE command "ทดสอบแจ้งเตือน")
export { sendDailySummary } from "./dailySummary/sendDailySummary.js";
export {
	sendLateLeaveNotice,
	sendLateLeaveNotice0930,
} from "./dailySummary/sendLateLeaveNotice.js";
// Duty assignments — server-side compute เพื่อ sync admin/พนักงาน
// (ฝั่งพนักงานอ่าน employees/leaves ของคนอื่นไม่ได้ → compute ไม่ครบ)
// callable: trigger หลัง CRUD · scheduled: refresh ตอนวันเปลี่ยน
export {
	recomputeDutyAssignments,
	recomputeDutyAssignmentsDaily,
} from "./duty/recompute.js";
// Gold price — ดึงจาก Gold Traders Association API (สมาคมค้าทองคำ)
// scheduled ทุก 15 นาที + manual trigger จากปุ่มใน admin panel
export {
	fetchGoldPriceNow,
	fetchGoldPriceScheduled,
} from "./goldPrice/fetchGoldPrice.js";
// LINE webhook
export { lineWebhook } from "./line/webhook.js";
// Maintenance
export { cleanupOldSlips } from "./maintenance/cleanupOldSlips.js";
export { cleanupOldTips } from "./maintenance/cleanupOldTips.js";
export { wipeEmployeeData } from "./maintenance/wipeEmployeeData.js";
// One-time start-fresh utility (admin-only callable · ลบข้อมูลพนักงาน +
// transactional data ก่อนเริ่มใช้จริง · เก็บ config/roles/duties ไว้)
export { wipeTestData } from "./maintenance/wipeTestData.js";
// Per-employee wipe (admin only) — ลบข้อมูลของพนักงานเฉพาะคน ไม่ใช่ทั้งระบบ
// แบบทดสอบ — ลบชุดข้อสอบ (เช็คก่อนว่าไม่มีใบสอบอ้างถึง) + AI ช่วยตรวจ
export { deleteQuizSet } from "./quiz/deleteQuizSet.js";
export { gradeQuizWithAI } from "./quiz/gradeQuizWithAI.js";
// ทำข้อสอบผ่าน QR โดยไม่ต้อง login — เขียนใบสอบผ่าน Admin SDK ทั้งหมด
export {
	quizGuestInfo,
	quizGuestJoin,
	quizGuestSync,
} from "./quiz/guestExam.js";
