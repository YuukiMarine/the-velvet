import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttributeId } from '@/types';

/**
 * 助手 × 逆境试炼（第 38 批 n）：
 *   · 纯逻辑（navigatorTrial）：动作 → 草稿、卡片上的字、给模型看的状态行、协议里那几段；
 *   · 接进助手之后：分诊协议的四份变体、校验（toDraft）、确认卡的执行与撤销（走真的 trialRun，仓和库是假的）。
 */
const world = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  todos: [] as Array<{ id: string; title: string; attribute: string; isActive: boolean; archivedAt?: Date; extraBoosts?: Array<{ attribute: string; points: number }> }>,
  doneIds: [] as string[],
  rows: [] as unknown[],
  attributes: [] as Array<{ id: string; points: number }>,
  fined: 0,
}));

vi.mock('@/db', () => ({ db: { activities: { toArray: async () => world.rows.slice() } } }));
vi.mock('@/store/cloudSocial', () => ({ useCloudSocialStore: { getState: () => ({ orgs: [] }) } }));
vi.mock('@/store', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const toLocalDateKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    toLocalDateKey,
    useAppStore: {
      getState: () => ({
        user: { id: 'u' },
        settings: world.settings,
        todos: world.todos,
        activities: world.rows,
        attributes: world.attributes,
        fineTrial: async () => { world.fined += 1; return 'taken'; },
        ledgerAccounts: [],
        ledgerEntries: [],
        getDueTodosToday: () => world.todos.filter((t) => t.isActive && !t.archivedAt),
        getTodayTodoProgress: (id: string) => ({ isComplete: world.doneIds.includes(id) }),
        getCountercurrentWarnings: () => [],
        setCurrentPage: () => undefined,
        addActivity: async () => ({ activityId: 'a1', unlockHints: { achievements: 0, skills: 0 } }),
      }),
    },
  };
});
vi.mock('@/utils/native', () => ({ isNative: () => false }));
vi.mock('@/utils/notifications', () => ({ getNotifPermission: async () => 'granted', requestNotifPermission: async () => 'granted' }));
vi.mock('@/utils/feedback', () => ({ triggerLightHaptic: () => undefined, triggerSuccessFeedback: () => undefined }));

import {
  TOOLS_SYSTEM_TRIAL, TRIAL_ACTION_PROTOCOL, TRIAL_CUE_RE, TRIAL_EXAMPLES, TRIAL_RULE_PROTOCOL, TRIAL_TOOL,
  trialBusyReceipt, trialContextLines, trialDraftFromAction, trialDraftLine, trialPreviewLines, trialReceipt, trialTriageLine,
  type StartTrialDraft,
} from '@/utils/navigatorTrial';
import { newFocusRun, newRestRun, pauseRun, seriesRestOf, type TrialRun } from '@/utils/trial';
import { __resetTrialForTest, startTrial, useTrialStore } from '@/utils/trialRun';
import { _toDraftForTest, _triageProtocolForTest } from '@/utils/navigatorIntent';
import { buildTriageTools } from '@/utils/navigatorTools';
import {
  ACTION_META, buildDigestLines, buildPreviewLines, draftReady, emptyDraft, executeDraftDetailed, undoStartedTrial,
} from '@/utils/navigatorRegistry';

const MIN = 60_000;
const T0 = new Date('2026-12-20T10:00:00').getTime();
const NAMES: Record<AttributeId, string> = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const attrName = (id: AttributeId) => NAMES[id];
const DUE = [
  { id: 't1', title: '背单词', attribute: 'knowledge' as AttributeId },
  { id: 't2', title: '给妈妈打电话', attribute: 'kindness' as AttributeId },
];
const from = (a: Record<string, unknown>, fallback: AttributeId = 'guts') =>
  trialDraftFromAction({ kind: 'trial', ...a }, { dueTodos: DUE, fallback: [fallback] });
const draft = (p: Partial<StartTrialDraft> = {}): StartTrialDraft =>
  ({ kind: 'trial', label: '写论文', attribute: 'knowledge', mode: 'countdown', minutes: 45, ...p });
