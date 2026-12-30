/**
 * navigatorQueries — 助手的只读查询表（第 25 批 · PRD §24.10.2 G1）。
 *
 * 以前分诊只能查一种东西（近 N 天活动）；周目标、倒计时、账本汇总、塔罗、过去几天聊过什么都查不到，被问到只能说「记不清」。
 * 现在分诊从这张表里挑（一轮最多 2 个），本地执行、限长、返回名称不返回 uuid，结果作为事实交给表演。
 * 第 28 批原生 tool calling 的工具 schema 从这里生成。
 */
import { useAppStore, toLocalDateKey } from '@/store';
import { db } from '@/db';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { BUILTIN_NAVIGATOR_PRESETS, resolveNavigatorPreset } from '@/constants/navigatorPresets';
import { sumExpense } from '@/utils/ledgerMath';
import { ledgerSummaryLines, type LedgerBudgetFact } from '@/utils/navigatorLedger';
import { dayLabelCN, daysBetween, relativeDayCN, shiftKey } from '@/utils/navigatorClock';
import { forAI } from '@/utils/healthBorn';
import { isMetaMemo, memoVisibleTo } from '@/utils/navigatorMemoryScope';
import { isPromise } from '@/utils/navigatorPromise';
import { aboutUser } from '@/utils/navigatorWho';
import type { NavigatorMemo } from '@/types';
import {
  activeCountdowns, activeWishes, activityDay, attrName, completionDays, gainsText, recentSummaries, summaryFacts, wishProgress,
} from '@/utils/navigatorRecords';

export type NavigatorQuery =
  | { kind: 'activities'; days: number; keyword?: string }
  | { kind: 'ledger'; days?: number; month?: string }
  | { kind: 'weeklyGoal' }
  | { kind: 'countdowns' }
  | { kind: 'todo'; todoId: string }
  | { kind: 'tarot'; days: number }
  | { kind: 'chats'; days: number }
  | { kind: 'wishes' }
  | { kind: 'summaries' }
  /** 按关键词翻以前聊天的原话（第 38 批 q）：原话一直留在本机，被问「我之前跟你说过…吗」时真去翻 */
  | { kind: 'chatSearch'; keyword: string; days: number }
  /** 按关键词翻记下的关于他的事（第 38 批 q）：包括已经淡出、平时想不起来的；让它忘掉的不翻 */
  | { kind: 'memories'; keyword: string }
  /** 联网搜索 / 读链接（第 38 批 e）：不在本地跑，交给 navigatorWeb；只有联网开着时分诊协议里才有这一项 */
  | { kind: 'web'; q: string };

export const MAX_QUERIES_PER_TURN = 2;

/** 聊天这几样（不是 App 里的记录）：「让助手了解你的记录」关着时照查 */
export const isChatQuery = (q: NavigatorQuery): boolean => q.kind === 'chats' || q.kind === 'chatSearch' || q.kind === 'memories';
const MAX_CHARS = 1600;

/** 给分诊协议看的说明（写进 TRIAGE_PROTOCOL） */
export const QUERY_PROTOCOL = `- 需要查 App 里的数据才能回答时，把要查的放进 queries（最多 2 个；不需要就 []）：
  {"kind":"activities","days":1~30,"keyword":"可选，按关键词筛"} 过去的活动记录（今天的已经在清单里，不用查）
  {"kind":"ledger","days":1~90} 或 {"kind":"ledger","month":"YYYY-MM"} 账本汇总（花了多少、花在哪、预算还剩多少）
  {"kind":"weeklyGoal"} 本周目标的进度
  {"kind":"countdowns"} 倒计时 / 宣告卡还剩几天
  {"kind":"todo","todoId":"任务清单里的 id"} 某条任务的详情与近 30 天完成情况
  {"kind":"tarot","days":1~30} 最近几天抽到的塔罗
  {"kind":"chats","days":1~30} 最近几天和你聊过什么（摘要）
  {"kind":"chatSearch","keyword":"关键词","days":1~730} 按关键词翻你们以前聊天的原话（他问「我之前跟你说过…吗」「上次聊…是哪天」、要找当时怎么说的；days 可省，缺省半年）
  {"kind":"memories","keyword":"关键词"} 按关键词翻你记下的关于他的事，包括已经淡出、平时想不起来的旧事
  {"kind":"wishes"} 愿望与进度
  {"kind":"summaries"} 最近的成长总结（只有数据）`;

