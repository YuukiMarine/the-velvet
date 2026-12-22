import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerAccount, LedgerEntry } from '@/types';

/**
 * 助手 × 记账接线（第 38 批 t）：分诊协议多出来的那三段、「改一笔」的工具、动作 → 草稿、预算提醒的推送排期。
 * 纯逻辑各有各的测试（navigatorLedgerEdit / navigatorReceipt / ledgerAlerts）；这里只看接没接对。
 */
const world = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, entries: [] as unknown[], accounts: [] as unknown[] }));
vi.mock('@/db', () => ({ db: { ledgerMeta: { get: async () => undefined } } }));
vi.mock('@/store/cloudSocial', () => ({ useCloudSocialStore: { getState: () => ({ orgs: [] }) } }));
vi.mock('@/store', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    toLocalDateKey: (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    useAppStore: { getState: () => ({ settings: world.settings, todos: [], activities: [], ledgerEntries: world.entries, ledgerAccounts: world.accounts, getDueTodosToday: () => [] }) },
  };
});
vi.mock('@/utils/native', () => ({ isNative: () => false }));
vi.mock('@/utils/notifications', () => ({ getNotifPermission: async () => 'granted', requestNotifPermission: async () => 'granted' }));

import { LEDGER_EDIT_ACTION_PROTOCOL, LEDGER_EDIT_EXAMPLES, LEDGER_EDIT_RULE_PROTOCOL } from '@/utils/navigatorLedgerEdit';
import { TRIAL_ACTION_PROTOCOL, TRIAL_EXAMPLES, TRIAL_RULE_PROTOCOL } from '@/utils/navigatorTrial';
import { _toDraftForTest, _triageProtocolForTest } from '@/utils/navigatorIntent';
import { buildTriageTools } from '@/utils/navigatorTools';
import { draftReady } from '@/utils/navigatorRegistry';
import { budgetPushAt, planAssistantPush, type PushInput } from '@/utils/navigatorPush';
import type { BudgetAlertDraft } from '@/utils/ledgerAlerts';

const PARTS = [LEDGER_EDIT_ACTION_PROTOCOL, LEDGER_EDIT_RULE_PROTOCOL, LEDGER_EDIT_EXAMPLES];

describe('「改一笔」接进分诊', () => {
  it('没在改账的轮次：协议里一个字都没有它', () => {
    for (const web of [false, true]) for (const trial of [false, true]) {
      const p = _triageProtocolForTest(web, trial);
      for (const part of PARTS) expect(p).not.toContain(part);
      expect(p).not.toContain('editLedger');
    }
  });

  it('在改账的轮次 = 原来那份 + 三段；和试炼那三段互不相干', () => {
    for (const web of [false, true]) for (const trial of [false, true]) {
      const p = _triageProtocolForTest(web, trial, true);
      for (const part of PARTS) expect(p.split(part)).toHaveLength(2);
      const stripped = p.replace(`\n${LEDGER_EDIT_ACTION_PROTOCOL}`, '').replace(`${LEDGER_EDIT_RULE_PROTOCOL}\n`, '').replace(`\n${LEDGER_EDIT_EXAMPLES}`, '');
      expect(stripped).toBe(_triageProtocolForTest(web, trial));
      for (const part of [TRIAL_ACTION_PROTOCOL, TRIAL_RULE_PROTOCOL, TRIAL_EXAMPLES]) expect(p.split(part)).toHaveLength(trial ? 2 : 1);
      expect(p.indexOf(LEDGER_EDIT_ACTION_PROTOCOL)).toBeLessThan(p.indexOf('\n规则：\n'));
      expect(p.endsWith(LEDGER_EDIT_EXAMPLES)).toBe(true);
    }
  });

  it('工具表：要了才有 edit_ledger，收尾的那个始终在最后', () => {
    const names = (edit: boolean) => buildTriageTools(false, false, edit).map(t => t.function.name);
    expect(names(false)).not.toContain('edit_ledger');
    expect(names(true)).toContain('edit_ledger');
    expect(names(true).slice(-1)).toEqual(['triage_result']);
  });
});

describe('动作 → 草稿', () => {
  const lunch: LedgerEntry = { id: 'e1', direction: 'expense', amount: 28, type: 'food', note: '午饭', channel: '微信', currency: 'CNY', source: 'ai', date: '2026-12-21', createdAt: new Date(2026, 11, 21, 12, 31) };
  const acc = (name: string): LedgerAccount => ({ id: name, name, kind: 'ewallet', order: 1, createdAt: new Date(2026, 0, 1) });
  const refs = [{ ref: 'L1', entry: lunch }];
  beforeEach(() => { world.settings = {}; world.entries = [lunch]; world.accounts = [acc('微信'), acc('花呗')]; });

  it('改账：编号要在这一轮给过的清单里', () => {
    const d = _toDraftForTest({ kind: 'editLedger', refs: ['L1'], amount: 32, channel: '花呗' }, [], refs as never);
    expect(d).toMatchObject({ kind: 'editLedger', entryId: 'e1', patch: { amount: 32, channel: '花呗' } });
    expect(draftReady(d!)).toBe(true);
    expect(_toDraftForTest({ kind: 'editLedger', refs: ['L1'], amount: 32 })).toBeUndefined();
  });
});

describe('预算提醒的通知', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m).getTime();
  const alert: BudgetAlertDraft = {
    kind: 'budgetAlert', why: 'at80', period: '2026-12', monthly: true, start: '2026-12-01', end: '2026-12-31', limit: 3000, spent: 2415, today: 115,
    perDay: 97, daysLeft: 11, dayNo: 21, days: 31, projected: 3500,
  };
  const input = (p: Partial<PushInput> = {}): PushInput => ({ now: at(15), presetName: '黑猫', promises: [], pushedPromiseIds: [], milestone: null, habitualMin: 20 * 60, ...p });

  it('写清是哪件事；和「助手找你」共用一天一条，它排前面', () => {
    const promise = { id: 'p1', dueAt: at(14), expireAt: at(14) + 3 * 86_400_000 };
    const plan = planAssistantPush(input({ promises: [promise], budget: { at: budgetPushAt(at(15)), alert } }));
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ kind: 'budget', ref: 'at80', alert });
    expect(plan[0].body).toContain('80%');
    // 没有预算提醒的日子照旧
    expect(planAssistantPush(input({ promises: [promise] }))[0]).toMatchObject({ kind: 'promise', body: '黑猫有话想跟你说' });
  });

  it('安静时段不发：夜里记完账，挪到第二天早上 8:30', () => {
    const morning = new Date(2026, 11, 22, 8, 30).getTime();
    expect(budgetPushAt(at(23, 10))).toBe(morning);
    expect(budgetPushAt(at(3))).toBe(new Date(2026, 11, 21, 8, 30).getTime());
    expect(budgetPushAt(at(15))).toBeGreaterThan(at(15));
    expect(budgetPushAt(at(15))).toBeLessThanOrEqual(at(16));
  });
});