const focus = (p: Partial<{ minutes: number; label: string; mode: 'countdown' | 'stopwatch' }> = {}): TrialRun =>
  newFocusRun({ id: 'r1', mode: p.mode ?? 'countdown', minutes: p.minutes ?? 25, label: p.label ?? '背单词', attribute: 'knowledge', now: T0 });

describe('分诊给的动作 → 开试炼的草稿', () => {
  it('照着说的来：做什么、属性、时长', () => {
    expect(from({ label: '  写\n论文 ', attribute: 'knowledge', minutes: 45 }))
      .toEqual({ kind: 'trial', label: '写 论文', attribute: 'knowledge', mode: 'countdown', minutes: 45 });
  });

  it('时长：夹在 10–180，读不出来就一个番茄；字符串数字也认', () => {
    expect(from({ minutes: 5 }).minutes).toBe(10);
    expect(from({ minutes: 999 }).minutes).toBe(180);
    expect(from({ minutes: '40' }).minutes).toBe(40);
    expect(from({ minutes: 24.6 }).minutes).toBe(25);
    for (const bad of [undefined, null, 'abc', 0, -3, NaN]) expect(from({ minutes: bad }).minutes).toBe(25);
  });

  it('属性不认识 → 用上次开试炼选的那一项', () => {
    expect(from({ attribute: 'luck' }, 'charm').attribute).toBe('charm');
    expect(from({}, 'dexterity').attribute).toBe('dexterity');
  });

  it('他说了要同时记在几项上：带上另外那几项，最多三项；乱写的不认', () => {
    expect(from({ attribute: 'knowledge', more: ['guts', 'luck', 'knowledge', 'charm', 'kindness'] })).toMatchObject({ attribute: 'knowledge', more: ['guts', 'charm'] });
    for (const bad of [undefined, 'guts', [], ['luck'], ['knowledge'], 7]) expect(from({ attribute: 'knowledge', more: bad })).not.toHaveProperty('more');
    // 主的那一项没认出来：用认得的那几项
    expect(from({ attribute: 'luck', more: ['charm'] })).toMatchObject({ attribute: 'charm' });
    // 都没认出来：上次开试炼选的那几项
    expect(trialDraftFromAction({ kind: 'trial' }, { dueTodos: [], fallback: ['guts', 'charm'] })).toMatchObject({ attribute: 'guts', more: ['charm'] });
    // 任务带着副奖励：跟着任务走
    expect(trialDraftFromAction({ kind: 'trial', todoId: 't9', attribute: 'guts' }, { dueTodos: [{ id: 't9', title: '练琴', attribute: 'charm', more: ['dexterity'] }], fallback: ['guts'] }))
      .toEqual({ kind: 'trial', label: '练琴', attribute: 'charm', more: ['dexterity'], mode: 'countdown', minutes: 25, todoId: 't9' });
  });

  it('正计时只认明确的 true', () => {
    expect(from({ stopwatch: true }).mode).toBe('stopwatch');
    expect(from({ stopwatch: 'true' }).mode).toBe('countdown');
    expect(from({}).mode).toBe('countdown');
  });

  it('todoId 只认今天清单里的：对上了属性跟任务走、没写做什么就用任务名', () => {
    expect(from({ todoId: 't2', attribute: 'knowledge' })).toEqual({ kind: 'trial', label: '给妈妈打电话', attribute: 'kindness', mode: 'countdown', minutes: 25, todoId: 't2' });
    expect(from({ todoId: 't1', label: '背 50 个单词' }).label).toBe('背 50 个单词');
    // 编出来的 id：不绑任务，其余照旧
    const ghost = from({ todoId: 'nope', label: '看书', attribute: 'knowledge' });
    expect(ghost.todoId).toBeUndefined();
    expect(ghost).toMatchObject({ label: '看书', attribute: 'knowledge' });
  });

  it('连着几场：最多 4，读不出来 / 只有一场的不写；正计时没有这一项', () => {
    expect(from({ rounds: 3 }).rounds).toBe(3);
    expect(from({ rounds: '2' }).rounds).toBe(2);
    expect(from({ rounds: 9 }).rounds).toBe(4);
    for (const bad of [undefined, null, 1, 0, -2, 'abc', NaN]) expect(from({ rounds: bad })).not.toHaveProperty('rounds');
    expect(from({ rounds: 3, stopwatch: true })).not.toHaveProperty('rounds');
  });

  it('做什么太长会截短；不是字符串当没写', () => {
    expect(from({ label: '字'.repeat(200) }).label.length).toBe(60);
    expect(from({ label: 12 }).label).toBe('');
  });
});