/**
 * 联网开着时才接在查询表后面的那一段（第 38 批 e）。分开放：没开联网的用户，分诊提示词一个字都不变。
 * 用词偏保守——多查一次要多等几秒、多花一次请求；该查的三种情况写死，其余一律不查。
 */
export const WEB_QUERY_PROTOCOL = `- 需要上网查才能回答时，在 queries 里放一个 {"kind":"web","q":"要搜的问题"}（一轮最多 1 个，和上面的合计仍最多 2 个）。只在这三种情况用：
  ① 回答要用到会变的、你不可能事先知道的外部信息：新闻时事、天气、价格 / 汇率、赛果、上映 / 发售 / 报名 / 截止日期、政策规定，或某个具体的产品 / 作品 / 人物 / 机构 / 地点的现状和细节；
  ② 他明说要搜、要查网上的（「搜一下」「帮我查查」「网上怎么说」）；
  ③ 他发了链接，想知道里面讲了什么。
  q 写成不看对话也能搜的完整问题：补上指代的对象、地点、年份（日子按【今天】换算），链接不用抄进去。
  常识和稳定的知识（概念解释、算术、写作、一般性的建议）、闲聊、倾诉、问他自己的事、问 App 里的数据：都不放 web。`;

/** 联网开着时追加的示例 */
export const WEB_QUERY_EXAMPLES = `今天 2026-10-06，末句：明天上海会下雨吗 → {"actions":[],"queries":[{"kind":"web","q":"上海 2026年10月7日 天气预报"}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：帮我搜一下最近有什么口碑好的科幻电影 → {"actions":[],"queries":[{"kind":"web","q":"2026年 近期上映 科幻电影 口碑 推荐"}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
最新消息里带着一个链接，末句：这篇说的靠谱吗 → {"actions":[],"queries":[{"kind":"web","q":"这个链接里的文章讲了什么，里面的说法是否可靠"}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：番茄工作法是什么 → {"actions":[],"queries":[],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：最近压力好大，不知道该怎么办 → {"actions":[],"queries":[],"stance":"vent","energy":"low","dated":false,"gravity":"normal"}`;

const clampInt = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/**
 * 分诊输出 → 合法查询（认不出的丢掉；兼容旧的单个 query 字段）。
 * opts.web：联网开着才收 web 查询（没开时模型自己冒出来的一律丢掉），一轮最多一个。
 */
export function parseQueries(raw: unknown, legacy?: unknown, opts: { web?: boolean } = {}): NavigatorQuery[] {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length && legacy && typeof legacy === 'object') list.push(legacy);
  const out: NavigatorQuery[] = [];
  for (const item of list) {
    const q = (item && typeof item === 'object') ? item as Record<string, unknown> : null;
    if (!q) continue;
    switch (q.kind) {
      case 'activities': out.push({ kind: 'activities', days: clampInt(q.days, 1, 30, 7), keyword: typeof q.keyword === 'string' && q.keyword.trim() ? q.keyword.trim().slice(0, 20) : undefined }); break;
      case 'ledger':
        if (typeof q.month === 'string' && /^\d{4}-\d{2}$/.test(q.month)) out.push({ kind: 'ledger', month: q.month });
        else out.push({ kind: 'ledger', days: clampInt(q.days, 1, 90, 30) });
        break;
      case 'weeklyGoal': out.push({ kind: 'weeklyGoal' }); break;
      case 'countdowns': out.push({ kind: 'countdowns' }); break;
      case 'todo': if (typeof q.todoId === 'string' && q.todoId) out.push({ kind: 'todo', todoId: q.todoId }); break;
      case 'tarot': out.push({ kind: 'tarot', days: clampInt(q.days, 1, 30, 7) }); break;
      case 'chats': out.push({ kind: 'chats', days: clampInt(q.days, 1, 30, 7) }); break;
      case 'wishes': out.push({ kind: 'wishes' }); break;
      case 'summaries': out.push({ kind: 'summaries' }); break;
      case 'chatSearch': {
        const keyword = cleanKeyword(q.keyword);
        if (keyword) out.push({ kind: 'chatSearch', keyword, days: clampInt(q.days, 1, 730, CHAT_SEARCH_DEFAULT_DAYS) });
        break;
      }
      case 'memories': {
        const keyword = cleanKeyword(q.keyword);
        if (keyword) out.push({ kind: 'memories', keyword });
        break;
      }
      case 'web': {
        const text = typeof q.q === 'string' ? q.q.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
        if (opts.web && text.length >= 2 && !out.some((x) => x.kind === 'web')) out.push({ kind: 'web', q: text });
        break;
      }
      default: break;
    }
    if (out.length >= MAX_QUERIES_PER_TURN) break;
  }
  return out;
}

