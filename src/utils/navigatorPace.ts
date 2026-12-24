/**
 * navigatorPace — 自适应节奏（第 38 批 p）：「性格」选「自适应」时，它有多主动不再是固定的一档，而是看你平时接不接。
 *
 * 以前只有三档（收着〔现在叫内敛〕 / 自然 / 外放），用户得自己猜哪档合适，而且合适的档会变。现在多一档「自适应」（没选过性格的人默认就是它）：
 *   · 看三样它主动起的头——它问的问题（ask）、它起的话头（topic，约定 / 话头 / 走神 / 旧事 / 近况 / 自己的事）、
 *     回完过一会儿补的那一句（after）——你接没接。
 *   · 接没接不另外花调用：就用每轮「读」已经判好的 answered（在回应 / 没接接着说自己的 / 换了话题），
 *     加几条本地事实（隔了多久才回、是不是只应了一声、回了多长）。读没读成的那一轮就不记。
 *   · 你明说的话（「你话好多」「别问了」「多跟我说说话」）当场算数，比看反应重得多。
 *   · 三路各记各的（接了 / 没接两个数），再向总体靠拢——证据少的那一路先借总体的判断。
 *     两周折半（口味会变），每路封顶（老账不压新账）。没证据时就是「自然」那一档，一个数不差。
 *   · 调的是四个旋钮：补一句的概率、起话头的概率、连问几轮才提醒「别再问」、心思露多少（经 temperamentOf 给 navigatorInner）。
 *     读空气照旧不归它管。自适应的时候旋钮不会拧到零（补一句最低还留一点），不然永远看不到你口味变了。
 * 账只记在这台设备的 localStorage 里（节流状态同口径：不上云、不进备份），只有次数和时间，没有聊天内容；
 * 「清空数据」时一起清（localCaches）。设置里看得到它现在摸到哪了，也能让它重新摸索。
 * 固定三档的行为和以前完全一样；账照记（换回「自适应」时不用从头摸）。
 */
import type { Settings } from '@/types';

// ── 性格（设置里的那一个分档） ──

/** 实际起作用的三档（自适应的时候由账本算出来落在哪一档） */
export type NavigatorTemperament = 'reserved' | 'natural' | 'open';
/** 设置里存的：自适应 + 三个固定档（存的值沿用第 38 批 p，界面上改叫「自适应 / 手动调整」） */
export type TemperamentSetting = 'auto' | NavigatorTemperament;
export const TEMPERAMENT_SETTINGS: TemperamentSetting[] = ['auto', 'reserved', 'natural', 'open'];
// @copy
export const TEMPERAMENT_LABELS: Record<TemperamentSetting, string> = { auto: '自适应', reserved: '内敛', natural: '自然', open: '外放' };
/** 手动调整时的三档（界面上点了「手动调整」才出来） */
export const MANUAL_TEMPERAMENTS: NavigatorTemperament[] = ['reserved', 'natural', 'open'];
/** 设置里先选的两项：自适应 / 手动调整 */
export type TemperamentMode = 'auto' | 'manual';
export const TEMPERAMENT_MODES: TemperamentMode[] = ['auto', 'manual'];
// @copy
export const TEMPERAMENT_MODE_LABELS: Record<TemperamentMode, string> = { auto: '自适应', manual: '手动调整' };
export const temperamentModeOf = (t: TemperamentSetting): TemperamentMode => (t === 'auto' ? 'auto' : 'manual');
// @copy
export const TEMPERAMENT_DESC: Record<TemperamentSetting, string> = {
  auto: '看你平时接不接它的问题、话头和补的那一句，自己慢慢调',
  reserved: '少主动：不补一句、少起话头，心思多半放在心里',
  natural: '像平常的朋友：偶尔回完再补一句、偶尔起个话头，心思该露的时候露',
  open: '更主动：常补一句、爱起话头，心思更外露',
};
/** 设置里选的是哪个（没选过 = 自适应） */
export const temperamentSettingOf = (settings: Pick<Settings, 'navigatorTemperament'>): TemperamentSetting => settings.navigatorTemperament ?? 'auto';

// ── 账本 ──

export type PaceChannelId = 'ask' | 'topic' | 'after';
export const PACE_CHANNELS: PaceChannelId[] = ['ask', 'topic', 'after'];
export type PaceCue = 'quiet' | 'noAsk' | 'more';
export type PaceWhy = 'picked' | 'ignored' | 'switched' | 'left' | PaceCue;

