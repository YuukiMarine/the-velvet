/**
 * 助手的连续上下文（第 38 批）。
 *
 * 以前：一天一个会话，带给模型的只有「今天最近 12–15 轮 / 6k token」外加一段 ≤150 字的「今天早些时候」；
 * 攒到 120 个气泡就把前面的原文**删掉**、换成一段 ≤120 字的摘要（阈值泵）。于是聊久了就忘、过了零点就断、
 * 压缩一次傻一次；阈值按气泡数算，拟真模式一轮五六泡，所以有时十页不压、有时一两页就压。
 *
 * 现在：一位人格一条「线」，跨天不断。原文永远留在本机（不再删），带给模型的是这条线最近的一段——
 * 按 token 预算滑动：超过预算才把最早的一截折进「前情提要」，一次折到预算的 60%（折一次能管很久，
 * 发给模型的前缀也因此长期不变，吃得到服务商的前缀缓存）。
 * 折叠只影响「带给模型什么」，界面上的聊天记录一个字都不动，所以不需要确认，也谈不上撤回。
 *
 * 本文件是纯逻辑 + 一小块 localStorage（水位 / 前情提要），不碰 store / 网络，单测见 tests/unit/navigatorThread.test.ts。
 */

/** token 粗估：CJK 一字约 0.75、其它字符约 0.3（只用来比大小、定预算，不求准） */
export function estTokens(text: string): number {
  let cjk = 0;
  for (const ch of text) if (/[\u4e00-\u9fff\u3040-\u30ff]/.test(ch)) cjk++;
  return Math.ceil(cjk * 0.75 + (text.length - cjk) * 0.3);
}

/** 上下文长度三档（设置里选）：带给模型的原话最多多少 token */
export type ContextSize = 'compact' | 'standard' | 'long';
export const CONTEXT_BUDGET: Record<ContextSize, number> = {
  /** 省着用：大约最近 60 轮（老版本的两倍多） */
  compact: 8_000,
  /** 默认：大约最近 200 轮——日常聊天能覆盖一两周的原话 */
  standard: 24_000,
  /** 长记忆：大约最近 500 轮；费用和首字延迟都会高一些 */
  long: 64_000,
};
export const CONTEXT_SIZES: ContextSize[] = ['compact', 'standard', 'long'];
// @copy
export const CONTEXT_SIZE_LABELS: Record<ContextSize, string> = { compact: '精简', standard: '标准', long: '长记忆' };
/** 设置里给人看的说明（按一轮 ≈ 120 token 折的大数） @copy */
export const CONTEXT_SIZE_DESC: Record<ContextSize, string> = {
  compact: '带最近约 60 轮原话、一直记得的事约 40 条，最省额度',
  standard: '带最近约 200 轮原话（日常聊天能管一两周）、一直记得的事约 80 条',
  long: '带最近约 500 轮原话、一直记得的事约 140 条；每轮更费额度、开口会慢一点，适合支持长上下文的模型',
};
export const contextSizeOf = (settings: { navigatorContextSize?: ContextSize }): ContextSize =>
  settings.navigatorContextSize && settings.navigatorContextSize in CONTEXT_BUDGET ? settings.navigatorContextSize : 'standard';

/** 超预算时折到预算的多少：留 60%，剩下 40% 的余量聊满了才会再折一次 */
export const FOLD_KEEP_RATIO = 0.6;
/** 无论如何至少留这么多轮原话 */
export const FOLD_MIN_TURNS = 6;
/** 回合里的硬上限 = 预算的 1.5 倍：提要还没写完、或写提要一直失败时兜底，不让请求无限变大 */
export const HARD_CAP_RATIO = 1.5;

export interface ThreadTextItem { role: 'cat' | 'user'; text: string }

/** 一条消息折算多少 token：正文 + 每条的格式开销 */
export const itemTokens = (it: ThreadTextItem): number => estTokens(it.text) + 6;