const cut = (s: string): string => (s.length > MAX_CHARS ? `${s.slice(0, MAX_CHARS)}…` : s);

/** 翻聊天原文缺省往回翻多少天 */
const CHAT_SEARCH_DEFAULT_DAYS = 180;
/** 翻出来最多列几条 */
const SEARCH_MAX_HITS = 8;
const cleanKeyword = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 30) : '');
/** 关键词 → 几个词（空格 / 顿号 / 逗号分开；最多 3 个） */
export function keywordTerms(keyword: string): string[] {
  const out: string[] = [];
  for (const t of keyword.split(/[\s、，,；;/|]+/)) {
    const w = t.trim().toLowerCase();
    if (w && !out.includes(w)) out.push(w);
    if (out.length >= 3) break;
  }
  return out;
}
/** 这段话命中了几个词 */
const termHits = (text: string, terms: string[]): number => { const t = text.toLowerCase(); return terms.filter((w) => t.includes(w)).length; };
/** 以第一个命中的词为中心截一段（约 70 字） */
export function snippetAround(text: string, terms: string[], width = 70): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= width) return flat;
  const low = flat.toLowerCase();
  const at = Math.min(...terms.map((w) => low.indexOf(w)).filter((i) => i >= 0), flat.length);
  const start = Math.max(0, Math.min(at - Math.floor(width / 3), flat.length - width));
  return `${start > 0 ? '…' : ''}${flat.slice(start, start + width)}${start + width < flat.length ? '…' : ''}`;
}

export interface ChatSearchRow { role: 'user' | 'cat'; text: string; createdAt: number; heavy?: boolean }
/**
 * 翻聊天原文的纯逻辑：命中的词多的在前，一样多的新的在前；沉下来那几句不翻（安全口径：别把那时的原话翻出来复述）。
 * 返回注入块的行（不含标题）。
 */