export interface PaceCounts { pos: number; neg: number }
export interface PacePending { presetId: string; at: number; kind: PaceChannelId }
export interface PaceLogItem { ts: number; ch: PaceChannelId | 'cue'; d: number; why: PaceWhy }

export interface PaceState {
  v: 1;
  ask: PaceCounts;
  topic: PaceCounts;
  after: PaceCounts;
  /** 衰减算到了哪个时刻 */
  at: number;
  /** 一共记过多少笔（判「还在摸索」） */
  seen: number;
  /** 它上一轮起的头，等他下一句来判接没接 */
  pending: PacePending | null;
  /** 他最近一次明说的话 */
  lastCue: { kind: PaceCue; ts: number } | null;
  /** 最近的几笔（只有路数、分量和缘由，没有内容）：设置里那句「最近 N 次里接了几次」用 */
  log: PaceLogItem[];
}

/** 两周前的反应只算一半 */
export const PACE_HALF_LIFE_MS = 14 * 86400_000;
/** 每一路最多留这么多「次」的分量：超了按比例缩，老账不压新账 */
export const PACE_CHANNEL_CAP = 24;
/** 总体的先验：相当于已经看过 4 次、接和没接各一半 */
const PRIOR = 4;
/** 单路向总体靠拢的强度（单路证据少时借总体的判断） */
const SHRINK = 4;
const LOG_KEEP = 24;
/** 起的头搁了两天还没等到下一句：不算了 */
const PENDING_STALE_MS = 48 * 3600_000;
/** 隔了这么久才回（和「接着聊」的 3 小时同口径）：算他当时走开了，不算当面不接 */
const LONG_GAP_MIN = 180;
/** 补的那一句过了这么久才有下一句：算没人接 */
const AFTER_GAP_MIN = 30;
/** 低于它算「偏收着」，高于它算「偏外放」 */
const RESERVED_BELOW = 0.32;
const OPEN_ABOVE = 0.72;
/** 记满这么多笔之前算「还在摸索」 */
export const PACE_EXPLORING_UNTIL = 6;

const zero = (): PaceCounts => ({ pos: 0, neg: 0 });
export const emptyPace = (now: number): PaceState => ({ v: 1, ask: zero(), topic: zero(), after: zero(), at: now, seen: 0, pending: null, lastCue: null, log: [] });

/** 衰减到 now（不到一小时不动，免得每次读都改一遍小数） */
export function decayPace(s: PaceState, now: number): PaceState {
  const dt = now - s.at;
  if (!(dt >= 3600_000)) return s;
  const f = Math.pow(0.5, dt / PACE_HALF_LIFE_MS);
  const sc = (c: PaceCounts): PaceCounts => ({ pos: c.pos * f, neg: c.neg * f });
  return { ...s, ask: sc(s.ask), topic: sc(s.topic), after: sc(s.after), at: now };
}

const capped = (c: PaceCounts): PaceCounts => {
  const m = c.pos + c.neg;
  if (m <= PACE_CHANNEL_CAP) return c;
  const f = PACE_CHANNEL_CAP / m;
  return { pos: c.pos * f, neg: c.neg * f };
};

const pushLog = (s: PaceState, item: PaceLogItem): PaceLogItem[] => [...s.log, item].slice(-LOG_KEEP);

/** 记一笔反应：delta > 0 接了，< 0 没接；分量 = |delta| */
export function addEvidence(s0: PaceState, ch: PaceChannelId, delta: number, now: number, why: PaceWhy): PaceState {
  if (!delta) return s0;
  const s = decayPace(s0, now);
  const c = s[ch];
  const next = capped(delta > 0 ? { pos: c.pos + delta, neg: c.neg } : { pos: c.pos, neg: c.neg - delta });
  return { ...s, [ch]: next, seen: s.seen + 1, log: pushLog(s, { ts: now, ch, d: delta, why }) };
}

/** 总体：三路合起来接的比例，带先验（没证据 = 0.5） */
export function overallLevel(s: PaceState): number {
  const p = s.ask.pos + s.topic.pos + s.after.pos;
  const n = s.ask.neg + s.topic.neg + s.after.neg;
  return (p + PRIOR / 2) / (p + n + PRIOR);
}