describe('确认卡上的字 / 回执', () => {
  it('倒计时：做什么 + 多长时间 · 记在哪', () => {
    expect(trialPreviewLines(draft(), attrName)).toEqual(['「写论文」', '45 分钟 · 记在知识', '确认后钟马上开始走；到点会提醒']);
    expect(trialPreviewLines(draft({ minutes: 90 }), attrName)[1]).toBe('1 小时 30 分 · 记在知识');
  });

  it('正计时写明多久算通过；没写做什么显示「专注」', () => {
    const lines = trialPreviewLines(draft({ mode: 'stopwatch', label: ' ' }), attrName);
    expect(lines[0]).toBe('「专注」');
    expect(lines[1]).toBe('正计时 · 记在知识 · 满 25 分钟算通过');
  });

  it('对着任务开：做什么和任务名不一样才单列一行', () => {
    expect(trialPreviewLines(draft({ label: '背单词', todoId: 't1' }), attrName, '背单词')).toHaveLength(3);
    expect(trialPreviewLines(draft({ label: '背 50 个', todoId: 't1' }), attrName, '背单词')[2]).toBe('对着任务「背单词」');
  });

  it('给表演阶段看的那一行：说明确认后才开始', () => {
    expect(trialDraftLine(draft(), attrName)).toBe('- 开一场逆境试炼（专注计时）「写论文」：45 分钟，记在知识（确认后才开始计时）');
    expect(trialDraftLine(draft({ mode: 'stopwatch' }), attrName)).toContain('正计时');
  });

  it('连着几场：卡上写清每场多久、中间会歇', () => {
    const three = draft({ minutes: 25, rounds: 3 });
    expect(trialPreviewLines(three, attrName)).toEqual(['「写论文」', '25 分钟 × 3 场 · 记在知识', '确认后钟马上开始走；中间会歇，歇完自动接着下一场']);
    expect(trialDraftLine(three, attrName)).toBe('- 开一场逆境试炼（专注计时）「写论文」：连着 3 场、每场 25 分钟，记在知识（确认后才开始计时）');
    expect(trialReceipt(three, attrName)).toBe('开始计时了：「写论文」连着 3 场、每场 25 分钟，记在知识。每场到点会提醒，歇完自动接着下一场。');
    // 改成正计时以后，之前选的场数不作数
    expect(trialPreviewLines({ ...three, mode: 'stopwatch' }, attrName)[1]).toBe('正计时 · 记在知识 · 满 25 分钟算通过');
  });

  it('记在几项上的：卡上、给模型看的、回执里都列全', () => {
    const three = draft({ more: ['guts', 'charm'] });
    expect(trialPreviewLines(three, attrName)[1]).toBe('45 分钟 · 记在知识、胆量、魅力');
    expect(trialDraftLine(three, attrName)).toContain('记在知识、胆量、魅力（');
    expect(trialReceipt(three, attrName)).toContain('45 分钟，记在知识、胆量、魅力。');
  });

  it('没走满会扣 1 点的：按确认之前就写明，回执里再说一遍', () => {
    expect(trialPreviewLines(draft(), attrName, undefined, '知识').slice(-1)[0]).toBe('没走满扣 1 点知识，头 1 分钟除外');
    expect(trialReceipt(draft(), attrName, '知识')).toBe('开始计时了：「写论文」45 分钟，记在知识。到点会提醒，走满才算通过。没走满扣 1 点知识。');
    expect(trialDraftLine(draft(), attrName, '知识')).toBe('- 开一场逆境试炼（专注计时）「写论文」：45 分钟，记在知识（确认后才开始计时；他自己开了「没走满扣 1 点」，会从知识扣）');
  });

  it('回执是中性事实', () => {
    expect(trialReceipt(draft(), attrName)).toBe('开始计时了：「写论文」45 分钟，记在知识。到点会提醒，走满才算通过。');
    expect(trialReceipt(draft({ mode: 'stopwatch' }), attrName)).toContain('满 25 分钟算通过');
    expect(trialBusyReceipt({ label: '背单词' })).toBe('已经有一场试炼在走了（「背单词」），这次没有另开。');
    expect(trialBusyReceipt({ label: '' })).toContain('「专注」');
  });
});