/** 每一轮从哪条开始：一轮 = 用户的一段话 + AI 的一段回复；新的一轮从「上一条是 AI、这一条是用户」处开始 */
export function turnStarts(items: ThreadTextItem[]): number[] {
  const starts: number[] = [];
  for (let i = 0; i < items.length; i++) {
    if (i === 0 || (items[i].role === 'user' && items[i - 1].role === 'cat')) starts.push(i);
  }
  return starts;
}

/**
 * 要不要折、折到哪：窗口总量没超过 budget → 0（不动）；超过了 → 从头按整轮往后挪，直到剩下的 ≤ budget × keepRatio，
 * 至少留 minTurns 轮。返回新窗口第一条在 items 里的下标（它之前的就是这次要折进提要的）。
 */
export function planFold(items: ThreadTextItem[], budget: number, keepRatio = FOLD_KEEP_RATIO, minTurns = FOLD_MIN_TURNS): number {
  const total = items.reduce((n, it) => n + itemTokens(it), 0);
  if (total <= budget) return 0;
  const starts = turnStarts(items);
  if (starts.length <= minTurns) return 0;
  const target = budget * keepRatio;
  // 后缀和：从第 k 轮开始到末尾有多少
  let rest = total;
  let cut = 0;
  for (let k = 0; k < starts.length - minTurns; k++) {
    const next = starts[k + 1];
    for (let i = starts[k]; i < next; i++) rest -= itemTokens(items[i]);
    cut = next;
    if (rest <= target) break;
  }
  return cut;
}

/**
 * 硬上限（回合里兜底用）：总量超过 cap 就从头按 4 轮一档丢，至少留 4 轮。正常情况下水位早就把窗口收在预算内，这里碰不到。
 */
export function capToBudget<T extends ThreadTextItem>(items: T[], cap: number): T[] {
  let total = items.reduce((n, it) => n + itemTokens(it), 0);
  if (total <= cap) return items;
  const starts = turnStarts(items);
  let k = 0;
  while (starts.length - k > 4 && total > cap) {
    const stepEnd = Math.min(starts.length - 4, k + 4);
    const from = starts[k];
    const to = starts[stepEnd] ?? items.length;
    for (let i = from; i < to; i++) total -= itemTokens(items[i]);
    k = stepEnd;
  }
  return items.slice(starts[k] ?? 0);
}

// ── 水位与前情提要（每位人格一份，存 localStorage；丢了能重建，所以不进表、不进备份） ──

export interface ThreadState {
  /** 水位：带给模型的窗口从这个时刻（消息的 createdAt）开始；0 = 还没定过 */
  at: number;
  /** 前情提要：水位之前、已经折出去的内容压成的一段 */
  summary: string;
  /** 提要覆盖到哪个时刻（排查用） */
  through: number;
}
const THREAD_KEY = 'velvet.navThread.v1';
const EMPTY: ThreadState = { at: 0, summary: '', through: 0 };

function readAll(): Record<string, ThreadState> {
  try {
    const raw = localStorage.getItem(THREAD_KEY);
    const parsed = raw ? JSON.parse(raw) as unknown : null;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, ThreadState> : {};
  } catch {
    return {};
  }
}

export function readThread(presetId: string): ThreadState {
  const s = readAll()[presetId];
  if (!s || typeof s !== 'object') return { ...EMPTY };
  return {
    at: Number.isFinite(s.at) ? Number(s.at) : 0,
    summary: typeof s.summary === 'string' ? s.summary : '',
    through: Number.isFinite(s.through) ? Number(s.through) : 0,
  };
}

export function writeThread(presetId: string, next: ThreadState): void {
  try {
    const all = readAll();
    all[presetId] = next;
    localStorage.setItem(THREAD_KEY, JSON.stringify(all));
  } catch { /* localStorage 不可用：这次不记，下次重算 */ }
}

export function clearThread(presetId?: string): void {
  try {
    if (!presetId) { localStorage.removeItem(THREAD_KEY); return; }
    const all = readAll();
    delete all[presetId];
    localStorage.setItem(THREAD_KEY, JSON.stringify(all));
  } catch { /* */ }
}
export const THREAD_STORAGE_KEY = THREAD_KEY;

// ── 折叠时喂给摘要员的行 ──

