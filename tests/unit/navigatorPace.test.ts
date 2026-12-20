import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 自适应节奏（第 38 批 p · navigatorPace）：
 *   · 纯逻辑：账本（接了 / 没接、衰减、封顶、向总体靠拢）、接没接的判定、他明说的话、四个旋钮、设置里的读数；
 *   · 存取：localStorage 里的账（这里用一个假的）；
 *   · 接进「读」之后：本地事实 / 提醒里多出来的那几句（askLimit），缺省时和以前一个字不差。
 */
const world = vi.hoisted(() => ({ calls: [] as Array<Array<{ role: string; content: string }>> }));

vi.mock('@/db', () => ({ db: { navigatorSessions: { get: async () => undefined, update: async () => 0 } } }));
vi.mock('@/utils/aiClient', () => ({
  getAIConfig: () => ({ baseUrl: 'x', apiKey: 'k', model: 'm' }),
  getAssistantAIConfig: () => null,
  chatComplete: async (_cfg: unknown, messages: Array<{ role: string; content: string }>) => {
    world.calls.push(messages);
    return '{"topic":"在说今天","wants":"talk","answered":"na","needAsk":null,"react":"嗯","unsaid":null,"mood":null}';
  },
}));

import {
  PACE_CHANNEL_CAP, PACE_EXPLORING_UNTIL, PACE_HALF_LIFE_MS, PACE_STORE_KEY, TEMPERAMENT_DESC, TEMPERAMENT_LABELS, TEMPERAMENT_SETTINGS,
  MANUAL_TEMPERAMENTS, TEMPERAMENT_MODES, TEMPERAMENT_MODE_LABELS, temperamentModeOf, manualTemperamentFrom,
  addEvidence, afterthoughtAt, applyCue, askLimitAt, bandOf, channelLevel, cueForTurn, decayPace, detectPaceCue, emptyPace, judgeReaction,
  knobsFor, loadPace, noteAfterthought, overallLevel, paceAfterTurn, paceKnobs, paceNoteAfterthought, paceReadout, raisedTopic, resetPace,
  sanitizePace, savePace, settleTurn, slotAt, temperamentOf, temperamentSettingOf,
  type PaceChannelId, type PacePending, type PaceState, type ReactionInput,
} from '@/utils/navigatorPace';
import { _readForTest, buildLocalFacts, hintsBlock, type LocalTurnFacts } from '@/utils/navigatorRead';
import { _DATA_CACHE_KEYS_FOR_TEST } from '@/utils/localCaches';
import { trialFocusing } from '@/utils/navigatorTrial';
import { newFocusRun, newRestRun } from '@/utils/trial';
import type { Settings } from '@/types';

const T0 = new Date(2026, 11, 20, 10, 0, 0).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** 假的 localStorage（节点环境里没有） */
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  world.calls.length = 0;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
});

const many = (s: PaceState, ch: PaceChannelId, delta: number, n: number, now = T0): PaceState => {
  let out = s;
  for (let i = 0; i < n; i++) out = addEvidence(out, ch, delta, now, delta > 0 ? 'picked' : 'ignored');
  return out;
};
const react = (over: Partial<ReactionInput> = {}): ReactionInput => ({ answered: 'yes', gapMinutes: 1, shortAck: false, userChars: 20, now: T0 + MIN, ...over });
const pend = (kind: PaceChannelId, at = T0): PacePending => ({ presetId: 'builtin-cat', at, kind });