describe('给模型看的状态行', () => {
  it('没有在走的 / 在休息 / 已经到点：分诊那一行是空的', () => {
    expect(trialTriageLine(null, T0)).toBe('');
    expect(trialTriageLine(newRestRun('r', 5, 'knowledge', T0), T0 + MIN)).toBe('');
    expect(trialTriageLine(focus(), T0 + 25 * MIN)).toBe('');
  });

  it('倒计时：做什么、约定多久、还剩几分钟（往上取整）', () => {
    expect(trialTriageLine(focus(), T0 + 12 * MIN + 30_000)).toBe('【逆境试炼】正在进行：「背单词」，约定 25 分钟，还剩约 13 分钟');
    expect(trialTriageLine(focus(), T0 + 24 * MIN + 59_000)).toContain('还剩约 1 分钟');
  });

  it('连着的几场：说是第几场；两场之间歇着也算「有一场在走」', () => {
    const four = newFocusRun({ id: 'r1', mode: 'countdown', minutes: 25, rounds: 4, label: '背单词', attribute: 'knowledge', now: T0 });
    expect(trialTriageLine(four, T0 + 10 * MIN)).toBe('【逆境试炼】正在进行：「背单词」，约定 25 分钟，还剩约 15 分钟（连着 4 场里的第 1 场）');
    const rest = seriesRestOf(four, T0 + 25 * MIN)!;
    expect(trialTriageLine(rest, T0 + 26 * MIN)).toBe('【逆境试炼】正在进行：连着 4 场，第 1 场刚走完、正歇着，歇完自动接着下一场「背单词」');
    expect(trialContextLines({ run: rest, now: T0 + 26 * MIN, today: { minutes: 0, sessions: 0, passed: 0 } })).toEqual([
      '【逆境试炼】他刚走完一场，正在休息（还剩约 4 分钟；连着 4 场，歇完自动接着第 2 场）',
    ]);
  });

  it('暂停中会标出来，钟不往下走', () => {
    const paused = pauseRun(focus(), T0 + 10 * MIN);
    expect(trialTriageLine(paused, T0 + 40 * MIN)).toBe('【逆境试炼】正在进行：「背单词」，约定 25 分钟，还剩约 15 分钟（暂停中）');
  });

  it('正计时：说已经走了多久', () => {
    expect(trialTriageLine(focus({ mode: 'stopwatch', label: '' }), T0 + 18 * MIN)).toBe('【逆境试炼】正在进行：「专注」，正计时，已经走了 18 分钟');
  });

  it('表演阶段：正在试炼的那一行带一句「回话短一点」', () => {
    const [line, ...rest] = trialContextLines({ run: focus(), now: T0 + 5 * MIN, today: { minutes: 0, sessions: 0, passed: 0 } });
    expect(rest).toEqual([]);
    expect(line.startsWith('【逆境试炼 · 他此刻正在专注】「背单词」，约定 25 分钟，还剩约 20 分钟')).toBe(true);
    expect(line).toContain('回话短一点');
    expect(line).toContain('别劝他停下');
  });

  it('表演阶段：休息中只有一句事实；今天试炼过的给合计', () => {
    const lines = trialContextLines({ run: newRestRun('r', 5, 'knowledge', T0), now: T0 + 2 * MIN, today: { minutes: 68, sessions: 3, passed: 2 } });
    expect(lines).toEqual([
      '【逆境试炼】他刚走完一场，正在休息（还剩约 3 分钟）',
      '今天在逆境试炼（番茄钟）里专注了 1 小时 8 分，通过 2 场、1 场提前收工',
    ]);
    expect(trialContextLines({ run: null, now: T0, today: { minutes: 25, sessions: 1, passed: 1 } }))
      .toEqual(['今天在逆境试炼（番茄钟）里专注了 25 分钟，通过 1 场']);
  });

  it('今天没碰过试炼、也没有在走的：一行都不加', () => {
    expect(trialContextLines({ run: null, now: T0, today: { minutes: 0, sessions: 0, passed: 0 } })).toEqual([]);
    // 到点了还没结算（App 在后台）：不说「正在专注」
    expect(trialContextLines({ run: focus(), now: T0 + 30 * MIN, today: { minutes: 0, sessions: 0, passed: 0 } })).toEqual([]);
  });
});

