import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '@/types';
import { budgetPulse } from '@/utils/ledgerBudget';
import { changeCycle, NATURAL_MONTH, periodOf } from '@/utils/ledgerPeriods';
import {
  alertDigest, alertFacts, alertPrefsOf, alertPushText, alertStillTrue, alertTemplate, alertTextOk, DEFAULT_ALERT_PREFS, dueAlert, markRaised, type AlertState, type BudgetAlertDraft,
} from '@/utils/ledgerAlerts';

let seq = 0;
const row = (date: string, amount: number, p: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: `b${++seq}`, direction: 'expense', type: 'food', currency: 'CNY', source: 'manual', createdAt: new Date(2026, 0, 1, 0, seq), date, amount, ...p,
});
const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}`;
/** 12 月 1 日到 to 号，每天花 each */
const daily = (to: number, each: number) => Array.from({ length: to }, (_, i) => row(day(i + 1), each));
const DEC = periodOf(NATURAL_MONTH, day(21));
const ON = DEFAULT_ALERT_PREFS;
const NONE: AlertState = { raised: [] };
const due = (rows: LedgerEntry[], limit: number, today: string, o: { prefs?: Partial<typeof ON>; state?: AlertState } = {}) =>
  dueAlert({ prefs: { ...ON, ...o.prefs }, state: o.state ?? NONE, period: DEC, pulse: budgetPulse(rows, DEC, limit, today), today });

describe('该说哪一件', () => {
  it('花到 80%（还剩三天以上才说）', () => {
    expect(due(daily(21, 115), 3000, day(21))).toMatchObject({ why: 'at80', period: '2026-12', monthly: true, limit: 3000, daysLeft: 11 });
    expect(due(daily(21, 100), 3000, day(21), { prefs: { pace: false } })).toBeNull(); // 70%
    expect(due(daily(30, 82), 3000, day(30))).toBeNull(); // 倒数第二天花到 82%：正好
  });

  it('超了：别的都不说', () => {
    expect(due(daily(21, 150), 3000, day(21))).toMatchObject({ why: 'over' });
    expect(due(daily(21, 150), 3000, day(21), { prefs: { over: false } })).toBeNull();
  });

  it('照速度会超：过了七天、剩四天以上，而且超得出 5%', () => {
    expect(due(daily(10, 120), 3000, day(10))).toMatchObject({ why: 'pace' });
    expect(due(daily(6, 120), 3000, day(6))).toBeNull(); // 才第 6 天
    expect(due(daily(10, 99), 3000, day(10))).toBeNull(); // 期末 3069：差一点点，不值得说
    // 月初交了一次房租：不按天外推
    expect(due([row(day(1), 1500), ...daily(10, 40)], 3000, day(10))).toBeNull();
  });

  it('单日 2 倍：默认关', () => {
    const rows = [...daily(8, 20), row(day(9), 200)];
    expect(due(rows, 3000, day(9))).toBeNull();
    expect(due(rows, 3000, day(9), { prefs: { day: true } })).toMatchObject({ why: 'day', today: 200 });
  });

  it('没设预算、总开关关了、关了记账：不说', () => {
    expect(due(daily(21, 150), 0, day(21))).toBeNull();
    expect(due(daily(21, 150), 3000, day(21), { prefs: { on: false } })).toBeNull();
    expect(alertPrefsOf({ ledgerEnabled: false }).on).toBe(false);
    expect(alertPrefsOf({ ledgerAlert: { day: true } })).toEqual({ ...ON, day: true });
  });

  it('没让助手看记录的人：默认不说，自己打开了就说', () => {
    expect(alertPrefsOf({ navigatorRecordsLevel: 'off' }).on).toBe(false);
    expect(alertPrefsOf({ navigatorBriefing: false }).on).toBe(false);
    expect(alertPrefsOf({ navigatorBriefing: false, navigatorRecordsLevel: 'mid' }).on).toBe(true);
    expect(alertPrefsOf({ navigatorRecordsLevel: 'off', ledgerAlert: { on: true } }).on).toBe(true);
    expect(alertPrefsOf({ navigatorRecordsLevel: 'off', ledgerAlert: { on: true }, ledgerEnabled: false }).on).toBe(false);
  });

  it('从通知点进来：那件事还成立才说，数用现在的', () => {
    const at = (rows: LedgerEntry[], limit: number, d: number) => budgetPulse(rows, DEC, limit, day(d));
    expect(alertStillTrue('at80', DEC, at(daily(21, 115), 3000, 21))).toMatchObject({ why: 'at80', spent: 2415 });
    expect(alertStillTrue('at80', DEC, at([...daily(21, 115), row(day(21), 500, { refund: true })], 3000, 21))).toBeNull(); // 退了一笔，回到八成以下
    expect(alertStillTrue('over', DEC, at(daily(21, 150), 3000, 21))).toMatchObject({ why: 'over', spent: 3150 });
    expect(alertStillTrue('over', DEC, at(daily(21, 150), 4000, 21))).toBeNull(); // 预算调高了
  });
});

describe('一天最多一次、同一件事一期一次', () => {
  it('今天说过就不说了；明天也不重复同一件', () => {
    const rows = daily(21, 115);
    const hit = due(rows, 3000, day(21))!;
    const state = markRaised(NONE, hit, day(21));
    expect(state.lastDay).toBe(day(21));
    expect(due(rows, 3000, day(21), { state })).toBeNull();
    expect(due(rows, 3000, day(22), { state })).toBeNull();
    // 之后真超了：这是另一件事
    expect(due([...rows, row(day(22), 900)], 3000, day(22), { state })).toMatchObject({ why: 'over' });
  });

  it('说 80% 时顺带说了速度，速度那条也算说过；说过超了，退了一笔回到 95% 也不再翻旧账', () => {
    const hit = due(daily(21, 115), 3000, day(21))!;
    expect(hit.projected! > 3150).toBe(true);
    expect(markRaised(NONE, hit, day(21)).raised).toEqual(['2026-12:at80', '2026-12:pace']);
    const over = due(daily(21, 150), 3000, day(21))!;
    const state = markRaised(NONE, over, day(21));
    expect(due([...daily(21, 150), row(day(22), 300, { refund: true })], 3000, day(22), { state })).toBeNull();
  });

  it('下一期重新算；记录只留最近几期', () => {
    const state = markRaised(NONE, { why: 'at80', period: '2026-11', limit: 3000 }, '2026-11-25');
    expect(due(daily(21, 115), 3000, day(21), { state })).toMatchObject({ why: 'at80' });
    let s: AlertState = NONE;
    for (let i = 0; i < 40; i++) s = markRaised(s, { why: 'day', period: `p${i}`, limit: 1 }, day(1));
    expect(s.raised.length).toBeLessThanOrEqual(24);
    expect(s.raised[s.raised.length - 1]).toBe('p39:day');
  });

  it('过渡期 / 发薪日周期按那一期的键记', () => {
    const { rules } = changeCycle(NATURAL_MONTH, 25, day(21), true);
    const p = periodOf(rules, '2027-01-28');
    const rows = [row('2027-01-25', 900), row('2027-01-28', 1700)];
    const hit = dueAlert({ prefs: ON, state: NONE, period: p, pulse: budgetPulse(rows, p, 3000, '2027-01-28'), today: '2027-01-28' });
    expect(hit).toMatchObject({ why: 'at80', period: '2027-01-25', monthly: false, start: '2027-01-25', end: '2027-02-24' });
  });

  it('月中才开始记账：卡上从开始那天写起，天数也从那天数', () => {
    const p = periodOf([], day(22));
    const rows = [row(day(17), 100), row(day(22), 500)];
    const hit = dueAlert({ prefs: ON, state: NONE, period: p, pulse: budgetPulse(rows, p, 700, day(22)), today: day(22) });
    expect(hit).toMatchObject({ why: 'at80', period: '2026-12', monthly: true, start: day(17), end: day(31), dayNo: 6, days: 15 });
  });
});

describe('怎么说', () => {
  const hit: BudgetAlertDraft = {
    kind: 'budgetAlert', why: 'at80', period: '2026-12', monthly: true, start: day(1), end: day(31),
    limit: 3000, spent: 2388.4, today: 96, perDay: 96.77, daysLeft: 9, dayNo: 23, days: 31, projected: 3365.2,
  };
  it('四种口吻、四件事都有话说，而且话里只有给过的数', () => {
    for (const preset of ['builtin-cat', 'builtin-toaster', 'builtin-bear', 'custom-1', undefined]) {
      for (const why of ['over', 'at80', 'pace', 'day'] as const) {
        const d = { ...hit, why, ...(why === 'over' ? { spent: 3210 } : {}), ...(why === 'day' ? { today: 250 } : {}) };
        const lines = alertTemplate(d, preset);
        expect(lines.length).toBeGreaterThan(0);
        for (const l of lines) { expect(alertTextOk(l, d), l).toBe(true); expect(l).not.toMatch(/undefined|NaN|¥0(?!\d)/); }
        expect(alertTextOk(alertPushText(d), d), alertPushText(d)).toBe(true);
      }
    }
  });
  it('没预计会超：不提超多少', () => {
    const calm = { ...hit, projected: 2900 };
    expect(alertTemplate(calm, 'builtin-cat').join('')).not.toContain('超');
    expect(alertPushText(calm)).not.toContain('超');
    expect(alertFacts(calm).join('')).not.toContain('大概会超');
  });
  it('AI 自己编了数 → 不用它的', () => {
    expect(alertTextOk('这个月还剩 9 天、¥612，照这样月底会超 ¥365。', hit)).toBe(true);
    expect(alertTextOk('花了 ¥2,388 啦，预算 3000。', hit)).toBe(true);
    expect(alertTextOk('你这个月花了 ¥2500 啦。', hit)).toBe(false);
    expect(alertTextOk('悠着点花。', hit)).toBe(true);
  });
  it('发薪日周期不叫「这个月 / 月底」', () => {
    const p = { ...hit, monthly: false };
    for (const l of [...alertTemplate(p, 'builtin-cat'), alertPushText(p), ...alertFacts(p)]) expect(l).not.toMatch(/这个月|月底/);
  });
  it('卡片实录两行', () => {
    expect(alertDigest(hit)).toEqual(['预算 ¥3,000：已花 ¥2,388，还剩 ¥612，还有 9 天', '照当时的速度月底会超 ¥365']);
    expect(alertDigest({ ...hit, why: 'over', spent: 3100 })).toEqual(['预算 ¥3,000：已花 ¥3,100，超了 ¥100，还有 9 天']);
  });
});