describe('性格这一档', () => {
  it('没选过 = 自适应；选过的照旧', () => {
    expect(temperamentSettingOf({})).toBe('auto');
    expect(temperamentSettingOf({ navigatorTemperament: 'auto' })).toBe('auto');
    expect(temperamentSettingOf({ navigatorTemperament: 'reserved' })).toBe('reserved');
    expect(TEMPERAMENT_SETTINGS).toEqual(['auto', 'reserved', 'natural', 'open']);
    for (const v of TEMPERAMENT_SETTINGS) { expect(TEMPERAMENT_LABELS[v]).toBeTruthy(); expect(TEMPERAMENT_DESC[v]).toBeTruthy(); }
  });

  it('界面上是两项：自适应 / 手动调整；手动才有三档，收着改叫内敛', () => {
    expect(TEMPERAMENT_MODES).toEqual(['auto', 'manual']);
    expect(TEMPERAMENT_MODES.map((m) => TEMPERAMENT_MODE_LABELS[m])).toEqual(['自适应', '手动调整']);
    expect(MANUAL_TEMPERAMENTS.map((v) => TEMPERAMENT_LABELS[v])).toEqual(['内敛', '自然', '外放']);
    expect(TEMPERAMENT_LABELS.auto).toBe('自适应');
    expect(temperamentModeOf('auto')).toBe('auto');
    for (const v of MANUAL_TEMPERAMENTS) expect(temperamentModeOf(v)).toBe('manual');
  });

  it('从自适应切到手动：先选中自适应此刻落在的那一档；还没摸出来是「自然」；本来就是手动的不动', () => {
    localStorage.removeItem(PACE_STORE_KEY);
    expect(manualTemperamentFrom('auto', T0)).toBe('natural');
    savePace(many(emptyPace(T0), 'ask', -1, 9));
    expect(manualTemperamentFrom('auto', T0)).toBe('reserved');
    savePace(many(emptyPace(T0), 'ask', 1, 12));
    expect(manualTemperamentFrom('auto', T0)).toBe('open');
    expect(manualTemperamentFrom('reserved', T0)).toBe('reserved');
    localStorage.removeItem(PACE_STORE_KEY);
  });

  it('固定三档的旋钮和第 36 批定的一个数不差，也不看账本', () => {
    const loud = many(emptyPace(T0), 'after', 1, 20);
    expect(knobsFor('reserved', loud, T0)).toEqual({ setting: 'reserved', band: 'reserved', afterthought: 0, slot: 0.5, askLimit: 2 });
    expect(knobsFor('natural', loud, T0)).toEqual({ setting: 'natural', band: 'natural', afterthought: 0.25, slot: 1, askLimit: 2 });
    expect(knobsFor('open', loud, T0)).toEqual({ setting: 'open', band: 'open', afterthought: 0.5, slot: 1, askLimit: 2 });
  });

  it('自适应、还没有账：就是「自然」那一档的数', () => {
    expect(knobsFor('auto', emptyPace(T0), T0)).toEqual({ setting: 'auto', band: 'natural', afterthought: 0.25, slot: 1, askLimit: 2 });
  });

  it('旋钮的刻度：补一句不会拧到零，起话头在一半以上就是满的', () => {
    expect(afterthoughtAt(0)).toBeCloseTo(0.05);
    expect(afterthoughtAt(0.25)).toBeCloseTo(0.15);
    expect(afterthoughtAt(0.5)).toBeCloseTo(0.25);
    expect(afterthoughtAt(0.75)).toBeCloseTo(0.375);
    expect(afterthoughtAt(1)).toBeCloseTo(0.5);
    expect(afterthoughtAt(-1)).toBeCloseTo(0.05);
    expect(afterthoughtAt(2)).toBeCloseTo(0.5);
    expect(slotAt(0)).toBeCloseTo(0.4);
    expect(slotAt(0.25)).toBeCloseTo(0.7);
    expect(slotAt(0.5)).toBe(1);
    expect(slotAt(0.9)).toBe(1);
    expect([askLimitAt(0.1), askLimitAt(0.5), askLimitAt(0.9)]).toEqual([1, 2, 3]);
    expect([bandOf(0.31), bandOf(0.32), bandOf(0.72), bandOf(0.73)]).toEqual(['reserved', 'natural', 'natural', 'open']);
    // 单调：越接越主动
    let prevA = -1, prevS = -1;
    for (let l = 0; l <= 1.0001; l += 0.05) {
      expect(afterthoughtAt(l)).toBeGreaterThanOrEqual(prevA);
      expect(slotAt(l)).toBeGreaterThanOrEqual(prevS);
      prevA = afterthoughtAt(l); prevS = slotAt(l);
    }
  });
});

describe('账本', () => {
  it('没证据时总体和每一路都在正中', () => {
    const s = emptyPace(T0);
    expect(overallLevel(s)).toBe(0.5);
    expect(channelLevel(s, 'ask')).toBe(0.5);
    expect(channelLevel(s, 'topic')).toBe(0.5);
    expect(channelLevel(s, 'after')).toBe(0.5);
  });

  it('接了往上、没接往下；记了多少笔也有数', () => {
    const up = many(emptyPace(T0), 'ask', 1, 6);
    const down = many(emptyPace(T0), 'ask', -1, 6);
    expect(overallLevel(up)).toBeGreaterThan(0.7);
    expect(overallLevel(down)).toBeLessThan(0.3);
    expect(up.seen).toBe(6);
    expect(up.log).toHaveLength(6);
    expect(up.log[0]).toEqual({ ts: T0, ch: 'ask', d: 1, why: 'picked' });
    expect(addEvidence(up, 'ask', 0, T0, 'picked')).toBe(up);
  });

  it('各记各的，但证据少的那一路先借总体的判断', () => {
    // 问题他常接、补的那一句他从来不接
    let s = many(emptyPace(T0), 'ask', 1, 10);
    s = many(s, 'after', -0.3, 10);
    expect(channelLevel(s, 'ask')).toBeGreaterThan(0.72);
    expect(channelLevel(s, 'after')).toBeLessThan(0.5);
    // 话头还没证据：跟着总体走（总体偏高）
    expect(channelLevel(s, 'topic')).toBeCloseTo(overallLevel(s));
    expect(channelLevel(s, 'topic')).toBeGreaterThan(0.6);
    const k = knobsFor('auto', s, T0);
    expect(k.askLimit).toBe(3);
    expect(k.afterthought).toBeLessThan(0.25);
    expect(k.slot).toBe(1);
  });

  it('两周折半：老账淡出，没新证据就慢慢回到正中', () => {
    const s = many(emptyPace(T0), 'ask', -1, 8);
    const l0 = overallLevel(s);
    const half = decayPace(s, T0 + PACE_HALF_LIFE_MS);
    expect(half.ask.neg).toBeCloseTo(4);
    expect(half.at).toBe(T0 + PACE_HALF_LIFE_MS);
    expect(overallLevel(half)).toBeGreaterThan(l0);
    const later = decayPace(s, T0 + 6 * PACE_HALF_LIFE_MS);
    expect(overallLevel(later)).toBeGreaterThan(0.45);
    expect(knobsFor('auto', s, T0 + 6 * PACE_HALF_LIFE_MS).band).toBe('natural');
    // 不到一小时不动
    expect(decayPace(s, T0 + 59 * MIN)).toBe(s);
    // 时钟往回拨也不动
    expect(decayPace(s, T0 - DAY)).toBe(s);
  });

  it('每路封顶：老账再多，新的反应也掰得动', () => {
    let s = many(emptyPace(T0), 'ask', 1, 200);
    expect(s.ask.pos + s.ask.neg).toBeLessThanOrEqual(PACE_CHANNEL_CAP + 1e-9);
    expect(channelLevel(s, 'ask')).toBeGreaterThan(0.85);
    s = many(s, 'ask', -1, 24);
    expect(s.ask.pos + s.ask.neg).toBeLessThanOrEqual(PACE_CHANNEL_CAP + 1e-9);
    expect(channelLevel(s, 'ask')).toBeLessThan(0.5);
    expect(s.log.length).toBeLessThanOrEqual(24);
  });
});

