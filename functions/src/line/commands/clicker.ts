/**
 * รีโมต BSS Auto Clicker ผ่าน LINE — admin เท่านั้น · แชทส่วนตัวเท่านั้น
 * (กันพิมพ์ในกลุ่มแล้วไปสั่งเครื่องร้านโดยไม่ตั้งใจ)
 *
 *   รีโมต           → การ์ดปุ่ม routine + สถานะเครื่องร้าน
 *   สั่ง <ชื่อ>      → ส่ง routine เข้าคิว (เครื่องร้านรับภายในไม่กี่วินาที)
 *   หยุดคลิก        → สั่งหยุดฉุกเฉิน
 *   ดูBSS           → รายชื่อหน้าต่าง BSS ที่เปิดอยู่ตอนนี้
 *   ปิดBSS          → ไล่ปิด BSS ทีละหน้าต่าง (เหมือนกด X · เจอกล่องถาม = หยุดรายงาน ไม่ตอบให้)
 *
 * ผลการทำงาน push กลับมาจาก /api/clicker ตอนเครื่องร้านส่งผล
 */

import {
	CLICKER_AGENT_DOC,
	CLICKER_COMMANDS,
	type ClickerAgentState,
	type ClickerCommand,
	type ClickerRoutine,
	findRoutine,
	isAgentOffline,
} from "../../clicker/shared.js";
import { COLORS, getAppFirestore } from "../../helpers/config.js";
import { isAuthorizedLineAdmin } from "../core/admin.js";
import { replyMessage, replyText } from "../core/reply.js";
import { type LineCommand, matched, notMatched } from "../core/types.js";

type ClickerPayload =
	| { kind: "menu" }
	| { kind: "run"; query: string }
	| { kind: "stop" }
	| { kind: "windows" }
	| { kind: "closebss" };

const MENU = "รีโมต";
const RUN = "สั่ง";
const STOP = "หยุดคลิก";
const WINDOWS = "ดูBSS";
const CLOSE_BSS = "ปิดBSS";
/** "ดู BSS" / "ดูbss" ก็นับ */
const compact = (s: string) => s.replace(/\s+/g, "").toLowerCase();

async function readAgent(): Promise<ClickerAgentState | undefined> {
	const snap = await getAppFirestore().doc(CLICKER_AGENT_DOC).get();
	return snap.data() as ClickerAgentState | undefined;
}

function offlineNote(agent: ClickerAgentState | undefined): string {
	return isAgentOffline(agent, Date.now())
		? "\n\n⚠️ เครื่องร้านไม่ได้ติดต่อมาเกิน 6 นาที — แอปอาจปิดอยู่ หรือคอมล็อก/sleep · คำสั่งที่ค้างเกิน 2 นาทีจะไม่ถูกทำ"
		: "";
}

async function enqueue(
	cmd: Omit<ClickerCommand, "status" | "createdAt">,
): Promise<void> {
	const doc: ClickerCommand = {
		...cmd,
		status: "pending",
		createdAt: Date.now(),
	};
	await getAppFirestore().collection(CLICKER_COMMANDS).add(doc);
}

function label(name: string): string {
	return name.length > 20 ? `${name.slice(0, 19)}…` : name;
}

function menuFlex(agent: ClickerAgentState | undefined) {
	const routines: ClickerRoutine[] = Array.isArray(agent?.routines)
		? agent.routines
		: [];
	const offline = isAgentOffline(agent, Date.now());
	const status = offline
		? "เครื่องร้านไม่ได้ติดต่อมาเกิน 6 นาที"
		: agent?.running
			? `กำลังทำ: ${agent.running.name}`
			: "เครื่องร้านออนไลน์ · ว่างอยู่";
	const buttons = routines
		.filter((r) => r.n > 0)
		.slice(0, 10)
		.map((r) => ({
			type: "button",
			style: "primary",
			color: COLORS.maroon,
			height: "sm",
			action: {
				type: "message",
				label: label(`▶ ${r.name}`),
				text: `${RUN} ${r.name}`,
			},
		}));
	return {
		type: "flex" as const,
		altText: "รีโมต BSS Auto Clicker",
		contents: {
			type: "bubble",
			header: {
				type: "box",
				layout: "vertical",
				backgroundColor: COLORS.maroon,
				contents: [
					{
						type: "text",
						text: "BSS Auto Clicker",
						color: "#FFFFFF",
						weight: "bold",
						size: "lg",
					},
					{
						type: "text",
						text: status,
						color: "#FFFFFF",
						size: "sm",
						wrap: true,
						margin: "sm",
					},
				],
			},
			body: {
				type: "box",
				layout: "vertical",
				spacing: "sm",
				contents: buttons.length
					? buttons
					: [
							{
								type: "text",
								text: "ยังไม่มีรายชื่อ routine — เปิดแอป BSS Auto Clicker บนเครื่องร้านแล้วใส่ที่อยู่ + รหัสเชื่อม LINE ก่อน",
								wrap: true,
								size: "sm",
								color: COLORS.textMedium,
							},
						],
			},
			footer: {
				type: "box",
				layout: "vertical",
				spacing: "sm",
				contents: [
					{
						type: "button",
						style: "secondary",
						height: "sm",
						action: { type: "message", label: "■ หยุดฉุกเฉิน", text: STOP },
					},
					{
						type: "box",
						layout: "horizontal",
						spacing: "sm",
						contents: [
							{
								type: "button",
								style: "secondary",
								height: "sm",
								action: {
									type: "message",
									label: "ดูหน้าต่าง BSS",
									text: WINDOWS,
								},
							},
							{
								type: "button",
								style: "secondary",
								height: "sm",
								action: { type: "message", label: "ปิด BSS", text: CLOSE_BSS },
							},
						],
					},
					{
						type: "text",
						text: "รับทีละคำสั่ง · ค้างเกิน 2 นาทีไม่ทำ · ผลจะแจ้งกลับในแชทนี้",
						size: "xs",
						color: COLORS.textMedium,
						wrap: true,
					},
				],
			},
		},
	};
}

