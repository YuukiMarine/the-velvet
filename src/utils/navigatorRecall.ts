/**
 * 助手怎么取用记忆（第 38 批重做）——纯函数；库的读写、约定的口径在 navigatorMemory。
 *
 * 以前（第 26 批）：每轮打分挑 ≤6 条贴在用户这句话前面——
 *   · 相关度带「字级兜底」：两句话共三个字就算相关（「我今天想吃面」和「用户在准备面试」共「面」「今」「天」…）；
 *   · 「近 7 天保底 ≤2 条」不管相不相关都塞；
 *   · 话头（followUp）贴上去就清掉，模型没问也算问过。
 * 结果就是用户说的那样：问一句话，带出来一堆不相干的事，跟随机塞的一样。
 *
 * 现在分三路，各管各的：
 *   ① 常驻清单：最要紧的记忆（置顶 → 重要度 → 新旧，约 1.2k token）每轮都在，放在人格规范后面当背景——
 *      模型本来就该「一直知道」这些，不必等用户碰巧说到同一个词。一天内基本不变，吃前缀缓存。
 *   ② 沾边的：只认实词 / 线索词命中（见 textTokens.contentTokens），按稀有度加权，够分才算；最多 4 条，贴在这一轮的素材里。
 *      没对上就一条都不贴——宁可少，不凑数。「猫」「药」这种单字只和归档器写的单字线索词对。
 *   ③ 话头：走闲聊位（和约定、走神、旧事、近况排队，一轮只出一条），真问出口了才清，最多给两次机会。
 * 界面上的「想起了 x 件事」只挂 ②，以及回复里确实用到的 ①；默认不显示（设置里可以打开）。
 */
import type { NavigatorMemo } from '@/types';
import { CJK, contentTokens, queryChars, soloChars, STOP_CHAR } from '@/utils/textTokens';
import { estTokens, type ContextSize } from '@/utils/navigatorThread';
import { keyOfDate, shortMD } from '@/utils/navigatorClock';
import { aboutUser, isAskOnly, memoFact } from '@/utils/navigatorWho';

/** 去空白与标点后的小写文本（查重用） */
export const normalizeMemoText = (t: string): string => t.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '').replace(/^用户/, '');

const tsOf = (v: Date | string | number | undefined): number => {
  if (v === undefined) return 0;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};

// ── 索引 ──

export interface MemoIndex {
  memos: NavigatorMemo[];
  /** id → 这条记忆的实词（正文 + 线索词） */
  toks: Map<string, Set<string>>;
  /** id → 线索词（归档器写的「聊到什么时该想起这条」；命中加权） */
  cues: Map<string, Set<string>>;
  /** 词 → 多少条记忆里有它 */
  df: Map<string, number>;
  /** 三个字以上的线索词（「键盘侠」「下雨天」）：分词切不出这么长的，查询时按原文里有没有这几个字来对 */
  phrases: Set<string>;
  N: number;
}

export function buildMemoIndex(memos: NavigatorMemo[]): MemoIndex {
  const toks = new Map<string, Set<string>>();
  const cues = new Map<string, Set<string>>();
  const df = new Map<string, number>();
  const phrases = new Set<string>();
  for (const m of memos) {
    // 线索词：两个字起；单字的只收实字（「猫」收，「的」不收）
    const cueSet = new Set((m.cues ?? []).map((c) => c.toLowerCase().trim()).filter((c) => c.length >= 2 || (c.length === 1 && CJK.test(c) && !STOP_CHAR.has(c))));
    const set = new Set<string>([...contentTokens(m.text), ...cueSet]);
    for (const c of cueSet) for (const t of contentTokens(c)) set.add(t);
    for (const c of cueSet) if (c.length >= 3) phrases.add(c);
    toks.set(m.id, set);
    cues.set(m.id, cueSet);
    set.forEach((t) => df.set(t, (df.get(t) ?? 0) + 1));
  }
  return { memos, toks, cues, df, phrases, N: memos.length };
}

/** 平滑的 idf：记忆库很小时（N=1、2）经典公式会塌到接近 0 */
const idf = (n: number, N: number): number => Math.log(1 + (N + 1) / (n + 0.5));

/**
 * 够这个分才算「沾边」。一个只在这条记忆里出现的词 = 1 分；同一个词出现在两三条记忆里，每条约 0.75——也过；
 * 再多就不够了（那个词在这个人的记忆里太常见，单凭它分不出说的是哪件事）。前两句话里的词减半：单凭它过不了，除非是线索词。
 */
export const STRICT_MATCH = 0.7;
/** 线索词命中的加权 */
const CUE_BOOST = 1.5;
/** 出现在这么多条以上记忆里的词算「常见」：单个最多给 0.5，要两个一起才够（线索词也一样） */
const DF_COMMON = 4;
const COMMON_CAP = 0.5;