describe('接没接', () => {
  it('问题 / 话头：接了而且说得不短 +1，短的 +0.6，只应一声不记', () => {
    expect(judgeReaction(pend('ask'), react())).toEqual({ delta: 1, why: 'picked' });
    expect(judgeReaction(pend('topic'), react({ userChars: 8 }))).toEqual({ delta: 0.6, why: 'picked' });
    expect(judgeReaction(pend('ask'), react({ shortAck: true, userChars: 2 }))).toBeNull();
  });

  it('问题 / 话头：当面没接 −1，换了话题 −0.6，读说它没起头就不记', () => {
    expect(judgeReaction(pend('ask'), react({ answered: 'ignored' }))).toEqual({ delta: -1, why: 'ignored' });
    expect(judgeReaction(pend('topic'), react({ answered: 'switched' }))).toEqual({ delta: -0.6, why: 'switched' });
    expect(judgeReaction(pend('ask'), react({ answered: 'na' }))).toBeNull();
  });

  it('隔了三小时以上才来：没接上的轻一点记（人当时多半走了），回来接上的照样算接了', () => {
    const late = { gapMinutes: 200, now: T0 + 200 * MIN };
    expect(judgeReaction(pend('ask'), react({ answered: 'ignored', ...late }))).toEqual({ delta: -0.4, why: 'left' });
    expect(judgeReaction(pend('ask'), react({ answered: 'switched', ...late }))).toEqual({ delta: -0.4, why: 'left' });
    expect(judgeReaction(pend('ask'), react({ answered: 'na', ...late }))).toEqual({ delta: -0.4, why: 'left' });
    expect(judgeReaction(pend('ask'), react({ answered: 'yes', ...late }))).toEqual({ delta: 1, why: 'picked' });
  });

  it('补的那一句：有回应就算（哪怕一声哈哈）；当面没接 −0.5；半小时后才有下一句 −0.3', () => {
    expect(judgeReaction(pend('after'), react({ shortAck: true, userChars: 2 }))).toEqual({ delta: 1, why: 'picked' });
    expect(judgeReaction(pend('after'), react({ answered: 'ignored' }))).toEqual({ delta: -0.5, why: 'ignored' });
    expect(judgeReaction(pend('after'), react({ answered: 'switched' }))).toEqual({ delta: -0.5, why: 'switched' });
    expect(judgeReaction(pend('after'), react({ answered: 'na' }))).toBeNull();
    expect(judgeReaction(pend('after'), react({ answered: 'na', gapMinutes: 45, now: T0 + 45 * MIN }))).toEqual({ delta: -0.3, why: 'left' });
    expect(judgeReaction(pend('after'), react({ answered: 'yes', gapMinutes: 300, now: T0 + 5 * HOUR }))).toEqual({ delta: 1, why: 'picked' });
  });

  it('没读成不记；搁了两天的不算；算不出间隔就按起头的时刻算', () => {
    expect(judgeReaction(pend('ask'), react({ answered: null }))).toBeNull();
    expect(judgeReaction(pend('ask'), react({ answered: 'ignored', now: T0 + 3 * DAY, gapMinutes: 3 * 24 * 60 }))).toBeNull();
    expect(judgeReaction(pend('ask'), react({ answered: 'ignored', gapMinutes: null, now: T0 + 4 * HOUR }))).toEqual({ delta: -0.4, why: 'left' });
    expect(judgeReaction(pend('ask'), react({ answered: 'ignored', gapMinutes: null, now: T0 + 5 * MIN }))).toEqual({ delta: -1, why: 'ignored' });
  });
});