describe('线索词：这几轮话里提到了才把 trial 接进分诊协议', () => {
  it('提到番茄钟 / 专注 / 计时 / 试炼', () => {
    for (const hit of ['帮我开个番茄钟', '我想专注一会儿', '计时 30 分钟', '开一场试炼', '来个 Pomodoro', 'focus 一下']) expect(TRIAL_CUE_RE.test(hit)).toBe(true);
  });
  it('平常的话不触发', () => {
    for (const miss of ['今天跑了五公里', '午饭花了 35', '明天下午三点面试', '好累啊', '提醒我周五给妈妈打电话']) expect(TRIAL_CUE_RE.test(miss)).toBe(false);
  });
});

describe('分诊协议里的那几段', () => {
  it('写清了只认「现在就开始计时」，以及三种不出的情况', () => {
    expect(TRIAL_ACTION_PROTOCOL).toContain('{"kind":"trial"');
    expect(TRIAL_ACTION_PROTOCOL).toContain('10~180');
    expect(TRIAL_RULE_PROTOCOL).toContain('现在就开始计时');
    expect(TRIAL_RULE_PROTOCOL).toContain('是 activity');
    expect(TRIAL_RULE_PROTOCOL).toContain('不要再出');
  });

  it('示例每一行都是合法的分诊输出；trial 的能被解析成草稿', () => {
    const lines = TRIAL_EXAMPLES.split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(3);
    const drafts: StartTrialDraft[] = [];
    let other = 0;
    for (const line of lines) {
      const parsed = JSON.parse(line.slice(line.indexOf('→') + 1).trim()) as { actions: Array<Record<string, unknown>>; stance: string };
      expect(typeof parsed.stance).toBe('string');
      for (const a of parsed.actions) {
        if (a.kind === 'trial') drafts.push(trialDraftFromAction(a, { dueTodos: DUE, fallback: ['guts'] }));
        else other += 1;
      }
    }
    expect(drafts).toEqual([
      { kind: 'trial', label: '写论文', attribute: 'knowledge', mode: 'countdown', minutes: 45 },
      { kind: 'trial', label: '背单词', attribute: 'knowledge', mode: 'countdown', minutes: 25, todoId: 't1' },
      { kind: 'trial', label: '复习高数', attribute: 'knowledge', mode: 'countdown', minutes: 25, rounds: 3 },
    ]);
    // 至少有一条反例（已经做完的事不是 trial）
    expect(other).toBeGreaterThanOrEqual(1);
  });

  it('工具版：start_trial 的参数名和文本协议一致', () => {
    expect(TRIAL_TOOL.kind).toBe('trial');
    expect(Object.keys(TRIAL_TOOL.parameters.properties).sort()).toEqual(['attribute', 'label', 'minutes', 'more', 'rounds', 'stopwatch', 'todoId']);
    for (const k of Object.keys(TRIAL_TOOL.parameters.properties)) expect(TRIAL_ACTION_PROTOCOL).toContain(`"${k}":`);
    expect(TOOLS_SYSTEM_TRIAL).toContain('start_trial');
  });
});

