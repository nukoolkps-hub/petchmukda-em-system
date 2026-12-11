/**
 * handleClickerRequest — endpoint ให้แอป BSS Auto Clicker บนเครื่องร้านถามคิวคำสั่ง
 *
 * POST /api/clicker (Hosting rewrite → `lineWebhook` ซึ่ง route มาที่นี่)
 * ไม่แยกเป็น function ของตัวเอง: HTTPS function ตัวใหม่ต้องตั้ง IAM ให้เป็น public
 * ซึ่ง service account ของ CI ไม่มีสิทธิ์ (deploy ล้มทั้งชุด) · header `x-clicker-key` ต้องตรงกับ
 * `CLICKER_SECRET` ใน Firestore `config/secrets` · ยังไม่ตั้ง = ปิดทั้ง endpoint
 *
 * body.op:
 *   - "poll"   → คืนคำสั่งถัดไป (claim เป็น running ใน transaction) หรือ null
 *   - "state"  → เครื่องร้านส่งรายชื่อ routine + ตัวที่กำลังทำ (ส่งเฉพาะตอนเปลี่ยน)
 *   - "result" → ผลของคำสั่ง → push LINE ให้คนสั่ง
 *
 * collection ทั้งสองเขียนผ่าน Admin SDK เท่านั้น — firestore.rules ปิด client
 */

import { createHash, timingSafeEqual } from "node:crypto";
import type { Request } from "firebase-functions/v2/https";
import { getAppFirestore, getLineConfig } from "../helpers/config.js";
import { pushLineMessage } from "../helpers/line.js";
import {
	CLICKER_AGENT_DOC,
	CLICKER_COMMANDS,
	CLICKER_SEEN_WRITE_MS,
	type ClickerCommand,
	isCommandExpired,
	isFinalStatus,
	resultMessage,
	sanitizeResult,
	sanitizeRoutines,
	sanitizeRunning,
} from "./shared.js";

// แต่ละ warm instance stamp seenAt อย่างมากทุก 5 นาที (ไม่ใช่ทุก poll · กัน write churn)
let lastSeenWriteAt = 0;

function keyMatches(given: string | undefined, secret: string): boolean {
	if (!given) return false;
	// hash ก่อนเทียบ → ความยาวเท่ากันเสมอ timingSafeEqual ไม่ throw
	const a = createHash("sha256").update(given).digest();
	const b = createHash("sha256").update(secret).digest();
	return timingSafeEqual(a, b);
}

async function notify(
	token: string | undefined,
	cmd: ClickerCommand,
): Promise<void> {
	if (!token || !cmd.lineUserId) return;
	try {
		await pushLineMessage(token, cmd.lineUserId, {
			type: "text",
			text: resultMessage(cmd),
		});
	} catch (err) {
		console.error("[clicker] LINE push failed:", err);
	}
}

type HttpResponse = Parameters<
	Parameters<typeof import("firebase-functions/v2/https").onRequest>[0]
>[1];

/** request นี้มาจากเครื่องร้าน (ไม่ใช่ LINE) — LINE ไม่เคยส่ง header นี้ */
export function isClickerRequest(request: Request): boolean {
	return (
		request.path === "/api/clicker" || Boolean(request.get("x-clicker-key"))
	);
}

export async function handleClickerRequest(
	request: Request,
	res: HttpResponse,
): Promise<void> {
	if (request.method !== "POST") {
		res.status(405).json({ ok: false, error: "method" });
		return;
	}
	try {
		const config = await getLineConfig();
		const secret = (config as Record<string, unknown>).CLICKER_SECRET;
		if (typeof secret !== "string" || secret.length < 16) {
			res.status(503).json({ ok: false, error: "not configured" });
			return;
		}
		if (!keyMatches(request.get("x-clicker-key"), secret)) {
			res.status(401).json({ ok: false, error: "bad key" });
			return;
		}

		const db = getAppFirestore();
		const body = (request.body ?? {}) as Record<string, unknown>;
		const now = Date.now();

		if (now - lastSeenWriteAt > CLICKER_SEEN_WRITE_MS) {
			lastSeenWriteAt = now;
			await db.doc(CLICKER_AGENT_DOC).set({ seenAt: now }, { merge: true });
		}

		if (body.op === "state") {
			await db.doc(CLICKER_AGENT_DOC).set(
				{
					routines: sanitizeRoutines(body.routines),
					running: sanitizeRunning(body.running),
					updatedAt: now,
					seenAt: now,
				},
				{ merge: true },
			);
			res.json({ ok: true, serverNow: now });
			return;
		}

		if (body.op === "result") {
			const id = typeof body.id === "string" ? body.id : "";
			if (!id || !isFinalStatus(body.status)) {
				res.status(400).json({ ok: false, error: "bad result" });
				return;
			}
			const ref = db.collection(CLICKER_COMMANDS).doc(id);
			const updated = await db.runTransaction(async (tx) => {
				const snap = await tx.get(ref);
				const cmd = snap.data() as ClickerCommand | undefined;
				if (!cmd || cmd.status !== "running") return null;
				const next: ClickerCommand = {
					...cmd,
					status: body.status as ClickerCommand["status"],
					result: sanitizeResult(body.result),
					doneAt: now,
				};
				tx.update(ref, {
					status: next.status,
					result: next.result,
					doneAt: now,
				});
				return next;
			});
			if (updated) await notify(config.LINE_CHANNEL_ACCESS_TOKEN, updated);
			res.json({ ok: true, serverNow: now });
			return;
		}

		if (body.op === "poll") {
			// where อย่างเดียว (ไม่ orderBy) → ไม่ต้องมี composite index · คิวสั้นเสมอ เรียงใน memory
			const pending = await db
				.collection(CLICKER_COMMANDS)
				.where("status", "==", "pending")
				.get();
			const docs = pending.docs.sort(
				(a, b) =>
					(Number(a.get("createdAt")) || 0) - (Number(b.get("createdAt")) || 0),
			);
			let picked: (ClickerCommand & { id: string }) | null = null;
			for (const d of docs) {
				const result = await db.runTransaction(async (tx) => {
					const snap = await tx.get(d.ref);
					const cmd = snap.data() as ClickerCommand | undefined;
					if (!cmd || cmd.status !== "pending") return null;
					if (isCommandExpired(Number(cmd.createdAt) || 0, now)) {
						tx.update(d.ref, {
							status: "expired",
							result: "เครื่องร้านไม่ได้รับภายใน 2 นาที — ไม่ทำ",
							doneAt: now,
						});
						return {
							expired: {
								...cmd,
								status: "expired" as const,
								result: "เครื่องร้านไม่ได้รับภายใน 2 นาที — ไม่ทำ",
							},
						};
					}
					if (picked) return null;
					tx.update(d.ref, { status: "running", claimedAt: now });
					return { claimed: { ...cmd, id: d.id } };
				});
				if (result?.expired)
					await notify(config.LINE_CHANNEL_ACCESS_TOKEN, result.expired);
				if (result?.claimed) picked = result.claimed;
			}
			res.json({
				ok: true,
				serverNow: now,
				cmd: picked
					? {
							id: picked.id,
							action: picked.action,
							routineId: picked.routineId ?? null,
							routineName: picked.routineName,
						}
					: null,
			});
			return;
		}

		res.status(400).json({ ok: false, error: "unknown op" });
	} catch (err) {
		console.error("[clicker] error:", err);
		res.status(500).json({ ok: false, error: "server" });
	}
}