describe('一轮一轮记', () => {
  const turn = (s: PaceState, over: Partial<Parameters<typeof settleTurn>[1]> = {}) =>
    settleTurn(s, { presetId: 'builtin-cat', initiative: null, ...react(), ...over });

  it('这一轮起了头 → 挂着等下一句；下一句来了 → 判完清掉', () => {
    let s = turn(emptyPace(T0), { now: T0, initiative: 'ask' });
    expect(s.pending).toEqual({ presetId: 'builtin-cat', at: T0, kind: 'ask' });
    expect(s.seen).toBe(0);
    s = turn(s, { answered: 'ignored', now: T0 + 2 * MIN });
    expect(s.pending).toBeNull();
    expect(s.ask).toEqual({ pos: 0, neg: 1 });
    expect(s.seen).toBe(1);
  });

  it('换了人格：上一位起的头不拿这一位的回合来判', () => {
    let s = turn(emptyPace(T0), { now: T0, initiative: 'topic' });
    s = turn(s, { presetId: 'builtin-bear', answered: 'ignored', now: T0 + MIN });
    expect(s.topic).toEqual({ pos: 0, neg: 0 });
    expect(s.pending).toBeNull();
  });

  it('没读成的那一轮：上一轮的头就此作罢，不记', () => {
    let s = turn(emptyPace(T0), { now: T0, initiative: 'ask' });
    s = turn(s, { answered: null, now: T0 + MIN, initiative: 'ask' });
    expect(s.seen).toBe(0);
    expect(s.pending?.at).toBe(T0 + MIN);
  });

  it('他明说了：这一句不再当「接没接」来判，明说的算数', () => {
    let s = turn(emptyPace(T0), { now: T0, initiative: 'ask' });
    s = turn(s, { answered: 'yes', now: T0 + MIN, cue: 'noAsk' });
    expect(s.ask.pos).toBe(0);
    expect(s.ask.neg).toBe(4);
    expect(s.lastCue).toEqual({ kind: 'noAsk', ts: T0 + MIN });
    expect(s.log[s.log.length - 1]).toMatchObject({ ch: 'cue', why: 'noAsk' });
  });

  it('补一句：回复本身已经起了头的，账记在那上面；什么头都没起才算补的这一句', () => {
    const asked = turn(emptyPace(T0), { now: T0, initiative: 'ask' });
    expect(noteAfterthought(asked, 'builtin-cat', T0 + 30_000).pending?.kind).toBe('ask');
    const plain = turn(emptyPace(T0), { now: T0, initiative: null });
    expect(noteAfterthought(plain, 'builtin-cat', T0 + 30_000).pending).toEqual({ presetId: 'builtin-cat', at: T0 + 30_000, kind: 'after' });
    // 别的人格挂着的、或者很久以前挂着的：换成这一句
    expect(noteAfterthought(asked, 'builtin-bear', T0 + 30_000).pending?.kind).toBe('after');
    expect(noteAfterthought(asked, 'builtin-cat', T0 + 20 * MIN).pending?.kind).toBe('after');
  });

  it('一个爱接话的人 → 偏外放；一个说完就走的人 → 偏收着', () => {
    let eager = emptyPace(T0);
    let quiet = emptyPace(T0);
    for (let i = 0; i < 12; i++) {
      const at = T0 + i * 10 * MIN;
      eager = turn(eager, { now: at, initiative: i % 3 === 0 ? 'topic' : 'ask', answered: i === 0 ? 'na' : 'yes' });
      quiet = turn(quiet, { now: at, initiative: 'ask', answered: i === 0 ? 'na' : i % 4 === 0 ? 'switched' : 'ignored' });
    }
    const ke = knobsFor('auto', eager, T0 + 2 * HOUR);
    const kq = knobsFor('auto', quiet, T0 + 2 * HOUR);
    expect(ke.band).toBe('open');
    expect(ke.askLimit).toBe(3);
    expect(ke.afterthought).toBeGreaterThan(0.3);
    expect(kq.band).toBe('reserved');
    expect(kq.askLimit).toBe(1);
    expect(kq.afterthought).toBeLessThan(0.15);
    expect(kq.afterthought).toBeGreaterThanOrEqual(0.05);
    expect(kq.slot).toBeLessThan(0.8);
  });

  it('有时接有时不接 → 还是「自然」', () => {
    let s = emptyPace(T0);
    for (let i = 0; i < 16; i++) s = turn(s, { now: T0 + i * 10 * MIN, initiative: 'ask', answered: i % 2 ? 'yes' : 'ignored' });
    const k = knobsFor('auto', s, T0 + 3 * HOUR);
    expect(k.band).toBe('natural');
    expect(k.askLimit).toBe(2);
    expect(k.afterthought).toBeGreaterThan(0.15);
    expect(k.afterthought).toBeLessThan(0.3);
  });
});