/** 单路：自己的账向总体靠拢（没证据 = 总体） */
export function channelLevel(s: PaceState, ch: PaceChannelId): number {
  const c = s[ch];
  return (c.pos + SHRINK * overallLevel(s)) / (c.pos + c.neg + SHRINK);
}

export const bandOf = (level: number): NavigatorTemperament => (level < RESERVED_BELOW ? 'reserved' : level > OPEN_ABOVE ? 'open' : 'natural');

// ── 接没接 ──

/** 「读」判的那一项（和 navigatorRead.ReadAnswered 同形；这里不引它，免得两个模块互相引） */
export type PaceAnswered = 'yes' | 'ignored' | 'switched' | 'na';

export interface ReactionInput {
  /** 这一轮读出来的；没读成（或沉下来那一轮不读）= null */
  answered: PaceAnswered | null;
  /** 他隔了多少分钟才回（距它上一条）；算不出就按起头的时刻算 */
  gapMinutes: number | null;
  /** 他只是应了一声 */
  shortAck: boolean;
  /** 他这一句有多少字（不算空白） */
  userChars: number;
  now: number;
}

/**
 * 它上一轮起的头，他这一句接没接。返回 null = 这一笔不记（没读成 / 读说它没起头 / 只应了一声 / 搁太久）。
 *   问题、话头：接了而且说得不短 +1，接了但短 +0.6，只应一声不记；当面没接 −1，换了话题 −0.6；隔了三小时以上才来、没接上的 −0.4。
 *   补的那一句：有回应 +1（哪怕一声「哈哈」）；当面没接 −0.5；过了半小时才有下一句 −0.3（多半是人已经走了，轻一点记）。
 */
export function judgeReaction(p: PacePending, r: ReactionInput): { delta: number; why: PaceWhy } | null {
  if (r.answered === null) return null;
  if (r.now - p.at > PENDING_STALE_MS) return null;
  const gap = r.gapMinutes ?? Math.max(0, (r.now - p.at) / 60_000);
  if (p.kind === 'after') {
    if (r.answered === 'yes') return { delta: 1, why: 'picked' };
    if (gap >= AFTER_GAP_MIN) return { delta: -0.3, why: 'left' };
    if (r.answered === 'ignored') return { delta: -0.5, why: 'ignored' };
    if (r.answered === 'switched') return { delta: -0.5, why: 'switched' };
    return null;
  }
  if (r.answered === 'yes') {
    if (r.shortAck) return null;
    return { delta: r.userChars >= 15 ? 1 : 0.6, why: 'picked' };
  }
  if (gap >= LONG_GAP_MIN) return { delta: -0.4, why: 'left' };
  if (r.answered === 'ignored') return { delta: -1, why: 'ignored' };
  if (r.answered === 'switched') return { delta: -0.6, why: 'switched' };
  return null;
}

export interface TurnSettleInput extends ReactionInput {
  presetId: string;
  /** 这一轮的回复起了什么头（没起 = null） */
  initiative: PaceChannelId | null;
  /** 他这一句是在直说它的节奏（见 cueForTurn）：这一句就不再当成「接没接」来判了，明说的算数 */
  cue?: PaceCue | null;
}

/** 这一轮结束：先判上一轮起的头接没接（或者记下他明说的），再记下这一轮起了什么头（没起就清空） */
export function settleTurn(s0: PaceState, i: TurnSettleInput): PaceState {
  let s = s0;
  const p = s.pending;
  if (i.cue) {
    s = applyCue(s, i.cue, i.now);
  } else if (p && p.presetId === i.presetId) {
    const j = judgeReaction(p, i);
    if (j) s = addEvidence(s, p.kind, j.delta, i.now, j.why);
  }
  return { ...s, pending: i.initiative ? { presetId: i.presetId, at: i.now, kind: i.initiative } : null };
}

/**
 * 补了一句之后：这一轮的回复里已经问了问题 / 起了话头的（刚记下的那一笔），接没接算在那上面；
 * 只有回复本身什么头都没起，才把补的这一句当成它起的头。
 */
export function noteAfterthought(s: PaceState, presetId: string, now: number): PaceState {
  const p = s.pending;
  if (p && p.presetId === presetId && p.kind !== 'after' && now - p.at < 10 * 60_000) return s;
  return { ...s, pending: { presetId, at: now, kind: 'after' } };
}

// ── 他明说的 ──

