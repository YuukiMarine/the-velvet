/**
 * 归档进度（第 38 批 q · 折叠前先归档）——纯函数；读库、调模型、落库在 navigatorMemory。
 *
 * 以前：一天的对话第二天才交给归档器（抽记忆 / 改画像 / 记约定），一次最多读约 9,000 token，长的一天掐掉中间那段；
 * 而对话窗超了预算会把最早一截折成「前情提要」——于是聊得多的一天，中间的细节既没进长期记忆、原话又已经不在窗里了。
 *
 * 现在：
 *   · 会话行记一份进度（读到了哪条消息 + 到那里为止这一天的摘要）。对话窗要把最早一截折出去之前，
 *     先把那一截里还没归档的交给归档器——原话离开窗口时，它已经被读过了。
 *   · 第二天收尾只读进度之后的那段，摘要接着写；长的一天按块读（每块 ≤ 9,000 token），每块带上前面的摘要，不掐中间。
 *   · 一次最多读几块（开窗时的收尾、折叠前各有份额），没读完的下次接着读。
 */
import { estTokens } from '@/utils/navigatorThread';
import type { NavigatorMessageRow } from '@/types';

/** 归档器一次最多读这么多 token 的对话（和以前的单次上限一样；超了分块，不再掐中间） */
export const ARCHIVE_CHUNK_TOKENS = 9000;
/** 开窗收尾一次最多读几块（几天没开、或很长的一天：没读完的下次接着读） */
export const ARCHIVE_CHUNKS_PER_FINALIZE = 6;
/** 折叠前一次最多读几块（正常一次折的量是预算的四成，一块就够） */
export const ARCHIVE_CHUNKS_PER_FOLD = 3;
/** 一块要有这么多用户的话才值得叫一次模型（和以前「会话末 compact」的门槛一样） */
export const ARCHIVE_MIN_USER_MSGS = 2;
export const ARCHIVE_MIN_USER_CHARS = 40;
/** 允许改画像的门槛（短的一段只收记忆、不动画像） */
export const PROFILE_MIN_USER_MSGS = 4;
export const PROFILE_MIN_USER_CHARS = 120;
/** 一块里行数超过这个算「长」：记忆可以多收两条 */
export const ARCHIVE_LONG_LINES = 160;

/** 会话行上的归档进度 */
export interface ArchiveProgress {
  /** 读到了哪条消息（它的 createdAt；含这条） */
  through: number;
  /** 到这里为止这一天的中性摘要 */
  summary: string;
  personaSummary?: string;
}

export interface ArchiveItem {
  line: string;
  at: number;
  role: NavigatorMessageRow['role'];
  /** 用户这条有多少字（只有用户的话算） */
  userChars: number;
}

/** 一行开头写谁说的：归档器用「用户 / 助手的名字」，写日记时是「他 / 我」 */
export interface Speakers { user: string; self: string }
export const NEUTRAL_SPEAKERS: Speakers = { user: '用户', self: 'AI' };
/** 归档器眼里的两个人（V2.8.6 第 46 批）：助手写它自己的名字，不再写成「AI」——它说自己月考没考好，摘要里就是它的事 */
export const speakersFor = (selfName: string): Speakers => ({ user: '用户', self: selfName.trim() || 'AI' });

/** 一条消息在归档器眼里的一行 */
export function archiveLineOf(r: Pick<NavigatorMessageRow, 'role' | 'text' | 'cardStatus' | 'receipt' | 'heavy'>, who: Speakers = NEUTRAL_SPEAKERS): string {
  if (r.role === 'card') {
    const status = r.cardStatus === 'done' ? '已确认' : r.cardStatus === 'cancelled' ? '已取消' : '未确认';
    return `[卡片·${status}] ${r.receipt ?? r.text ?? ''}`.trim();
  }
  if (r.role === 'summary') return `[早前摘要] ${r.text ?? ''}`;
  return `${r.heavy ? '[沉] ' : ''}${r.role === 'user' ? who.user : who.self}：${r.text ?? ''}`;
}

/** 进度之后（不含 from）、until 之前（不含）的消息 → 归档的行；太短的行（空消息）不要 */
export function archiveItemsOf(rows: readonly NavigatorMessageRow[], from: number, until?: number, who: Speakers = NEUTRAL_SPEAKERS): ArchiveItem[] {
  return [...rows]
    .filter((r) => r.createdAt > from && (until === undefined || r.createdAt < until))
    .sort((a, b) => a.createdAt - b.createdAt)
    .filter((r) => r.role === 'card' || !!r.text?.trim())
    .map((r) => ({ line: archiveLineOf(r, who), at: r.createdAt, role: r.role, userChars: r.role === 'user' ? (r.text ?? '').length : 0 }))
    .filter((x) => x.line.length > 3);
}

/** 按 token 上限切块，不掐中间；一行本身超了上限也单独成块 */
export function planArchiveChunks(items: readonly ArchiveItem[], maxTokens: number = ARCHIVE_CHUNK_TOKENS): ArchiveItem[][] {
  const out: ArchiveItem[][] = [];
  let cur: ArchiveItem[] = [];
  let used = 0;
  for (const it of items) {
    const c = estTokens(it.line) + 2;
    if (cur.length && used + c > maxTokens) { out.push(cur); cur = []; used = 0; }
    cur.push(it);
    used += c;
  }
  if (cur.length) out.push(cur);
  return out;
}

export interface ChunkStats { userMsgs: number; userChars: number; lines: number }
export function chunkStats(chunk: readonly ArchiveItem[]): ChunkStats {
  let userMsgs = 0;
  let userChars = 0;
  for (const it of chunk) if (it.role === 'user') { userMsgs++; userChars += it.userChars; }
  return { userMsgs, userChars, lines: chunk.length };
}
/** 值得叫一次模型吗 */
export const worthArchiving = (s: ChunkStats): boolean => s.userMsgs >= ARCHIVE_MIN_USER_MSGS || s.userChars >= ARCHIVE_MIN_USER_CHARS;
/** 能改画像吗（短的一段只收记忆） */
export const allowsProfile = (s: ChunkStats): boolean => s.userMsgs >= PROFILE_MIN_USER_MSGS || s.userChars >= PROFILE_MIN_USER_CHARS;

/** 续读时塞给归档器的两行：前面的摘要 + 怎么接着写 */
export function priorSummaryLines(prior: string): string {
  const t = prior.trim();
  if (!t) return '';
  return `【这一天前面已经归档过的部分（摘要）】${t}\n`
    + '【续读】下面是同一天后面的对话：summary / personaSummary 写到目前为止这一整天的（把前面的摘要并进来，≤200 字）；'
    + 'memories / followUp / promises / bits / styleNotes 只从下面这段新对话里找（前面那段的已经收过了，别重复）。\n';
}

/** 读进度：坏的 / 缺字段的当没有 */
export function progressOf(row: { archived?: unknown }): ArchiveProgress | null {
  const a = row.archived as Partial<ArchiveProgress> | undefined;
  if (!a || typeof a !== 'object' || typeof a.through !== 'number' || !Number.isFinite(a.through) || typeof a.summary !== 'string') return null;
  return { through: a.through, summary: a.summary, ...(typeof a.personaSummary === 'string' ? { personaSummary: a.personaSummary } : {}) };
}