describe('他明说的', () => {
  it('嫌它吵', () => {
    for (const t of ['你话好多', '你话好多啊', '你的话也太多了吧', '你好吵', '你真的好啰嗦', '少说两句', '少说两句吧', '安静点', '你安静一点好吗', '你能不能安静一会儿', '闭嘴', '别吵了', '拜托别吵', '别烦我', '你废话真多！']) {
      expect(detectPaceCue(t), t).toBe('quiet');
    }
  });

  it('嫌它问', () => {
    for (const t of ['别老问我', '别再问了', '你别总问我问题', '不要一直问了', '别问我问题了', '少问点', '你问题好多', '你问题也太多了吧', '怎么老问我', '你怎么总是反问我', '能不能别老问']) {
      expect(detectPaceCue(t), t).toBe('noAsk');
    }
  });

  it('想让它多说点', () => {
    for (const t of ['多跟我说说话', '你多说点', '多聊会儿', '多问问我', '话多一点吧', '可以多跟我聊聊吗', '你能不能多说几句']) {
      expect(detectPaceCue(t), t).toBe('more');
    }
  });

  it('不是在说它的节奏：说别人、说自己、「别问了」这种不想聊、答它的问题、长句里带到一嘴', () => {
    for (const t of [
      '别问了', '别提了', '别说了', '我同事话太多了', '话太多了', '他好吵', '我好吵', '问题太多了', '这个项目问题好多',
      '安静', '安静点的地方', '我喜欢安静一点', '陪我聊聊', '我妈一直问我，我说别问了', '今天老板一直问我问题烦死了',
      '别问，问就是累', '你话好多但是我喜欢听你说话其实挺好的你继续说吧', '多说点细节', '你怎么不说话', '你怎么不理我', '', '   ', '好的', '哈哈哈',
    ]) {
      expect(detectPaceCue(t), t).toBeNull();
    }
  });

  it('斗嘴时说的不当真；没读成 / 沉下来的那一轮不认', () => {
    expect(cueForTurn('闭嘴', { answered: 'na', wants: 'tease' })).toBeNull();
    expect(cueForTurn('闭嘴', { answered: 'na', wants: 'talk' })).toBe('quiet');
    expect(cueForTurn('别烦我', { answered: null, wants: null })).toBeNull();
    expect(cueForTurn('你话好多', { answered: 'ignored', wants: null })).toBe('quiet');
  });

  it('明说一次就管用：从没账的时候说「你话好多」，补一句和话头马上收起来', () => {
    const s = applyCue(emptyPace(T0), 'quiet', T0);
    const k = knobsFor('auto', s, T0);
    expect(k.band).toBe('reserved');
    expect(k.afterthought).toBeLessThan(0.12);
    expect(k.slot).toBeLessThan(0.6);
    expect(k.askLimit).toBe(1);
    expect(s.seen).toBe(1);
  });

  it('明说的比看反应重：原来很外放的，说一次补一句就掉一大截，再说一次到底', () => {
    let s = many(emptyPace(T0), 'ask', 1, 12);
    s = many(s, 'topic', 1, 5);
    s = many(s, 'after', 1, 4);
    const before = knobsFor('auto', s, T0);
    expect(before.afterthought).toBeGreaterThan(0.38);
    const once = knobsFor('auto', applyCue(s, 'quiet', T0), T0);
    expect(once.afterthought).toBeLessThan(before.afterthought * 0.65);
    const twice = knobsFor('auto', applyCue(applyCue(s, 'quiet', T0), 'quiet', T0), T0);
    expect(twice.afterthought).toBeLessThan(0.15);
    // 只嫌它问：问题那一路掉下去，补一句不动
    const noAsk = applyCue(s, 'noAsk', T0);
    expect(noAsk.after).toEqual(s.after);
    expect(noAsk.topic).toEqual(s.topic);
    expect(channelLevel(noAsk, 'ask')).toBeLessThan(channelLevel(s, 'ask') - 0.2);
  });

  it('想让它多说点：往上', () => {
    const low = many(emptyPace(T0), 'ask', -1, 6);
    const k0 = knobsFor('auto', low, T0);
    const k1 = knobsFor('auto', applyCue(low, 'more', T0), T0);
    expect(k1.afterthought).toBeGreaterThan(k0.afterthought + 0.1);
    expect(k1.slot).toBeGreaterThan(k0.slot);
    expect(k1.askLimit).toBeGreaterThanOrEqual(2);
  });
});

describe('这一轮起没起话头', () => {
  it('短的看原样出现，长的看字面重合三成', () => {
    expect(raisedTopic('对了，你周三的面试怎么样了？', ['面试'])).toBe(true);
    expect(raisedTopic('今天天气不错。', ['面试'])).toBe(false);
    expect(raisedTopic('说起来，上次你把咖啡洒在键盘上那回，后来键盘修好了吗', ['他把咖啡洒键盘上了，键盘坏了一个键'])).toBe(true);
    expect(raisedTopic('嗯，早点睡。', ['他把咖啡洒键盘上了，键盘坏了一个键'])).toBe(false);
    expect(raisedTopic('吾辈今天在窗台上晒了一下午太阳', ['今天在窗台上晒了一下午的太阳，看楼下的人搬家'])).toBe(true);
  });

  it('空的、太短的探针不算', () => {
    expect(raisedTopic('随便说点什么', ['', ' ', '的'])).toBe(false);
    expect(raisedTopic('', ['面试'])).toBe(false);
    expect(raisedTopic('   ', ['面试'])).toBe(false);
  });
});