export const clickerCommand: LineCommand<ClickerPayload> = {
	name: "รีโมต",
	parse({ event, text }) {
		if (event.source?.type !== "user") return notMatched();
		const t = text.trim();
		if (t === MENU) return matched({ kind: "menu" });
		if (t === STOP) return matched({ kind: "stop" });
		if (compact(t) === compact(WINDOWS)) return matched({ kind: "windows" });
		if (compact(t) === compact(CLOSE_BSS)) return matched({ kind: "closebss" });
		const m = t.match(/^สั่ง\s+([\s\S]+)$/);
		if (m) return matched({ kind: "run", query: m[1].trim() });
		return notMatched();
	},
	async handle({ config, event }, payload) {
		if (!event.replyToken) return;
		const userId = event.source?.userId;
		if (!userId) return;
		// ไม่ใช่ admin = เงียบ (ไม่บอกว่ามีคำสั่งนี้)
		if (!(await isAuthorizedLineAdmin(userId, config))) return;

		const agent = await readAgent();

		if (payload.kind === "menu") {
			await replyMessage(config, event.replyToken, menuFlex(agent));
			return;
		}

		if (payload.kind === "stop") {
			await enqueue({
				action: "stop",
				routineName: "หยุดฉุกเฉิน",
				lineUserId: userId,
			});
			await replyText(
				config,
				event.replyToken,
				`■ ส่งคำสั่งหยุดฉุกเฉินแล้ว${offlineNote(agent)}`,
			);
			return;
		}

		if (payload.kind === "windows") {
			await enqueue({
				action: "windows",
				routineName: "ดูหน้าต่าง BSS",
				lineUserId: userId,
			});
			await replyText(
				config,
				event.replyToken,
				`🪟 กำลังถามเครื่องร้านว่า BSS เปิดหน้าต่างอะไรอยู่…${offlineNote(agent)}`,
			);
			return;
		}

		if (payload.kind === "closebss") {
			await enqueue({
				action: "closebss",
				routineName: "ปิด BSS",
				lineUserId: userId,
			});
			const busy = agent?.running
				? `\n(ตอนนี้เครื่องกำลังทำ ${agent.running.name} อยู่ — ต้อง “${STOP}” ก่อน ไม่งั้นคำสั่งนี้จะถูกปฏิเสธ)`
				: "";
			await replyText(
				config,
				event.replyToken,
				`ส่งคำสั่งปิด BSS แล้ว — เครื่องร้านจะปิดทีละหน้าต่างเหมือนกด X · ถ้า BSS ถามยืนยัน จะหยุดแล้วแจ้งกลับ ไม่ตอบให้${busy}${offlineNote(agent)}`,
			);
			return;
		}

		const routines = Array.isArray(agent?.routines) ? agent.routines : [];
		const found = findRoutine(routines, payload.query);
		if (found.kind === "none") {
			await replyText(
				config,
				event.replyToken,
				`ไม่พบ routine “${payload.query}”\nพิมพ์ “${MENU}” เพื่อดูรายชื่อ`,
			);
			return;
		}
		if (found.kind === "ambiguous") {
			await replyText(
				config,
				event.replyToken,
				`ชื่อ “${payload.query}” ตรงกับหลาย routine:\n${found.matches.map((r) => `• ${r.name}`).join("\n")}\nพิมพ์ชื่อให้ครบ`,
			);
			return;
		}
		const r = found.routine;
		if (r.n <= 0) {
			await replyText(
				config,
				event.replyToken,
				`routine “${r.name}” ยังไม่มีขั้นที่เปิดใช้ — ไม่ส่งคำสั่ง`,
			);
			return;
		}
		await enqueue({
			action: "run",
			routineId: r.id,
			routineName: r.name,
			lineUserId: userId,
		});
		const busy = agent?.running
			? `\n(ตอนนี้เครื่องกำลังทำ ${agent.running.name} อยู่ — ถ้ายังไม่เสร็จ คำสั่งนี้จะถูกปฏิเสธ)`
			: "";
		await replyText(
			config,
			event.replyToken,
			`▶ ส่งคำสั่ง “${r.name}” แล้ว — จะแจ้งผลเมื่อเครื่องร้านทำเสร็จ${busy}${offlineNote(agent)}`,
		);
	},
};