export interface LexicalHit { score: number; hits: string[] }

/**
 * 一条记忆和一组查询词的相关度：命中的实词按稀有度（归一到「全库只有一条有它」= 1）相加；线索词 ×1.5；
 * 查询词自带权重（这一句 1、前两句 0.5）。「键盘侠」同时命中「键盘侠」「键盘」「盘侠」时只算最长的那个。
 */
export function lexicalScore(query: Map<string, number>, memoId: string, index: MemoIndex): LexicalHit {
  const set = index.toks.get(memoId);
  if (!set || !query.size) return { score: 0, hits: [] };
  const cueSet = index.cues.get(memoId);
  const matched: string[] = [];
  set.forEach((t) => { if (query.has(t)) matched.push(t); });
  if (!matched.length) return { score: 0, hits: [] };
  matched.sort((a, b) => b.length - a.length);
  const top = idf(1, index.N);
  const hits: string[] = [];
  let score = 0;
  for (const t of matched) {
    if (hits.some((h) => h.length > t.length && h.includes(t))) continue;
    const n = index.df.get(t) ?? 1;
    const base = (idf(n, index.N) / top) * (cueSet?.has(t) ? CUE_BOOST : 1);
    const w = (query.get(t) ?? 0) * (n > DF_COMMON ? Math.min(base, COMMON_CAP) : base);
    if (w <= 0) continue;
    score += w;
    hits.push(t);
  }
  return { score, hits };
}

/**
 * 这一句（权重 1）+ 之前几句用户的话（权重 0.5：指代「那个考试」才接得上）→ 查询词。
 * 给了 index 就把库里三个字以上的线索词也按原文对一遍（「键盘侠」分词会切成「键盘 / 侠」，按词对不上）。
 */
export function queryOf(text: string, prevUser: string[] = [], index?: MemoIndex): Map<string, number> {
  const q = new Map<string, number>();
  const toks = (s: string): string[] => {
    // 单字只会和单字线索词对上（记忆正文不出单字）
    const out = withKin([...contentTokens(s), ...soloChars(s)]);
    if (index?.phrases.size) {
      const flat = s.toLowerCase().replace(/\s+/g, '');
      index.phrases.forEach((p) => { if (flat.includes(p)) out.push(p); });
    }
    return out;
  };
  for (const t of prevUser.slice(-2).flatMap(toks)) q.set(t, 0.5);
  for (const t of toks(text)) q.set(t, 1);
  return q;
}

/** 亲属的几种叫法算同一个词（只在查询这头展开）：「我妈」「老妈」「母亲」都对得上记忆里写的「妈妈」 */
const KIN_GROUPS: string[][] = [
  ['妈妈', '母亲', '老妈', '妈'], ['爸爸', '父亲', '老爸', '爸'], ['哥哥', '哥'], ['姐姐', '姐'], ['弟弟', '弟'], ['妹妹', '妹'],
  ['老公', '丈夫'], ['老婆', '妻子', '媳妇'], ['男朋友', '男友'], ['女朋友', '女友'], ['外公', '姥爷'], ['外婆', '姥姥'],
];
function withKin(tokens: string[]): string[] {
  const have = new Set(tokens);
  for (const group of KIN_GROUPS) {
    if (group.some((w) => have.has(w))) for (const w of group) have.add(w);
  }
  return [...have];
}

export interface MemoMatch {
  memo: NavigatorMemo;
  score: number;
  hits: string[];
  /** 光凭这一句就够分（false = 靠前两句的话题带出来的：照样贴给模型，但不算「这句话想起了它」） */
  direct: boolean;
}

/**
 * 「读」给的检索线索（第 38 批 q）：它先读懂这句在说什么（topic），再写两三个找旧事用的词（keys，把「她」「那个」换成具体的）。
 * 关键词对不上原话的时候（换了说法、用了指代），靠这几个词接上。
 */
export interface ReadCue { topic?: string; keys?: string[] }
/** keys 和这一句同权（是这句话的意思，算「这句话想起了它」）；topic 是复述，权重低一点，单凭一个常见词过不了 */
const READ_KEY_WEIGHT = 1;
const READ_TOPIC_WEIGHT = 0.75;
function withReadCue(q: Map<string, number>, cue: ReadCue | undefined, index: MemoIndex): Map<string, number> {
  if (!cue) return q;
  const out = new Map(q);
  const put = (t: string, w: number) => { if ((out.get(t) ?? 0) < w) out.set(t, w); };
  for (const t of queryOf(cue.topic ?? '', [], index).keys()) put(t, READ_TOPIC_WEIGHT);
  for (const k of cue.keys ?? []) for (const t of queryOf(k, [], index).keys()) put(t, READ_KEY_WEIGHT);
  return out;
}