const CUE_MAX_CHARS = 18;
/**
 * 只认「整句就是这个意思」的短句：句首的招呼 / 「能不能」、句尾的语气词剥掉再比。长句里带到一嘴的不算（多半在说别人），
 * 也不认「别问了」「别提了」这种——那是在说「这事不想聊」，不是嫌它爱问。
 */
const CUE_HEAD = '(?:喂|哎呀?|诶|唉|拜托|求你了?|麻烦|请)?';
const CUE_YOU = '(?:你|妳|您)';
const CUE_CAN = '(?:能不能|可不可以|可以|能|就不能)?';
const CUE_TAIL = '(?:了|啦|吧|啊|呀|嘛|吗|哦|喔|好吗|好不好|好嘛|行吗|行不行|行不|可以吗|谢谢)*';
const cueRe = (body: string): RegExp => new RegExp(`^${CUE_HEAD}${body}${CUE_TAIL}$`);
const OFTEN = '(?:再|老|老是|总|总是|一直)';
/** 嫌它吵：「你话好多」「你好啰嗦」要带「你」（不带的可能在说自己）；祈使的（安静点 / 少说两句）不用 */
const QUIET_RES = [
  cueRe(`${CUE_YOU}(?:的)?(?:话|废话)(?:也|真的|真是)?(?:太|好|真|有点|这么|怎么这么|怎么那么)多`),
  cueRe(`${CUE_YOU}(?:真的|真是)?(?:好|太|真|有点|怎么这么)(?:吵|啰嗦|啰唆|烦人|聒噪|唠叨)`),
  cueRe(`${CUE_YOU}?${CUE_CAN}(?:少说(?:两句|几句|点|一点)|安静(?:点|一点|些|一会儿?|会儿|一下)|别(?:再)?(?:吵|啰嗦|啰唆|唠叨|烦我)|闭嘴|不要(?:再)?(?:吵|啰嗦|啰唆|唠叨|烦我))`),
];
/** 嫌它问：要有「老 / 总 / 一直 / 再」或者宾语「问题」；「你问题好多」要带「你」（不带的是在说事情问题多） */
const NOASK_RES = [
  cueRe(`${CUE_YOU}?${CUE_CAN}(?:别|不要|不用)${OFTEN}(?:问|追问|反问)(?:我)?(?:问题)?`),
  cueRe(`${CUE_YOU}?${CUE_CAN}(?:别|不要|不用)(?:问|追问|反问)(?:我)?问题`),
  cueRe(`${CUE_YOU}?${CUE_CAN}少问(?:我)?(?:点|一点|几句|两句|问题)?`),
  cueRe(`${CUE_YOU}(?:的)?问题(?:也|真的|真是)?(?:太|好|真|这么|怎么这么)多`),
  cueRe(`${CUE_YOU}?(?:怎么|干嘛|为什么)${OFTEN}(?:在)?(?:问|追问|反问)(?:我)?(?:问题)?`),
];
/**
 * 想让它多说点。「陪我聊聊」不算（那是这会儿想聊，不是嫌它平时话少）；「你怎么不说话」也不算
 * （多半是那一轮没回上、卡住了，不是口味）
 */
const MORE_RES = [
  cueRe(`${CUE_YOU}?${CUE_CAN}多(?:跟|和|陪)我(?:说说话|说说|说点话|聊聊天?|聊会儿?(?:天)?|讲讲)`),
  cueRe(`${CUE_YOU}?${CUE_CAN}(?:多说(?:点|一点|几句|两句)|多聊(?:点|一点|会儿?|几句)|多问问我|话多(?:一)?点)`),
];