describe('接进助手之后', () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (mem.has(k) ? (mem.get(k) as string) : null),
      setItem: (k: string, v: string) => { mem.set(k, String(v)); },
      removeItem: (k: string) => { mem.delete(k); },
    });
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    world.settings = {};
    world.todos = [
      { id: 't1', title: '背单词', attribute: 'knowledge', isActive: true },
      { id: 't2', title: '给妈妈打电话', attribute: 'kindness', isActive: true },
    ];
    world.doneIds = [];
    world.rows = [];
    world.attributes = [{ id: 'knowledge', points: 5 }];
    world.fined = 0;
    __resetTrialForTest();
  });
  afterEach(() => {
    __resetTrialForTest();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('分诊协议的四份变体', () => {
    it('不带 trial 的两份里一个字都没有它', () => {
      for (const web of [false, true]) {
        const p = _triageProtocolForTest(web);
        expect(p).not.toContain('"kind":"trial"');
        expect(p).not.toContain('番茄钟');
        expect(p).not.toContain('试炼');
      }
    });

    it('带 trial 的 = 原来那份 + 三段（动作 / 规则 / 示例），别的地方一个字不差', () => {
      for (const web of [false, true]) {
        const base = _triageProtocolForTest(web);
        const withTrial = _triageProtocolForTest(web, true);
        for (const part of [TRIAL_ACTION_PROTOCOL, TRIAL_RULE_PROTOCOL, TRIAL_EXAMPLES]) expect(withTrial.split(part)).toHaveLength(2);
        const stripped = withTrial
          .replace(`\n${TRIAL_ACTION_PROTOCOL}`, '')
          .replace(`${TRIAL_RULE_PROTOCOL}\n`, '')
          .replace(`\n${TRIAL_EXAMPLES}`, '');
        expect(stripped).toBe(base);
      }
    });

    it('动作接在清单末尾（规则之前）、规则接在查询表之前、示例在最后', () => {
      const p = _triageProtocolForTest(false, true);
      expect(p.indexOf(TRIAL_ACTION_PROTOCOL)).toBeLessThan(p.indexOf('\n规则：\n'));
      expect(p.indexOf('{"kind":"forget"')).toBeLessThan(p.indexOf(TRIAL_ACTION_PROTOCOL));
      expect(p.indexOf(TRIAL_RULE_PROTOCOL)).toBeGreaterThan(p.indexOf('\n规则：\n'));
      expect(p.endsWith(TRIAL_EXAMPLES)).toBe(true);
    });

    it('工具表：要了才有 start_trial', () => {
      const names = (web: boolean, trial: boolean) => buildTriageTools(web, trial).map((t) => t.function.name);
      expect(names(false, false)).not.toContain('start_trial');
      expect(names(true, false)).not.toContain('start_trial');
      expect(names(false, true)).toContain('start_trial');
      expect(names(true, true)).toEqual(expect.arrayContaining(['start_trial', 'search_web', 'triage_result']));
      // 收尾的 triage_result 始终排最后
      expect(names(true, true).slice(-1)).toEqual(['triage_result']);
    });
  });

  describe('校验：分诊的 trial 动作 → 卡片草稿', () => {
    it('正常出卡；属性缺省用上次开试炼选的', () => {
      expect(_toDraftForTest({ kind: 'trial', label: '写论文', attribute: 'knowledge', minutes: 45 }))
        .toEqual({ kind: 'trial', label: '写论文', attribute: 'knowledge', mode: 'countdown', minutes: 45 });
      expect(_toDraftForTest({ kind: 'trial', label: '画画', minutes: 30 })).toMatchObject({ attribute: 'knowledge' });
    });

    it('试炼在设置里关了：不出卡', () => {
      world.settings = { trialEnabled: false };
      expect(_toDraftForTest({ kind: 'trial', label: '写论文', attribute: 'knowledge', minutes: 45 })).toBeUndefined();
    });

    it('已经有一场在走：不出卡；只是在休息的话照出', () => {
      startTrial({ mode: 'countdown', minutes: 25, label: '背单词', attribute: 'knowledge' });
      expect(_toDraftForTest({ kind: 'trial', label: '写论文', attribute: 'knowledge', minutes: 45 })).toBeUndefined();
      __resetTrialForTest();
      useTrialStore.setState({ run: newRestRun('rest', 5, 'knowledge', T0) });
      expect(_toDraftForTest({ kind: 'trial', label: '写论文', attribute: 'knowledge', minutes: 45 })).toBeDefined();
      // 连着开的两场之间：钟自己会接着走，出了卡也开不起来
      const four = newFocusRun({ id: 'r1', mode: 'countdown', minutes: 25, rounds: 4, label: '背单词', attribute: 'knowledge', now: T0 });
      useTrialStore.setState({ run: seriesRestOf(four, T0 + 25 * MIN) });
      expect(_toDraftForTest({ kind: 'trial', label: '写论文', attribute: 'knowledge', minutes: 45 })).toBeUndefined();
    });

    it('todoId 只认今天还没做完的任务', () => {
      expect(_toDraftForTest({ kind: 'trial', todoId: 't2', minutes: 25 })).toMatchObject({ todoId: 't2', label: '给妈妈打电话', attribute: 'kindness' });
      world.doneIds = ['t2'];
      const d = _toDraftForTest({ kind: 'trial', todoId: 't2', label: '打电话', attribute: 'kindness', minutes: 25 }) as StartTrialDraft;
      expect(d.todoId).toBeUndefined();
      expect(d.label).toBe('打电话');
    });
  });

  describe('确认卡：执行与撤销', () => {
    it('动作表里有它：名字、章、空草稿、总能确认', () => {
      expect(ACTION_META.trial).toMatchObject({ label: '开始试炼', done: '已开始 ✓' });
      const empty = emptyDraft('trial') as StartTrialDraft;
      expect(empty).toEqual({ kind: 'trial', label: '', attribute: 'knowledge', mode: 'countdown', minutes: 25 });
      expect(draftReady(empty)).toBe(true);
    });

    it('卡片上的字用的是自定义的属性名；给模型看的是头两行', () => {
      world.settings = { attributeNames: { knowledge: '学识' } };
      expect(buildPreviewLines(draft({ label: '背 50 个', todoId: 't1' }))).toEqual([
        '「背 50 个」', '45 分钟 · 记在学识', '对着任务「背单词」', '确认后钟马上开始走；到点会提醒',
      ]);
      expect(buildDigestLines(draft())).toEqual(['「写论文」', '45 分钟 · 记在学识']);
    });

    it('确认 → 钟开始走；回执是事实，带着撤销要用的那一场的 id', async () => {
      const { receipt, undo } = await executeDraftDetailed(draft({ todoId: 't1' }));
      const run = useTrialStore.getState().run as TrialRun;
      expect(run).toMatchObject({ phase: 'focus', mode: 'countdown', label: '写论文', attribute: 'knowledge', todoId: 't1', plannedSec: 45 * 60, startedAt: T0 });
      expect(receipt).toBe('开始计时了：「写论文」45 分钟，记在知识。到点会提醒，走满才算通过。');
      expect(undo).toEqual({ kind: 'trial', runId: run.id });
    });

    it('连着几场：照着场数开；只说一场的不改他自己平时选的场数', async () => {
      await executeDraftDetailed(draft({ minutes: 25, rounds: 3 }));
      expect(useTrialStore.getState().run?.series).toMatchObject({ index: 1, total: 3, minutes: 25 });
      expect(useTrialStore.getState().prefs.rounds).toBe(3);
      expect(emptyDraft('trial')).toMatchObject({ rounds: 3 });
      await undoStartedTrial(useTrialStore.getState().run!.id);
      await executeDraftDetailed(draft({ minutes: 25 }));
      expect(useTrialStore.getState().run?.series).toBeUndefined();
      expect(useTrialStore.getState().prefs.rounds).toBe(3);
    });

    it('正计时照开；绑的任务已经不在清单里了就不绑', async () => {
      world.todos = world.todos.map((t) => (t.id === 't1' ? { ...t, isActive: false } : t));
      await executeDraftDetailed(draft({ mode: 'stopwatch', todoId: 't1' }));
      const run = useTrialStore.getState().run as TrialRun;
      expect(run.mode).toBe('stopwatch');
      expect(run.todoId).toBeUndefined();
    });

    it('已经有一场在走：不另开、不动原来那一场、没有可撤的', async () => {
      startTrial({ mode: 'countdown', minutes: 25, label: '背单词', attribute: 'knowledge' });
      const before = useTrialStore.getState().run;
      const { receipt, undo } = await executeDraftDetailed(draft());
      // 内容一样就行：执行前会从本机把那一场重新读一遍（见下一条），对象不是同一个
      expect(useTrialStore.getState().run).toEqual(before);
      expect(receipt).toBe('已经有一场试炼在走了（「背单词」），这次没有另开。');
      expect(undo).toBeNull();
    });

    it('本机还存着上次没走完的一场（开机还没接回来）：先接回来，不会把它盖掉', async () => {
      const old = newFocusRun({ id: 'old', mode: 'countdown', minutes: 60, label: '读论文', attribute: 'knowledge', now: T0 - 10 * MIN });
      localStorage.setItem('velvet:trial:run', JSON.stringify(old));
      const { receipt, undo } = await executeDraftDetailed(draft());
      expect(useTrialStore.getState().run?.id).toBe('old');
      expect(receipt).toContain('读论文');
      expect(undo).toBeNull();
    });

    it('撤销：那一场还在走 → 作废，不留记录', async () => {
      const { undo } = await executeDraftDetailed(draft());
      const runId = (undo as { runId: string }).runId;
      vi.setSystemTime(T0 + 3 * MIN);
      expect(await undoStartedTrial(runId)).toBe('那一场作废了，没有留下记录。');
      expect(useTrialStore.getState().run).toBeNull();
      // 不留结果卡：回执已经在对话里说过了，试炼页下次打开是干净的
      expect(useTrialStore.getState().result).toBeNull();
      expect(world.rows).toEqual([]);
    });

    it('记在几项上的照开；空草稿跟着上次选的那几项', async () => {
      await executeDraftDetailed(draft({ more: ['guts'] }));
      expect(useTrialStore.getState().run).toMatchObject({ attribute: 'knowledge', more: ['guts'] });
      expect(emptyDraft('trial')).toMatchObject({ attribute: 'knowledge', more: ['guts'] });
      // 从任务上开的：副奖励那几项也带着
      world.todos = [{ id: 't3', title: '练琴', attribute: 'charm', isActive: true, extraBoosts: [{ attribute: 'dexterity', points: 1 }] }];
      __resetTrialForTest();
      expect(_toDraftForTest({ kind: 'trial', todoId: 't3', minutes: 25 })).toMatchObject({ attribute: 'charm', more: ['dexterity'], todoId: 't3' });
    });

    it('开着「没走满扣 1 点」：卡上写明；过了头 1 分钟就不从这里撤——撤销是点一下就办的，不替他扣', async () => {
      world.settings = { trialFineEnabled: true, attributeNames: NAMES };
      expect(buildPreviewLines(draft())).toContain('没走满扣 1 点知识，头 1 分钟除外');
      expect(buildPreviewLines(draft({ mode: 'stopwatch' })).join()).not.toContain('扣 1 点');
      expect(buildPreviewLines(draft({ attribute: 'charm' })).join()).not.toContain('扣 1 点'); // 魅力没有点可扣
      const { receipt, undo } = await executeDraftDetailed(draft());
      expect(receipt).toContain('没走满扣 1 点知识');
      const runId = (undo as { runId: string }).runId;
      vi.setSystemTime(T0 + 3 * MIN);
      await expect(undoStartedTrial(runId)).rejects.toThrow('去试炼页收工');
      expect(useTrialStore.getState().run?.id).toBe(runId);
      vi.setSystemTime(T0 + 40_000);
      expect(await undoStartedTrial(runId)).toBe('那一场作废了，没有留下记录。');
      expect(world.fined).toBe(0);
    });

    it('撤销：那一场已经结束 / 换成了别的一场 → 什么都不动', async () => {
      const { undo } = await executeDraftDetailed(draft());
      const runId = (undo as { runId: string }).runId;
      __resetTrialForTest();
      expect(await undoStartedTrial(runId)).toContain('已经结束了');
      startTrial({ mode: 'countdown', minutes: 25, label: '另一场', attribute: 'guts' });
      const other = useTrialStore.getState().run;
      expect(await undoStartedTrial(runId)).toContain('已经结束了');
      expect(useTrialStore.getState().run).toBe(other);
    });
  });
});