describe('设置里的读数', () => {
  it('没账：自然、还在摸索、三路都还没数', () => {
    const r = paceReadout(emptyPace(T0), T0);
    expect(r.band).toBe('natural');
    expect(r.bandLabel).toBe('自然');
    expect(r.exploring).toBe(true);
    expect(r.channels.map((c) => c.text)).toEqual(['还没数', '还没数', '还没数']);
    expect(r.channels.map((c) => c.label)).toEqual(['它问的问题', '它起的话头', '它补的那一句']);
    expect(r.summary).toContain('还在摸索');
    expect(r.summary).not.toContain('最近它起头');
  });

  it('记够了：说清楚现在是哪一档、凭什么', () => {
    let s = many(emptyPace(T0), 'ask', -1, 9);
    s = many(s, 'topic', 1, 2);
    const r = paceReadout(s, T0);
    expect(s.seen).toBeGreaterThanOrEqual(PACE_EXPLORING_UNTIL);
    expect(r.exploring).toBe(false);
    expect(r.bandLabel).toBe('偏内敛');
    expect(r.channels.find((c) => c.id === 'ask')?.text).toBe('不太接');
    expect(r.channels.find((c) => c.id === 'topic')?.text).toBe('常接');
    expect(r.channels.find((c) => c.id === 'after')?.text).toBe('还没数');
    expect(r.summary).toContain('少问');
    expect(r.summary).toContain('最近它起头的 11 次里，你接了 2 次、没接 9 次。');
  });

  it('偏外放 / 自然各有一句；他明说过的在两周内会带一句', () => {
    expect(paceReadout(many(emptyPace(T0), 'ask', 1, 12), T0).summary).toContain('放开了一点');
    let mid = emptyPace(T0);
    for (let i = 0; i < 8; i++) mid = addEvidence(mid, 'ask', i % 2 ? 1 : -1, T0, i % 2 ? 'picked' : 'ignored');
    const r = paceReadout(mid, T0);
    expect(r.bandLabel).toBe('自然');
    expect(r.summary).toContain('照平常的来');
    expect(r.channels[0].text).toBe('有时接');
    const cued = applyCue(mid, 'quiet', T0);
    expect(paceReadout(cued, T0 + DAY).summary).toContain('你说过嫌它话多');
    expect(paceReadout(cued, T0 + 20 * DAY).summary).not.toContain('你说过');
    expect(paceReadout(applyCue(mid, 'noAsk', T0), T0).summary).toContain('别老问');
    expect(paceReadout(applyCue(mid, 'more', T0), T0).summary).toContain('多说点');
    // 明说的那一笔不算进「起头的几次」
    expect(paceReadout(cued, T0).summary).toContain('最近它起头的 8 次里');
  });

  it('记得还少但已经偏到一边：不说「还在摸索、先照自然来」（不能和上面那一档对不上）', () => {
    // 一上来他就明说了「你话好多」：只有这一笔，已经偏收着——缘由就是这句话
    const quiet = paceReadout(applyCue(emptyPace(T0), 'quiet', T0), T0);
    expect(quiet.band).toBe('reserved');
    expect(quiet.exploring).toBe(false);
    expect(quiet.summary).toBe('你说过嫌它话多，所以它收敛一点：少问、少补一句。');
    const noAsk = paceReadout(applyCue(emptyPace(T0), 'noAsk', T0), T0);
    expect(noAsk.band).toBe('reserved');
    expect(noAsk.summary).toBe('你说过让它别老问，所以它收敛一点：少问、少补一句。');
    const more = paceReadout(applyCue(applyCue(emptyPace(T0), 'more', T0), 'more', T0), T0);
    expect(more.band).toBe('open');
    expect(more.exploring).toBe(false);
    expect(more.summary).toBe('你说过想让它多说点，所以它放开了一点。');
    // 一上来连着五次没接：没明说过，缘由是「多半没接」
    const five = paceReadout(many(emptyPace(T0), 'ask', -1, 5), T0);
    expect(five.band).toBe('reserved');
    expect(five.exploring).toBe(false);
    expect(five.summary).toBe('它起的头你多半没接，所以它少问、少补一句。最近它起头的 5 次里，你接了 0 次、没接 5 次。');
    // 记得少、也还在中间：才是「还在摸索」
    const two = paceReadout(many(emptyPace(T0), 'ask', -1, 2), T0);
    expect(two.band).toBe('natural');
    expect(two.exploring).toBe(true);
    expect(two.summary).toContain('先照「自然」来');
  });

  it('明说的话和现在偏的方向不一致：缘由照实际的说，后面带一句「它记着」', () => {
    // 说过想让它多说点，可之后起的头一直没接 → 偏收着
    let s = applyCue(emptyPace(T0), 'more', T0);
    s = many(s, 'ask', -1, 12);
    s = many(s, 'topic', -1, 12);
    const r = paceReadout(s, T0);
    expect(r.band).toBe('reserved');
    expect(r.summary).toContain('它起的头你多半没接');
    expect(r.summary).toContain('你说过想让它多说点，它记着。');
    // 说过嫌它话多，可之后常接 → 偏外放
    let o = applyCue(emptyPace(T0), 'quiet', T0);
    for (const ch of ['ask', 'topic', 'after'] as const) o = many(o, ch, 1, 24);
    const ro = paceReadout(o, T0);
    expect(ro.band).toBe('open');
    expect(ro.summary).toContain('它起的头你常接');
    expect(ro.summary).toContain('你说过嫌它话多，它记着。');
  });
});