/** 他这句是不是在直说它的节奏 */
export function detectPaceCue(text: string): PaceCue | null {
  const t = text.replace(/[\s，。、！!？?~～…·.,;；:：“”"'「」（）()]/g, '');
  if (!t || [...t].length > CUE_MAX_CHARS) return null;
  if (NOASK_RES.some((re) => re.test(t))) return 'noAsk';
  if (QUIET_RES.some((re) => re.test(t))) return 'quiet';
  if (MORE_RES.some((re) => re.test(t))) return 'more';
  return null;
}

/**
 * 这一轮认不认这句明说的话：要这一轮读成了，而且读出来不是在逗它（斗嘴时的「闭嘴」「你话好多」不当真）。
 * 沉下来的那一轮不读，所以那时候说的「别烦我」也不记——那是他难受，不是口味。
 */
export const cueForTurn = (text: string, r: { answered: PaceAnswered | null; wants: string | null }): PaceCue | null =>
  (r.answered === null || r.wants === 'tease' ? null : detectPaceCue(text));

/** 明说的比看反应重：往反方向的账先折半，再加上这一笔 */
const CUE_EFFECT: Record<PaceCue, Partial<Record<PaceChannelId, number>>> = {
  quiet: { after: -4, topic: -4, ask: -1.5 },
  noAsk: { ask: -4 },
  more: { after: 3, topic: 3, ask: 3 },
};

export function applyCue(s0: PaceState, cue: PaceCue, now: number): PaceState {
  let s = decayPace(s0, now);
  for (const ch of PACE_CHANNELS) {
    const d = CUE_EFFECT[cue][ch];
    if (!d) continue;
    const c = s[ch];
    const strong = Math.abs(d) >= 3;
    const next = d < 0
      ? { pos: strong ? c.pos * 0.5 : c.pos, neg: c.neg - d }
      : { pos: c.pos + d, neg: strong ? c.neg * 0.5 : c.neg };
    s = { ...s, [ch]: capped(next) };
  }
  return { ...s, seen: s.seen + 1, lastCue: { kind: cue, ts: now }, log: pushLog(s, { ts: now, ch: 'cue', d: cue === 'more' ? 1 : -1, why: cue }) };
}

// ── 旋钮 ──

export interface PaceKnobs {
  setting: TemperamentSetting;
  /** 实际落在哪一档（心思露多少看它） */
  band: NavigatorTemperament;
  /** 回完再补一句的概率 */
  afterthought: number;
  /** 这一轮放不放「起」的那一条的概率 */
  slot: number;
  /** 连着问了几轮就提醒「别再问」：1 = 他不太接问题（刚问过就别再问）/ 2 = 平常 / 3 = 他爱接 */
  askLimit: 1 | 2 | 3;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));
/** 自适应时补一句的概率：0 → 5%（留一点，好知道口味变没变）、0.5 → 25%（= 自然）、1 → 50%（= 外放） */
export const afterthoughtAt = (level: number): number => (level <= 0.5 ? lerp(0.05, 0.25, level / 0.5) : lerp(0.25, 0.5, (level - 0.5) / 0.5));
/** 自适应时起话头的概率：0 → 40%、0.5 以上 → 100%（= 自然 / 外放） */
export const slotAt = (level: number): number => (level >= 0.5 ? 1 : lerp(0.4, 1, level / 0.5));
export const askLimitAt = (level: number): 1 | 2 | 3 => (level < RESERVED_BELOW ? 1 : level > OPEN_ABOVE ? 3 : 2);

/** 固定三档：和第 36 批定的一个数不差 */
const FIXED: Record<NavigatorTemperament, Pick<PaceKnobs, 'afterthought' | 'slot' | 'askLimit'>> = {
  reserved: { afterthought: 0, slot: 0.5, askLimit: 2 },
  natural: { afterthought: 0.25, slot: 1, askLimit: 2 },
  open: { afterthought: 0.5, slot: 1, askLimit: 2 },
};

export function knobsFor(setting: TemperamentSetting, state: PaceState, now: number): PaceKnobs {
  if (setting !== 'auto') return { setting, band: setting, ...FIXED[setting] };
  const s = decayPace(state, now);
  return {
    setting,
    band: bandOf(overallLevel(s)),
    afterthought: afterthoughtAt(channelLevel(s, 'after')),
    slot: slotAt(channelLevel(s, 'topic')),
    askLimit: askLimitAt(channelLevel(s, 'ask')),
  };
}

// ── 这一轮的回复起没起话头 ──

const bigrams = (t: string): Set<string> => {
  const c = t.replace(/[^一-鿿\w]/g, '');
  const g = new Set<string>();
  for (let i = 0; i < c.length - 1; i++) g.add(c.slice(i, i + 2));
  return g;
};

/**
 * 递给模型的那条「起」（或它自己的事）在回复里出现了没有：短的看原样出现，长的看字面重合三成以上
 * （和「旧事提没提」「心思露没露」同一把尺子）。
 */
export function raisedTopic(replyText: string, probes: readonly string[]): boolean {
  const text = replyText.trim();
  if (!text) return false;
  let tb: Set<string> | null = null;
  for (const raw of probes) {
    const p = (raw ?? '').trim();
    if ([...p].length < 2) continue;
    if ([...p].length <= 6) { if (text.includes(p)) return true; continue; }
    const a = bigrams(p);
    if (a.size < 2) continue;
    tb = tb ?? bigrams(text);
    let hit = 0;
    for (const g of a) if (tb.has(g)) hit++;
    if (hit / a.size >= 0.3) return true;
  }
  return false;
}

// ── 设置里看得到的那几行 ──

export type PaceTendency = 'often' | 'sometimes' | 'rarely' | 'unknown';
// @copy
const CHANNEL_LABEL: Record<PaceChannelId, string> = { ask: '它问的问题', topic: '它起的话头', after: '它补的那一句' };
// @copy
const TENDENCY_TEXT: Record<PaceTendency, string> = { often: '常接', sometimes: '有时接', rarely: '不太接', unknown: '还没数' };
// @copy
const BAND_LABEL: Record<NavigatorTemperament, string> = { reserved: '偏内敛', natural: '自然', open: '偏外放' };

export interface PaceReadout {
  band: NavigatorTemperament;
  bandLabel: string;
  /** 记的还少、也还没偏到哪一边：先按「自然」来 */
  exploring: boolean;
  channels: Array<{ id: PaceChannelId; label: string; tendency: PaceTendency; text: string }>;
  /** 一两句人话：现在为什么是这样 */
  summary: string;
}

const tendencyOf = (c: PaceCounts): PaceTendency => {
  const m = c.pos + c.neg;
  if (m < 2) return 'unknown';
  const r = c.pos / m;
  return r >= 0.65 ? 'often' : r <= 0.35 ? 'rarely' : 'sometimes';
};

// @copy
export function paceReadout(state: PaceState, now: number): PaceReadout {
  const s = decayPace(state, now);
  const band = bandOf(overallLevel(s));
  // 「还在摸索」只在它确实还照「自然」来的时候说：记得少但已经偏到一边了（一上来就连着不接 / 他明说过），就照偏的那边说
  const exploring = s.seen < PACE_EXPLORING_UNTIL && band === 'natural';
  const reacts = s.log.filter((l) => l.ch !== 'cue');
  const picked = reacts.filter((l) => l.d > 0).length;
  const missed = reacts.length - picked;
  const counts = reacts.length ? `最近它起头的 ${reacts.length} 次里，你接了 ${picked} 次、没接 ${missed} 次。` : '';
  const cueFresh = s.lastCue && now - s.lastCue.ts < PACE_HALF_LIFE_MS ? s.lastCue.kind : null;
  const cueSaid = cueFresh === 'quiet' ? '你说过嫌它话多' : cueFresh === 'noAsk' ? '你说过让它别老问' : cueFresh === 'more' ? '你说过想让它多说点' : '';
  // 他明说的话和现在偏的方向一致：缘由就说这句话（比「你多半没接」准）；不一致的只在后面提一句「它记着」
  const cueLeads = cueFresh !== null && (cueFresh === 'more' ? band === 'open' : band === 'reserved');
  const lead = exploring ? '还在摸索：先照「自然」来，再聊几天就有数了。'
    : band === 'reserved' ? (cueLeads ? `${cueSaid}，所以它收敛一点：少问、少补一句。` : '它起的头你多半没接，所以它少问、少补一句。')
      : band === 'open' ? (cueLeads ? `${cueSaid}，所以它放开了一点。` : '它起的头你常接，所以它放开了一点。')
        : '你有时接有时不接，它照平常的来。';
  const cueNote = cueSaid && !cueLeads ? `${cueSaid}，它记着。` : '';
  return {
    band,
    bandLabel: BAND_LABEL[band],
    exploring,
    channels: PACE_CHANNELS.map((id) => { const tendency = tendencyOf(s[id]); return { id, label: CHANNEL_LABEL[id], tendency, text: TENDENCY_TEXT[tendency] }; }),
    summary: [lead, counts, cueNote].filter(Boolean).join(''),
  };
}

// ── 存取（localStorage；读不了 / 坏了就当空账） ──

export const PACE_STORE_KEY = 'velvet.navPace.v1';

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const countsOf = (v: unknown): PaceCounts => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return capped({ pos: num(o.pos), neg: num(o.neg) });
};
const isChannel = (v: unknown): v is PaceChannelId => v === 'ask' || v === 'topic' || v === 'after';
const isCue = (v: unknown): v is PaceCue => v === 'quiet' || v === 'noAsk' || v === 'more';