/** summary = 老版本压缩留下的摘要行（那段原文当时已经删了）：折叠时原样并进提要 */
export interface ThreadLineItem { role: 'cat' | 'user' | 'summary'; text: string; createdAt: number }

const pad = (n: number): string => String(n).padStart(2, '0');

/** 对话 → 带日子的行（换了一天就起一行日期，同一天里隔 30 分钟以上标一下几点）；selfName = 助手的名字，它说的话记在它名下 */
export function foldLines(items: ThreadLineItem[], selfName = 'AI'): string[] {
  const out: string[] = [];
  let lastDay = '';
  let lastTs = 0;
  for (const it of items) {
    const text = it.text.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const d = new Date(it.createdAt);
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (day !== lastDay) { out.push(`—— ${d.getMonth() + 1}月${d.getDate()}日 ——`); lastDay = day; lastTs = 0; }
    const stamp = it.createdAt - lastTs > 30 * 60_000 ? `[${pad(d.getHours())}:${pad(d.getMinutes())}] ` : '';
    lastTs = it.createdAt;
    out.push(it.role === 'summary' ? `[这之前的一段，当时留下的摘要] ${text}` : `${stamp}${it.role === 'user' ? '用户' : selfName.trim() || 'AI'}：${text}`);
  }
  return out;
}

/** 行按 token 上限切成几块（一次折的量太大时分几次并进提要，不掐中间） */
export function chunkLines(lines: string[], maxTokens: number): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let used = 0;
  for (const l of lines) {
    const c = estTokens(l) + 2;
    if (cur.length && used + c > maxTokens) { out.push(cur); cur = []; used = 0; }
    cur.push(l);
    used += c;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** 行太多时掐头去尾：留开头的三成和结尾的七成（结尾离现在近，更要紧），中间标一句省略 */
export function clampLines(lines: string[], maxTokens: number): string[] {
  const cost = lines.map((l) => estTokens(l) + 2);
  const total = cost.reduce((a, b) => a + b, 0);
  if (total <= maxTokens) return lines;
  const headBudget = maxTokens * 0.3;
  const tailBudget = maxTokens * 0.7;
  let h = 0;
  let used = 0;
  while (h < lines.length && used + cost[h] <= headBudget) { used += cost[h]; h++; }
  let t = lines.length;
  used = 0;
  while (t > h && used + cost[t - 1] <= tailBudget) { used += cost[t - 1]; t--; }
  return [...lines.slice(0, h), `（中间省略 ${t - h} 行）`, ...lines.slice(t)];
}

/** 没配 AI / 写提要失败时的本地拼接：只说又聊了多少、说到什么 */
export function localFoldSummary(prev: string, items: ThreadLineItem[]): string {
  const legacy = items.filter((it) => it.role === 'summary' && it.text.trim()).map((it) => it.text.trim());
  if (legacy.length) prev = [prev, ...legacy].filter(Boolean).join('；');
  const users = items.filter((it) => it.role === 'user' && it.text.trim());
  if (!users.length) return prev.length > 600 ? `…${prev.slice(prev.length - 600)}` : prev;
  const d = new Date(users[0].createdAt);
  const first = users[0].text.replace(/\s+/g, ' ').trim().slice(0, 24);
  const piece = `${d.getMonth() + 1}月${d.getDate()}日前后聊了 ${users.length} 句（说到「${first}${users[0].text.trim().length > 24 ? '…' : ''}」）`;
  const joined = [prev, piece].filter(Boolean).join('；');
  // 本地拼的没法真压缩：太长就丢掉最早的
  return joined.length > 600 ? `…${joined.slice(joined.length - 600)}` : joined;
}

/** 注入块：前情提要。以前写的提要里管助手叫「AI」（存着的不改），这里说明那就是它自己 */
export function threadSummaryBlock(summary: string): string {
  const t = summary.trim();
  if (!t) return '';
  return `【更早聊过的（前情提要：这些话已经不在上面的对话里了；知道就行，接着聊，别复述。里面的「用户」「他」是对方，「你」「AI」是你自己）】\n${t}`;
}