describe('存取', () => {
  it('坏的 / 别的版本 / 没有：都当空账', () => {
    expect(sanitizePace(null, T0)).toEqual(emptyPace(T0));
    expect(sanitizePace('x', T0)).toEqual(emptyPace(T0));
    expect(sanitizePace({ v: 2, ask: { pos: 9, neg: 0 } }, T0)).toEqual(emptyPace(T0));
    store.set(PACE_STORE_KEY, '{not json');
    expect(loadPace(T0)).toEqual(emptyPace(T0));
  });

  it('字段不对的收拾干净：负数 / 非数字归零、超顶的缩回去、挂着的头不合法就丢、未来的时刻拉回现在', () => {
    const s = sanitizePace({
      v: 1,
      ask: { pos: -3, neg: 'x' },
      topic: { pos: 100, neg: 100 },
      after: null,
      at: T0 + 10 * DAY,
      seen: 7.9,
      pending: { presetId: 'p', at: T0, kind: 'nope' },
      lastCue: { kind: 'shout', ts: T0 },
      log: [{ ts: T0, ch: 'ask', d: 1, why: 'picked' }, { ts: T0, ch: 'bad', d: 1, why: 'picked' }, { ts: 0, ch: 'ask', d: 1, why: 'picked' }, null, { ts: T0, ch: 'cue', d: -1, why: 'quiet' }],
    }, T0);
    expect(s.ask).toEqual({ pos: 0, neg: 0 });
    expect(s.topic.pos + s.topic.neg).toBeCloseTo(PACE_CHANNEL_CAP);
    expect(s.after).toEqual({ pos: 0, neg: 0 });
    expect(s.at).toBe(T0);
    expect(s.seen).toBe(7);
    expect(s.pending).toBeNull();
    expect(s.lastCue).toBeNull();
    expect(s.log).toHaveLength(2);
  });

  it('存进去读得回来；重新摸索 = 清零', () => {
    const s = settleTurn(many(emptyPace(T0), 'ask', 1, 3), { presetId: 'builtin-cat', initiative: 'topic', ...react({ now: T0 }) });
    savePace(s);
    expect(loadPace(T0)).toEqual(s);
    resetPace();
    expect(store.has(PACE_STORE_KEY)).toBe(false);
    expect(loadPace(T0)).toEqual(emptyPace(T0));
  });

  it('清空数据时一起清', () => {
    expect(_DATA_CACHE_KEYS_FOR_TEST).toContain(PACE_STORE_KEY);
  });

  it('localStorage 用不了：按空账走，不抛', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } });
    expect(loadPace(T0)).toEqual(emptyPace(T0));
    expect(() => savePace(emptyPace(T0))).not.toThrow();
    expect(() => resetPace()).not.toThrow();
    expect(paceKnobs({}, T0).afterthought).toBe(0.25);
  });
});

describe('给 store 用的入口', () => {
  const after = (over: Partial<Parameters<typeof paceAfterTurn>[0]> = {}) =>
    paceAfterTurn({ presetId: 'builtin-cat', initiative: null, userText: '今天把那篇稿子改完了，改了三遍', wants: 'talk', ...react(), ...over });

  it('什么头都没起、也没挂着的：不落盘', () => {
    expect(after({ now: T0 })).toBeNull();
    expect(store.has(PACE_STORE_KEY)).toBe(false);
  });

  it('一轮起头、下一轮判：落在盘上，旋钮跟着变', () => {
    for (let i = 0; i < 8; i++) after({ now: T0 + i * 5 * MIN, initiative: 'ask', answered: i === 0 ? 'na' : 'ignored' });
    const s = loadPace(T0 + HOUR);
    expect(s.ask.neg).toBeCloseTo(7);
    expect(s.pending?.kind).toBe('ask');
    expect(paceKnobs({}, T0 + HOUR).askLimit).toBe(1);
    expect(paceKnobs({ navigatorTemperament: 'auto' }, T0 + HOUR).band).toBe('reserved');
    expect(temperamentOf({}, T0 + HOUR)).toBe('reserved');
    // 固定档不看账
    expect(paceKnobs({ navigatorTemperament: 'natural' }, T0 + HOUR)).toEqual({ setting: 'natural', band: 'natural', afterthought: 0.25, slot: 1, askLimit: 2 });
    expect(temperamentOf({ navigatorTemperament: 'open' }, T0 + HOUR)).toBe('open');
  });

  it('他明说的：这一轮就落账，返回认下的那一句', () => {
    expect(after({ now: T0, userText: '你话好多啊', answered: 'na' })).toBe('quiet');
    expect(paceKnobs({}, T0).afterthought).toBeLessThan(0.12);
    expect(after({ now: T0 + MIN, userText: '你话好多啊', answered: 'na', wants: 'tease' })).toBeNull();
    expect(loadPace(T0 + MIN).log.filter((l) => l.ch === 'cue')).toHaveLength(1);
    expect(after({ now: T0 + 2 * MIN, userText: '别烦我', answered: null, wants: null })).toBeNull();
  });

  it('补的那一句发出去：挂上；他回了 → 记接了', () => {
    after({ now: T0 }); // 这一轮没起头
    paceNoteAfterthought('builtin-cat', T0 + 30_000);
    expect(loadPace(T0 + 30_000).pending).toEqual({ presetId: 'builtin-cat', at: T0 + 30_000, kind: 'after' });
    after({ now: T0 + 2 * MIN, userText: '哈哈', shortAck: true, userChars: 2, answered: 'yes' });
    const s = loadPace(T0 + 2 * MIN);
    expect(s.after).toEqual({ pos: 1, neg: 0 });
    expect(s.pending).toBeNull();
  });
});