/** 把存着的东西收拾成一份合法的账（字段缺了 / 类型不对的按空算） */
export function sanitizePace(raw: unknown, now: number): PaceState {
  if (!raw || typeof raw !== 'object') return emptyPace(now);
  const o = raw as Record<string, unknown>;
  if (o.v !== 1) return emptyPace(now);
  const p = o.pending as Record<string, unknown> | null | undefined;
  const c = o.lastCue as Record<string, unknown> | null | undefined;
  const at = num(o.at);
  return {
    v: 1,
    ask: countsOf(o.ask),
    topic: countsOf(o.topic),
    after: countsOf(o.after),
    // 时钟被调回去过（at 在未来）：从现在重新算，不然要等到那一天才开始衰减
    at: at > 0 && at <= now ? at : now,
    seen: Math.floor(num(o.seen)),
    pending: p && typeof p.presetId === 'string' && isChannel(p.kind) && num(p.at) > 0 ? { presetId: p.presetId, at: num(p.at), kind: p.kind } : null,
    lastCue: c && isCue(c.kind) && num(c.ts) > 0 ? { kind: c.kind, ts: num(c.ts) } : null,
    log: Array.isArray(o.log)
      ? (o.log as Array<Record<string, unknown>>)
          .filter((l) => l && (isChannel(l.ch) || l.ch === 'cue') && typeof l.d === 'number' && Number.isFinite(l.d) && num(l.ts) > 0 && typeof l.why === 'string')
          .slice(-LOG_KEEP)
          .map((l) => ({ ts: num(l.ts), ch: l.ch as PaceLogItem['ch'], d: l.d as number, why: l.why as PaceWhy }))
      : [],
  };
}