/** ② 沾边的记忆：够分的按分数排（同分看重要度、新旧），同文只留一条，最多 max 条；cue = 「读」给的检索线索（可选） */
export function matchMemos(index: MemoIndex, text: string, prevUser: string[] = [], max = 4, cue?: ReadCue): MemoMatch[] {
  const q = withReadCue(queryOf(text, prevUser, index), cue, index);
  if (!q.size) return [];
  const own = prevUser.length ? withReadCue(queryOf(text, [], index), cue, index) : q;
  const out: MemoMatch[] = [];
  for (const memo of index.memos) {
    const { score, hits } = lexicalScore(q, memo.id, index);
    if (score < STRICT_MATCH) continue;
    out.push({ memo, score, hits, direct: own === q || lexicalScore(own, memo.id, index).score >= STRICT_MATCH });
  }
  out.sort((a, b) => b.score - a.score || b.memo.importance - a.memo.importance || tsOf(b.memo.createdAt) - tsOf(a.memo.createdAt));
  const seen = new Set<string>();
  return out.filter((x) => { const k = normalizeMemoText(x.memo.text); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
}

/**
 * 「忘掉那条」的候选（给分诊认 id 用，不贴给表演）：这里可以松——沾边的在前，再按「实词 + 字级」补到 max 条。
 * 用户说「考研那事别提了」，记忆写的是「用户在准备研究生考试」：实词对不上，共着的「考」「研」两个字也能把它带进候选。
 */
export function forgetCandidates(index: MemoIndex, text: string, strict: MemoMatch[], max = 8): NavigatorMemo[] {
  const out: NavigatorMemo[] = strict.map((s) => s.memo);
  const have = new Set(out.map((m) => m.id));
  const q = queryOf(text, [], index);
  const qc = new Set(queryChars(text));
  if (!q.size && !qc.size) return out.slice(0, max);
  const loose: Array<{ memo: NavigatorMemo; score: number }> = [];
  for (const memo of index.memos) {
    if (have.has(memo.id)) continue;
    let score = lexicalScore(q, memo.id, index).score;
    let charHits = 0;
    for (const c of queryChars(memo.text + (memo.cues ?? []).join(''))) if (qc.has(c)) charHits++;
    score += Math.min(1, charHits * 0.3);
    if (score >= 0.6) loose.push({ memo, score });
  }
  loose.sort((a, b) => b.score - a.score || tsOf(b.memo.createdAt) - tsOf(a.memo.createdAt));
  for (const x of loose) { if (out.length >= max) break; out.push(x.memo); }
  return out.slice(0, max);
}

// ── ① 常驻清单 ──

export const ROSTER_BUDGET_TOKENS = 1200;
export const ROSTER_MAX = 40;
/** 问候里带的那份小一点（开场不需要全套） */
export const ROSTER_GREET_TOKENS = 500;

/** 常驻清单的一份大小：token 预算 + 条数上限 */
export interface RosterSize { tokens: number; max: number }
/**
 * 常驻清单跟着「对话记多长」放大（第 38 批 q）：带的原话越多，模型越撑得住，一直记得的事也该多带一些——
 * 像 Agents.md 那样整份带上，不靠碰巧对上词。精简档保持原来的 1.2k / 40 条。
 */
export const ROSTER_BY_CONTEXT: Record<ContextSize, RosterSize> = {
  compact: { tokens: ROSTER_BUDGET_TOKENS, max: ROSTER_MAX },
  // 一条记忆 ≤40 字，连同日期 / 情绪约 45 token：预算按「装得下条数上限」给，真正卡住的是条数
  standard: { tokens: 3600, max: 80 },
  long: { tokens: 6300, max: 140 },
};
export const ROSTER_GREET: RosterSize = { tokens: ROSTER_GREET_TOKENS, max: ROSTER_MAX };

const memoCost = (m: NavigatorMemo): number => estTokens(m.text) + estTokens(m.colorHint ?? '') + 12;

/** 置顶 → 重要度 → 新旧，装到预算满；同文只留一条。置顶的不受预算限制（只受条数上限） */
export function pickRoster(memos: NavigatorMemo[], budgetTokens: number = ROSTER_BUDGET_TOKENS, max: number = ROSTER_MAX): NavigatorMemo[] {
  const ranked = [...memos].sort((a, b) =>
    Number(!!b.pinned) - Number(!!a.pinned) || b.importance - a.importance || tsOf(b.createdAt) - tsOf(a.createdAt) || a.id.localeCompare(b.id));
  const out: NavigatorMemo[] = [];
  const seen = new Set<string>();
  let used = 0;
  for (const m of ranked) {
    if (out.length >= max) break;
    if (isAskOnly(m) && !m.pinned) continue; // 只留了一句话头的：不是关于他的事实，说到同一件事时再带出来
    const key = normalizeMemoText(m.text);
    if (!key || seen.has(key)) continue;
    const cost = memoCost(m);
    if (!m.pinned && used + cost > budgetTokens) continue; // 这条太长装不下：后面短的还能装
    seen.add(key);
    used += cost;
    out.push(m);
  }
  return out;
}

/** 一行记忆：（哪天记的）正文（提起时的情绪）+ 调用方给的附注（约定的口径）。正文写明是谁的（navigatorWho）；self = 当前助手的名字 */
export function memoLine(m: NavigatorMemo, note = '', self = ''): string {
  const day = shortMD(keyOfDate(new Date(m.createdAt)));
  return `- （${day} 记${m.pinned ? '·置顶' : ''}）${memoFact(m, self)}${m.colorHint ? `（${m.colorHint}）` : ''}${note}`;
}

export const ROSTER_HEAD = '【关于用户的记忆（你一直记得的、他的事，不是你的事。是背景，不是话题：他说到相关的再自然用上；不要主动罗列，不要每次都提，更不要一口气提好几条）】';
export const MATCH_HEAD = '【和这句话沾边的记忆（也是他的事；上面清单里的 / 更早记下的，像老朋友那样顺口带出，用不上就不用）】';

// ── 回复用没用到 ──

/**
 * 回复里确实用到了哪些记忆：回复和这条记忆共着的实词里，要有**用户这句话里没有的**——
 * 只共着用户刚说过的词，分不清是在接他的话还是想起了旧事，不算。
 */
export function usedMemoIds(index: MemoIndex, replyText: string, userText: string, candidates: NavigatorMemo[], max = 4): string[] {
  const reply = contentTokens(replyText);
  if (!reply.length) return [];
  const said = new Set(contentTokens(userText));
  const q = new Map<string, number>();
  for (const t of reply) if (!said.has(t)) q.set(t, 1);
  if (!q.size) return [];
  const scored: Array<{ id: string; score: number }> = [];
  for (const m of candidates) {
    const { score } = lexicalScore(q, m.id, index);
    if (score >= STRICT_MATCH) scored.push({ id: m.id, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((x) => x.id);
}

// ── ③ 话头 ──

/** 话头留多久：过了这么多天还没问出口就算了 */
export const FOLLOWUP_KEEP_DAYS = 21;
/** 交给模型几次都没问就作废 */
export const FOLLOWUP_MAX_OFFERS = 2;
/** 两次之间至少隔这么久 */
export const FOLLOWUP_GAP_MS = 6 * 3600_000;

/** 挑一条现在可以问的话头：最近记下的优先；刚给过机会的先歇着 */
export function pickFollowUp(memos: NavigatorMemo[], now: number = Date.now()): NavigatorMemo | null {
  const ok = memos.filter((m) => {
    if (!m.followUp || !m.followUp.trim() || m.muted) return false;
    if (now - tsOf(m.createdAt) > FOLLOWUP_KEEP_DAYS * 86400_000) return false;
    if ((m.followUpOffered ?? 0) >= FOLLOWUP_MAX_OFFERS) return false;
    if ((m.followUpOffered ?? 0) > 0 && m.lastRecalledAt && now - tsOf(m.lastRecalledAt) < FOLLOWUP_GAP_MS) return false;
    return true;
  });
  if (!ok.length) return null;
  ok.sort((a, b) => tsOf(b.createdAt) - tsOf(a.createdAt));
  return ok[0];
}

export function followUpLine(m: NavigatorMemo, self = ''): string {
  const day = shortMD(keyOfDate(new Date(m.createdAt)));
  const from = isAskOnly(m) ? `${day} 聊完` : `${day} 聊到「${aboutUser(m.text.slice(0, 40), self)}」时`;
  return `【可以顺口问一句（${from}留下的话头，问的是他的事；只问这一次，他正说着别的事就先不问）】${m.followUp}`;
}

/**
 * 这段回复是不是把话头问出口了：有问句，而且和话头共着实词；
 * 换了个说法问的（「出差的日子定了没」→「那趟差定了哪天走？」）实词对不上，共着两个以上的实字也算。
 * 只在话头真的递给了模型的那一轮才调，所以可以松一点——宁可当它问过了，也不要追着再问一遍。
 */
export function askedFollowUp(replyText: string, followUp: string): boolean {
  if (!/[？?]/.test(replyText)) return false;
  const want = contentTokens(followUp);
  const got = new Set(contentTokens(replyText));
  if (want.some((t) => got.has(t))) return true;
  const wantChars = queryChars(followUp);
  if (!want.length && wantChars.length < 2) return true; // 话头里抠不出东西：有问句就当问了
  const gotChars = new Set(queryChars(replyText));
  return wantChars.filter((c) => gotChars.has(c)).length >= 2;
}