export function chatSearchLines(rows: readonly ChatSearchRow[], terms: string[], todayKey: string, max = SEARCH_MAX_HITS): string[] {
  const hits = rows
    .filter((r) => !r.heavy && r.text)
    .map((r) => ({ r, n: termHits(r.text, terms) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.r.createdAt - a.r.createdAt)
    .slice(0, max);
  hits.sort((a, b) => a.r.createdAt - b.r.createdAt);
  return hits.map(({ r }) => {
    const d = new Date(r.createdAt);
    const day = toLocalDateKey(d);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return `- ${dayLabelCN(day, todayKey)} ${hm}，${r.role === 'user' ? '他' : '你'}：${snippetAround(r.text, terms)}`;
  });
}

export interface MemoSearchRow { text: string; cues?: string[]; status: 'active' | 'archived'; createdAt: Date | string | number; importance: number; supersededBy?: string; invalidAt?: unknown; muted?: boolean; pinned?: boolean }
/**
 * 翻记忆的纯逻辑：正文或线索词里有这几个词的；淡出的（自然遗忘）照样翻，被新说法替代的标「后来变了」；
 * 让它忘掉的（作废了又没有替代）和「别再提」的不翻。在用的在前，再按重要度、新旧。
 */
export function memorySearchLines(memos: readonly MemoSearchRow[], terms: string[], todayKey: string, max = SEARCH_MAX_HITS, selfName = ''): string[] {
  const seen = new Set<string>();
  const hits = memos
    .filter((m) => !m.muted && !(m.status === 'archived' && m.invalidAt && !m.supersededBy))
    .map((m) => ({ m, n: termHits(`${m.text} ${(m.cues ?? []).join(' ')}`, terms) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => Number(a.m.status !== 'active') - Number(b.m.status !== 'active') || b.n - a.n || b.m.importance - a.m.importance
      || new Date(b.m.createdAt).getTime() - new Date(a.m.createdAt).getTime());
  const out: string[] = [];
  for (const { m } of hits) {
    const key = m.text.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    const day = dayLabelCN(toLocalDateKey(new Date(m.createdAt)), todayKey);
    const state = m.status === 'active' ? '' : m.supersededBy ? '；后来有了新说法，这是旧的' : '；已经淡出，平时想不起来';
    out.push(`- （${day} 记${state}）${aboutUser(m.text, selfName)}`);
    if (out.length >= max) break;
  }
  return out;
}

// ── 各查询 ──

function qActivities(days: number, keyword: string | undefined, todayKey: string): string {
  const s = forAI(useAppStore.getState());
  const since = shiftKey(todayKey, -Math.min(30, Math.max(1, days)));
  const rows = s.activities
    .filter((a) => activityDay(a) >= since && activityDay(a) < todayKey)
    .filter((a) => !keyword || a.description.includes(keyword))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 40)
    .map((a) => { const g = gainsText(a); return `${activityDay(a)} ${a.description.slice(0, 40)}${g ? `（${g}）` : ''}${a.important ? ' ⭐' : ''}`; });
  const head = `【近 ${days} 天的活动记录${keyword ? `（含「${keyword}」）` : ''}，共 ${rows.length} 条】`;
  return rows.length ? `${head}\n${cut(rows.join('\n'))}` : `【近 ${days} 天没有${keyword ? `含「${keyword}」的` : ''}活动记录】`;
}

function qLedger(q: { days?: number; month?: string }, todayKey: string): string {
  const s = useAppStore.getState();
  let from: string;
  let to: string;
  let label: string;
  if (q.month) { from = `${q.month}-01`; to = `${q.month}-31`; label = `${Number(q.month.slice(5))} 月`; }
  else { from = shiftKey(todayKey, -(q.days ?? 30) + 1); to = todayKey; label = `近 ${q.days ?? 30} 天`; }
  // 第 38 批 k：口径交给 ledgerMath（退款冲减、转账不算）；问的范围含今天、又设了预算，就把这一期预算的情况一并交代
  let budget: LedgerBudgetFact | undefined;
  if (from <= todayKey && to >= todayKey) {
    const cyc = s.getLedgerPeriod(todayKey);
    const limit = s.getBudget(cyc.key)?.monthlyLimit;
    if (typeof limit === 'number' && limit > 0) {
      budget = { label: cyc.label, limit, spent: sumExpense(s.ledgerEntries, cyc.start, cyc.end), daysLeft: daysBetween(todayKey, cyc.end) + 1 };
    }
  }
  return cut(ledgerSummaryLines(s.ledgerEntries, from, to, label, budget).join('\n'));
}

function qWeeklyGoal(todayKey: string): string {
  const s = useAppStore.getState();
  const g = s.weeklyGoals.find((x) => x.weekStart <= todayKey && x.weekEnd >= todayKey);
  if (!g) return '【这周没有设周目标】';
  const items = s.getWeeklyGoalProgress(g);
  const name = (it: typeof items[number]) => it.type === 'activity_count' ? `${it.attribute ? attrName(it.attribute) + '类' : ''}记录 ${it.target} 条`
    : it.type === 'todo_count' ? `完成任务 ${it.target} 次` : it.type === 'attr_points' ? `${it.attribute ? attrName(it.attribute) : ''}加 ${it.target} 点`
      : it.type === 'focus_minutes' ? `在逆境试炼里专注 ${it.target} 分钟` : `总点数 ${it.target}`;
  return `【本周目标（${dayLabelCN(g.weekStart, todayKey)}–${dayLabelCN(g.weekEnd, todayKey)}）${g.completed ? '，已全部达成' : ''}】\n${items.map((it) => `- ${name(it)}：${it.current}/${it.target}${it.current >= it.target ? ' ✓' : ''}`).join('\n')}${g.reward ? `\n奖励：${g.reward}` : ''}`;
}

function qCountdowns(todayKey: string): string {
  const list = activeCountdowns(todayKey);
  const s = useAppStore.getState();
  const noDate = s.callingCards.filter((c) => !c.archived && !c.targetDate);
  if (!list.length && !noDate.length) return '【没有进行中的倒计时 / 宣告卡】';
  const lines = list.slice(0, 6).map(({ card, daysLeft }) => `- 「${card.title}」${daysLeft === 0 ? '就是今天' : `还有 ${daysLeft} 天`}（${dayLabelCN(card.targetDate!, todayKey)}）${card.subtitle ? `：${card.subtitle.slice(0, 20)}` : ''}`);
  for (const c of noDate.slice(0, 3)) lines.push(`- 「${c.title}」（按任务进度算，${c.linkedTodoIds?.length ?? 0} 条任务）`);
  return `【倒计时 / 宣告卡】\n${lines.join('\n')}`;
}

function qTodo(todoId: string, todayKey: string): string {
  const s = forAI(useAppStore.getState());
  const t = s.todos.find((x) => x.id === todoId);
  if (!t) return '【没有这条任务】';
  const c = completionDays(t.id, 30, todayKey);
  const lines = [
    `【任务「${t.title}」】`,
    `${attrName(t.attribute)} +${t.points}${t.extraBoosts?.length ? `，另 ${t.extraBoosts.map((b) => `${attrName(b.attribute)} +${b.points}`).join(' ')}` : ''}；${t.isBigDeal ? '大事' : t.repeatDaily ? '每日' : '单次'}${t.deadline ? `；截止 ${dayLabelCN(t.deadline, todayKey)}（${relativeDayCN(t.deadline, todayKey)}）` : ''}`,
    `状态：${!t.isActive || t.archivedAt ? (t.completedAt ? `已完成（${dayLabelCN(toLocalDateKey(new Date(t.completedAt)), todayKey)}）` : '已归档') : s.getTodayTodoProgress(t.id).isComplete ? '今天已完成' : '今天还没做'}`,
    t.repeatDaily ? `近 30 天做到 ${c.done} 天${c.last ? `，上次 ${dayLabelCN(c.last, todayKey)}` : ''}` : '',
    t.isBigDeal && t.steps?.length ? `步骤：${t.steps.map((st) => `${st.done ? '✓' : '○'}${st.title}`).join('、')}` : '',
    `建于 ${dayLabelCN(toLocalDateKey(new Date(t.createdAt)), todayKey)}`,
  ].filter(Boolean);
  return lines.join('\n');
}

async function qTarot(days: number, todayKey: string): Promise<string> {
  const since = shiftKey(todayKey, -days + 1);
  let rows: Array<{ date: string; cardId: string; orientation: string; memo?: string }> = [];
  try { rows = (await db.dailyDivinations.toArray()).filter((d) => d.date >= since && d.date <= todayKey).sort((a, b) => b.date.localeCompare(a.date)); } catch { /* */ }
  if (!rows.length) return `【近 ${days} 天没有抽塔罗】`;
  return `【近 ${days} 天的每日塔罗】\n${rows.slice(0, 10).map((d) => `- ${dayLabelCN(d.date, todayKey)}：「${TAROT_BY_ID[d.cardId] ? cardNameOf(TAROT_BY_ID[d.cardId]) : d.cardId}」${d.orientation === 'reversed' ? '逆位' : '正位'}${d.memo ? `（${d.memo.slice(0, 30)}）` : ''}`).join('\n')}`;
}

async function qChats(days: number, presetId: string, todayKey: string): Promise<string> {
  const cat = BUILTIN_NAVIGATOR_PRESETS[0].id;
  const since = shiftKey(todayKey, -days);
  let rows: Array<{ dateKey: string; compactedSummary?: string }> = [];
  try { rows = (await db.navigatorSessions.toArray()).filter((s) => (s.presetId ?? cat) === presetId && s.dateKey >= since && s.dateKey < todayKey).sort((a, b) => b.dateKey.localeCompare(a.dateKey)); } catch { /* */ }
  if (!rows.length) return `【近 ${days} 天（今天以前）没和你聊过】`;
  return `【近 ${days} 天和你聊过的（今天以前，摘要）】\n${rows.slice(0, 10).map((s) => `- ${dayLabelCN(s.dateKey, todayKey)}，${relativeDayCN(s.dateKey, todayKey)}：${s.compactedSummary ?? '聊过，还没整理成摘要'}`).join('\n')}`;
}

async function qChatSearch(keyword: string, days: number, presetId: string, todayKey: string): Promise<string> {
  const terms = keywordTerms(keyword);
  if (!terms.length) return '';
  const cat = BUILTIN_NAVIGATOR_PRESETS[0].id;
  const since = shiftKey(todayKey, -days);
  let rows: ChatSearchRow[] = [];
  try {
    const sessions = (await db.navigatorSessions.toArray()).filter((s) => (s.presetId ?? cat) === presetId && s.dateKey >= since);
    for (const s of sessions) {
      const ms = await db.navigatorMessages.where('sessionId').equals(s.id).toArray();
      for (const m of ms) if ((m.role === 'user' || m.role === 'cat') && m.text) rows.push({ role: m.role, text: m.text, createdAt: m.createdAt, heavy: m.heavy });
    }
  } catch { rows = []; }
  const lines = chatSearchLines(rows, terms, todayKey);
  const label = days >= 365 ? `${Math.round(days / 365)} 年` : `${days} 天`;
  if (!lines.length) return `【翻了近 ${label}的聊天原话，没找到说过「${keyword}」的地方：别装作记得】`;
  return `【翻了近 ${label}的聊天原话，说到「${keyword}」的（按时间排；这是当时的原话，不是现在）】\n${cut(lines.join('\n'))}`;
}

async function qMemories(keyword: string, presetId: string, todayKey: string): Promise<string> {
  const terms = keywordTerms(keyword);
  if (!terms.length) return '';
  let memos: NavigatorMemo[] = [];
  try { memos = (await db.navigatorMemos.toArray()).filter((m) => !isMetaMemo(m) && !isPromise(m) && memoVisibleTo(m, presetId)); } catch { memos = []; }
  const lines = memorySearchLines(memos, terms, todayKey, SEARCH_MAX_HITS, resolveNavigatorPreset(presetId, []).name);
  if (!lines.length) return `【翻了记下的关于他的事，没有和「${keyword}」有关的】`;
  return `【翻了记下的关于他的事，和「${keyword}」有关的】\n${cut(lines.join('\n'))}`;
}

function qWishes(): string {
  const list = activeWishes(6);
  if (!list.length) return '【没有进行中的愿望】';
  return `【愿望】\n${list.map((w) => { const p = wishProgress(w); return `- 「${w.title}」${p !== undefined ? `：离实现约 ${p}%` : '：还没评估过进度'}${w.steps?.length ? `，${w.steps.length} 个小步` : ''}`; }).join('\n')}`;
}

function qSummaries(todayKey: string): string {
  const list = recentSummaries(3);
  if (!list.length) return '【还没有写好的成长总结】';
  return `【最近的成长总结（只有数据，没有评语）】\n${list.map((s) => `- ${summaryFacts(s, todayKey)}`).join('\n')}`;
}

/** 执行一组查询，返回注入块（各自限长） */
export async function runQueries(queries: NavigatorQuery[], presetId: string): Promise<string[]> {
  const todayKey = toLocalDateKey();
  const out: string[] = [];
  for (const q of queries.slice(0, MAX_QUERIES_PER_TURN)) {
    try {
      switch (q.kind) {
        case 'activities': out.push(qActivities(q.days, q.keyword, todayKey)); break;
        case 'ledger': out.push(qLedger(q, todayKey)); break;
        case 'weeklyGoal': out.push(qWeeklyGoal(todayKey)); break;
        case 'countdowns': out.push(qCountdowns(todayKey)); break;
        case 'todo': out.push(qTodo(q.todoId, todayKey)); break;
        case 'tarot': out.push(await qTarot(q.days, todayKey)); break;
        case 'chats': out.push(await qChats(q.days, presetId, todayKey)); break;
        case 'wishes': out.push(qWishes()); break;
        case 'summaries': out.push(qSummaries(todayKey)); break;
        case 'chatSearch': out.push(await qChatSearch(q.keyword, q.days, presetId, todayKey)); break;
        case 'memories': out.push(await qMemories(q.keyword, presetId, todayKey)); break;
        case 'web': break; // 不在本地跑：回合里交给 navigatorWeb（见 runNavigatorTurn）
      }
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[navigator] 查询失败', q, e);
    }
  }
  return out;
}