export function loadPace(now: number = Date.now()): PaceState {
  try {
    const raw = localStorage.getItem(PACE_STORE_KEY);
    return raw ? sanitizePace(JSON.parse(raw), now) : emptyPace(now);
  } catch {
    return emptyPace(now);
  }
}

export function savePace(s: PaceState): void {
  try { localStorage.setItem(PACE_STORE_KEY, JSON.stringify(s)); } catch { /* 存不了：这一笔就不记 */ }
}

/** 重新摸索：账清零，回到「自然」 */
export function resetPace(): void {
  try { localStorage.removeItem(PACE_STORE_KEY); } catch { /* 没东西可清 */ }
}

// ── 给 store 用的几个入口（读账 → 改 → 存） ──

/** 这一轮用的旋钮 */
export function paceKnobs(settings: Pick<Settings, 'navigatorTemperament'>, now: number = Date.now()): PaceKnobs {
  const setting = temperamentSettingOf(settings);
  return knobsFor(setting, setting === 'auto' ? loadPace(now) : emptyPace(now), now);
}

/** 实际起作用的是哪一档（心思的强度用；自适应时由账本算） */
export const temperamentOf = (settings: Pick<Settings, 'navigatorTemperament'>, now: number = Date.now()): NavigatorTemperament => paceKnobs(settings, now).band;

/**
 * 从「自适应」切到「手动调整」时先选中哪一档：自适应此刻落在的那一档（还没摸出来就是「自然」），切过去它的表现不会突变。
 * 本来就是手动的，原样返回。
 */
export function manualTemperamentFrom(current: TemperamentSetting, now: number = Date.now()): NavigatorTemperament {
  return current === 'auto' ? temperamentOf({ navigatorTemperament: 'auto' }, now) : current;
}

/**
 * 一轮回完之后记账：他这一句对上一轮起的头接没接（或者明说了什么），这一轮又起了什么头。
 * 返回这一轮认下的那句明说的话（没有 = null）。
 */
export function paceAfterTurn(i: ReactionInput & { presetId: string; initiative: PaceChannelId | null; userText: string; wants: string | null }): PaceCue | null {
  const before = loadPace(i.now);
  const cue = cueForTurn(i.userText, i);
  if (!before.pending && !i.initiative && !cue) return null;
  savePace(settleTurn(before, { ...i, cue }));
  return cue;
}

/** 补的那一句发出去了 */
export function paceNoteAfterthought(presetId: string, now: number = Date.now()): void {
  savePace(noteAfterthought(loadPace(now), presetId, now));
}