describe('接进「读」', () => {
  const facts = (over: Partial<LocalTurnFacts> = {}): LocalTurnFacts => ({ gapMinutes: null, askStreak: 0, shortAck: false, openings: [], lastRead: null, mood: null, ...over });
  const cat = (text: string, createdAt: number) => ({ role: 'cat' as const, text, createdAt });
  const user = (text: string, createdAt: number) => ({ role: 'user' as const, text, createdAt });

  it('缺省（平常）：提醒和以前一个字不差', () => {
    expect(hintsBlock(facts(), null)).toBe('');
    expect(hintsBlock(facts({ askStreak: 1 }), null)).toBe('');
    expect(hintsBlock(facts({ askStreak: 2 }), null)).toBe('【提醒（参考，不是命令）】\n- 你已经连着 2 轮问他了，这轮别再问。');
    expect(hintsBlock(facts({ askLimit: 2, askStreak: 2 }), null)).toBe(hintsBlock(facts({ askStreak: 2 }), null));
  });

  it('他不太接问题：刚问过就别再问，没问也轻轻提醒一句', () => {
    expect(hintsBlock(facts({ askLimit: 1 }), null)).toContain('他平时不太接你的问题：没有非问不可的事，就别用问句收尾。');
    expect(hintsBlock(facts({ askLimit: 1, askStreak: 1 }), null)).toContain('你上一轮刚问过他，他平时不太接你的问题：这轮别再问。');
    expect(hintsBlock(facts({ askLimit: 1, askStreak: 3 }), null)).toContain('你已经连着 3 轮问他了，这轮别再问。');
  });

  it('他爱接：连问三轮才提醒', () => {
    expect(hintsBlock(facts({ askLimit: 3, askStreak: 2 }), null)).toBe('');
    expect(hintsBlock(facts({ askLimit: 3, askStreak: 3 }), null)).toContain('你已经连着 3 轮问他了');
  });

  it('本地事实：askLimit 只有不是 2 的时候才带上', async () => {
    const history = [cat('今天怎么样？', T0), user('还行', T0 + MIN), cat('吃了吗？', T0 + 2 * MIN)];
    const plain = await buildLocalFacts(history, '吃了', T0 + 3 * MIN, null);
    expect(plain.askStreak).toBe(2);
    expect('askLimit' in plain).toBe(false);
    expect('askLimit' in await buildLocalFacts(history, '吃了', T0 + 3 * MIN, null, 2)).toBe(false);
    expect((await buildLocalFacts(history, '吃了', T0 + 3 * MIN, null, 1)).askLimit).toBe(1);
    expect((await buildLocalFacts(history, '吃了', T0 + 3 * MIN, null, 3)).askLimit).toBe(3);
  });

  it('读的输入：他不太接问题时多一条事实；平常没有', async () => {
    const settings = {} as Settings;
    await _readForTest(settings, '你是一只黑猫', [], '今天好累');
    await _readForTest(settings, '你是一只黑猫', [], '今天好累', { askLimit: 1 });
    await _readForTest(settings, '你是一只黑猫', [], '今天好累', { askLimit: 3 });
    const userOf = (i: number) => world.calls[i].find((m) => m.role === 'user')!.content;
    expect(userOf(0)).not.toContain('不太接');
    expect(userOf(0)).not.toContain('【本地事实】');
    expect(userOf(1)).toContain('【本地事实】\n- 他平时不太接我的问题。');
    expect(userOf(2)).not.toContain('不太接');
  });
});

describe('正在守一场试炼', () => {
  it('专注阶段、钟没走完才算；歇着 / 到点了 / 没有都不算', () => {
    const run = newFocusRun({ id: 'r1', label: '背单词', attribute: 'knowledge', mode: 'countdown', minutes: 25, now: T0 });
    expect(trialFocusing(run, T0 + 5 * MIN)).toBe(true);
    expect(trialFocusing(run, T0 + 26 * MIN)).toBe(false);
    expect(trialFocusing(newRestRun('r2', 5, 'knowledge', T0), T0 + MIN)).toBe(false);
    expect(trialFocusing(null, T0)).toBe(false);
  });
});

describe('读的检索词（第 38 批 q）', () => {
  it('收拾 keys：去空白、去重、≤8 字、最多 3 个；不是数组当没有', async () => {
    const { readKeysOf } = await import('@/utils/navigatorRead');
    expect(readKeysOf([' 妈妈 ', '妈妈', '身体', '一个特别特别长的检索词啊', 'x'])).toEqual(['妈妈', '身体', '一个特别特别长的']);
    expect(readKeysOf('妈妈')).toEqual([]);
    expect(readKeysOf([null, '', 'null'])).toEqual([]);
  });
});
