/**
 * BSS Auto Clicker — รีโมตผ่าน LINE (logic ล้วน · ไม่แตะ Firestore/LINE)
 *
 * เครื่องร้าน (แอป BSS Auto Clicker บน Windows) ถามคิวคำสั่งจาก `/api/clicker`
 * ทุกไม่กี่วินาที · admin สั่งผ่าน LINE → คำสั่งลง `clickerCommands`
 * → เครื่องร้านรับไปทำ → ส่งผลกลับ → bot push ผลให้คนสั่ง
 */

export const CLICKER_COMMANDS = "clickerCommands";
export const CLICKER_AGENT_DOC = "clickerAgent/state";

/** คำสั่งที่เครื่องร้านไม่รับภายในเวลานี้ = ไม่ทำแล้ว (กันรันของเก่าตอนเปิดเครื่อง) */
export const CLICKER_COMMAND_TTL_MS = 2 * 60_000;

/** เครื่องร้านถามคิวทุก ~8 วิ · server stamp `seenAt` ทุก 5 นาที → เกิน 6 นาที = น่าจะไม่ออนไลน์ */
export const CLICKER_SEEN_WRITE_MS = 5 * 60_000;
export const CLICKER_OFFLINE_AFTER_MS = 6 * 60_000;

/** run = routine · stop = หยุดฉุกเฉิน · windows = รายชื่อหน้าต่าง BSS · closebss = ไล่ปิด BSS ทีละหน้าต่าง */
export type ClickerAction = "run" | "stop" | "windows" | "closebss";

export const ACTION_LABEL: Record<ClickerAction, string> = {
	run: "",
	stop: "หยุดฉุกเฉิน",
	windows: "ดูหน้าต่าง BSS",
	closebss: "ปิด BSS",
};
export type ClickerStatus =
	| "pending"
	| "running"
	| "done"
	| "error"
	| "rejected"
	| "expired";

export interface ClickerRoutine {
	id: string;
	name: string;
	/** จำนวนขั้นที่เปิดใช้อยู่ */
	n: number;
}

export interface ClickerAgentState {
	routines: ClickerRoutine[];
	running: { id: string; name: string } | null;
	updatedAt?: number;
	seenAt?: number;
}

export interface ClickerCommand {
	action: ClickerAction;
	routineId?: string;
	routineName: string;
	status: ClickerStatus;
	createdAt: number;
	lineUserId: string;
	claimedAt?: number;
	doneAt?: number;
	result?: string;
}

const MAX_ROUTINES = 50;
const MAX_TEXT = 200;
// ผลจากเครื่องร้านอาจเป็นรายชื่อหน้าต่างหลายบรรทัด
const MAX_RESULT = 1500;

function cleanText(v: unknown, max = MAX_TEXT): string {
	return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** body จากเครื่องร้านเป็นข้อมูลที่เชื่อไม่ได้ — ตัดให้เหลือเฉพาะรูปที่คาดไว้ */
export function sanitizeRoutines(raw: unknown): ClickerRoutine[] {
	if (!Array.isArray(raw)) return [];
	const out: ClickerRoutine[] = [];
	for (const r of raw.slice(0, MAX_ROUTINES)) {
		if (!r || typeof r !== "object") continue;
		const o = r as Record<string, unknown>;
		const id = cleanText(o.id, 64);
		const name = cleanText(o.name, 40);
		if (!id || !name) continue;
		const n = Number.isFinite(Number(o.n))
			? Math.max(0, Math.floor(Number(o.n)))
			: 0;
		out.push({ id, name, n });
	}
	return out;
}

export function sanitizeRunning(raw: unknown): ClickerAgentState["running"] {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Record<string, unknown>;
	const id = cleanText(o.id, 64);
	const name = cleanText(o.name, 40);
	return id && name ? { id, name } : null;
}

export function sanitizeResult(raw: unknown): string {
	return cleanText(raw, MAX_RESULT);
}

export function isFinalStatus(s: unknown): s is "done" | "error" | "rejected" {
	return s === "done" || s === "error" || s === "rejected";
}

export function isCommandExpired(createdAt: number, now: number): boolean {
	return !(now - createdAt < CLICKER_COMMAND_TTL_MS);
}

export function isAgentOffline(
	state: Pick<ClickerAgentState, "seenAt"> | undefined,
	now: number,
): boolean {
	const seen = Number(state?.seenAt) || 0;
	return now - seen > CLICKER_OFFLINE_AFTER_MS;
}

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * หา routine จากชื่อที่พิมพ์ — ตรงทุกตัว (ไม่สนช่องว่าง/ตัวพิมพ์) ก่อน
 * ถ้าไม่มี ใช้ "ขึ้นต้นด้วย" ได้เฉพาะเมื่อเจอแค่ตัวเดียว · ชนกันหลายตัว = ไม่เดา
 */
export function findRoutine(
	routines: ClickerRoutine[],
	query: string,
):
	| { kind: "found"; routine: ClickerRoutine }
	| { kind: "ambiguous"; matches: ClickerRoutine[] }
	| { kind: "none" } {
	const q = norm(query);
	if (!q) return { kind: "none" };
	const exact = routines.filter((r) => norm(r.name) === q);
	if (exact.length === 1) return { kind: "found", routine: exact[0] };
	if (exact.length > 1) return { kind: "ambiguous", matches: exact };
	const prefix = routines.filter((r) => norm(r.name).startsWith(q));
	if (prefix.length === 1) return { kind: "found", routine: prefix[0] };
	if (prefix.length > 1) return { kind: "ambiguous", matches: prefix };
	return { kind: "none" };
}

/** ข้อความที่ bot push กลับเมื่อเครื่องร้านส่งผล */
export function resultMessage(
	cmd: Pick<ClickerCommand, "action" | "routineName" | "status" | "result">,
): string {
	if (cmd.action === "windows" && cmd.status === "done" && cmd.result)
		return `🪟 ${cmd.result}`;
	const what =
		cmd.action === "run" || !ACTION_LABEL[cmd.action]
			? cmd.routineName
			: ACTION_LABEL[cmd.action];
	const head =
		cmd.status === "done"
			? `✅ ${what} — เสร็จแล้ว`
			: cmd.status === "rejected"
				? `⛔ ${what} — เครื่องร้านไม่รับคำสั่ง`
				: cmd.status === "expired"
					? `⌛ ${what} — หมดเวลา เครื่องร้านไม่ได้ทำ`
					: `❌ ${what} — ไม่สำเร็จ`;
	return cmd.result ? `${head}\n${cmd.result}` : head;
}
