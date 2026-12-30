/**
 * navigatorTrial — 助手这一侧的「逆境试炼」（第 38 批 n）：让它知道你正在试炼，以及替你开一场（一张确认卡）。
 *
 * 这里全是纯函数：不碰仓、不碰时钟（now 传进来）。读状态在 navigatorIntent，真正开钟在 navigatorRegistry。
 *   · 知情：正在试炼 / 正在歇 / 今天专注了多少 → 表演阶段的背景行。正在试炼的那一行顺带一句「回话短一点」——
 *     人是专注途中抽空来说话的，这时候追话、起新话头是在拆他的台。
 *   · 开一场：分诊多一种 action（trial）。**只在这几轮话里提到了番茄钟 / 专注 / 计时 / 试炼时才进协议**
 *     （TRIAL_CUE_RE；和「出现时间线索词才带日历表」同一个做法）——其余的轮次，分诊提示词和以前一个字都不差：
 *     那份提示词是拿评测调出来的，新加的这一段还没在真实模型上跑过评测，影响面先收在用得上它的那几轮里。
 *   · 只认「现在就开始计时」的明确要求；已经有一场在走就不再出卡（分诊看得到、校验再挡一道）。
 */
import type { AttributeId } from '@/types';
import {
  TRIAL_ATTRS, TRIAL_ATTR_MAX, TRIAL_CUSTOM_MAX, TRIAL_CUSTOM_MIN, TRIAL_ROUNDS_MAX, TRIAL_STOPWATCH_PASS_MIN, TRIAL_UNIT_MIN,
  attrsOf, clampMinutes, clampRounds, cleanAttrs, elapsedSec, fmtMinutes, isPaused, remainingSec, splitAttrs,
  type TrialMode, type TrialRun,
} from '@/utils/trial';

/** 「开一场试炼」确认卡的草稿（助手动作表里的一种） */
export interface StartTrialDraft {
  kind: 'trial';
  /** 这一场做什么（可以空：记录上写「专注」） */
  label: string;
  attribute: AttributeId;
  /** 还记在哪几项（最多再两项，第 38 批 aa）；只记一项的不写 */
  more?: readonly AttributeId[];
  mode: TrialMode;
  /** 倒计时多长（分钟，10–180）；正计时不看它 */
  minutes: number;
  /** 连着开几场（第 38 批 y，「开三个番茄」）；只开一场的不写。正计时没有这一项 */
  rounds?: number;
  /** 对着今天清单里的哪条任务开的 */
  todoId?: string;
}

/** 今天清单里还没做完的任务（todoId 只认这里面的） */
export interface TrialTodoRef { id: string; title: string; attribute: AttributeId; /** 任务上的副奖励记在哪几项 */ more?: readonly AttributeId[] }

const cleanLabel = (v: unknown): string => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * 分诊给的动作 → 草稿。收口规则：
 *   · todoId 必须是今天清单里还没做完的（防幻觉）；对上了，属性跟任务走、没写做什么就用任务名；
 *   · 他说了同时记几项的带上 more（最多三项）；属性不认识 → 用上次开试炼选的那几项；
 *   · 时长夹在 10–180 分钟，读不出来就一个番茄（25）；连着几场最多 4，读不出来就一场。
 */
export function trialDraftFromAction(
  a: Record<string, unknown>,
  ctx: { dueTodos: readonly TrialTodoRef[]; fallback: readonly AttributeId[] },
): StartTrialDraft {
  const todo = typeof a.todoId === 'string' && a.todoId ? ctx.dueTodos.find((t) => t.id === a.todoId) : undefined;
  const m = Math.round(Number(a.minutes));
  const rounds = a.stopwatch === true ? 1 : clampRounds(Number(a.rounds ?? 1));
  const named = cleanAttrs([a.attribute, ...(Array.isArray(a.more) ? a.more : [])]);
  return {
    kind: 'trial',
    label: cleanLabel(a.label) || todo?.title.slice(0, 60) || '',
    ...splitAttrs(todo ? attrsOf(todo) : named.length ? named : ctx.fallback),
    mode: a.stopwatch === true ? 'stopwatch' : 'countdown',
    minutes: Number.isFinite(m) && m > 0 ? clampMinutes(m) : TRIAL_UNIT_MIN,
    ...(rounds > 1 ? { rounds } : {}),
    ...(todo ? { todoId: todo.id } : {}),
  };
}

// @copy
const whatOf = (d: Pick<StartTrialDraft, 'label'>): string => d.label.trim() || '专注';
/** 连着开的场数；正计时、只开一场都是 1 */
export const roundsOf = (d: Pick<StartTrialDraft, 'mode' | 'rounds'>): number => (d.mode === 'stopwatch' ? 1 : clampRounds(d.rounds ?? 1));
// @copy
const spanOf = (d: Pick<StartTrialDraft, 'mode' | 'minutes' | 'rounds'>): string =>
  (d.mode === 'stopwatch' ? '正计时' : roundsOf(d) > 1 ? `连着 ${roundsOf(d)} 场、每场 ${fmtMinutes(d.minutes)}` : fmtMinutes(d.minutes));
// @copy
const placeOf = (d: Pick<StartTrialDraft, 'attribute' | 'more'>, attrName: (id: AttributeId) => string): string => `记在${attrsOf(d).map(attrName).join('、')}`;

/** 确认卡上的几行（头两行也进卡片实录给模型看）。fined：没走满会从哪一项扣 1 点（不扣是空，见 trialRun.fineIfStarted） @copy */
export function trialPreviewLines(d: StartTrialDraft, attrName: (id: AttributeId) => string, todoTitle?: string, fined = ''): string[] {
  return [
    `「${whatOf(d)}」`,
    d.mode === 'stopwatch'
      ? `正计时 · ${placeOf(d, attrName)} · 满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟算通过`
      : `${roundsOf(d) > 1 ? `${fmtMinutes(d.minutes)} × ${roundsOf(d)} 场` : spanOf(d)} · ${placeOf(d, attrName)}`,
    // 做什么和任务名不一样时才单列一行（一样的话第一行已经是它了）
    ...(todoTitle && todoTitle.trim() !== d.label.trim() ? [`对着任务「${todoTitle}」`] : []),
    roundsOf(d) > 1 ? '确认后钟马上开始走；中间会歇，歇完自动接着下一场' : '确认后钟马上开始走；到点会提醒',
    ...(fined ? [`没走满扣 1 点${fined}，头 1 分钟除外`] : []),
  ];
}

/** 表演阶段看的那一行（本轮开出的卡片） */
export const trialDraftLine = (d: StartTrialDraft, attrName: (id: AttributeId) => string, fined = ''): string =>
  `- 开一场逆境试炼（专注计时）「${whatOf(d)}」：${spanOf(d)}，${placeOf(d, attrName)}（确认后才开始计时${fined ? `；他自己开了「没走满扣 1 点」，会从${fined}扣` : ''}）`;

/** 开成了的回执（中性事实，口吻交给人格自己的回复） @copy */
export const trialReceipt = (d: StartTrialDraft, attrName: (id: AttributeId) => string, fined = ''): string =>
  (d.mode === 'stopwatch'
    ? `开始计时了：「${whatOf(d)}」正计时，${placeOf(d, attrName)}。满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，收工去试炼页。`
    : `开始计时了：「${whatOf(d)}」${spanOf(d)}，${placeOf(d, attrName)}。${roundsOf(d) > 1 ? '每场到点会提醒，歇完自动接着下一场。' : '到点会提醒，走满才算通过。'}${fined ? `没走满扣 1 点${fined}。` : ''}`);

/** 已经有一场在走、这张卡没有另开 @copy */
export const trialBusyReceipt = (run: Pick<TrialRun, 'label'>): string =>
  `已经有一场试炼在走了（「${run.label.trim() || '专注'}」），这次没有另开。`;

// ── 给模型看的状态行 ──

const minsLeft = (run: TrialRun, now: number): number => Math.max(1, Math.ceil(remainingSec(run, now) / 60));

/** 正在走的这一场，一句话（分诊和表演共用的事实部分）；休息中 / 已经到点返回 null */
function focusFact(run: TrialRun | null, now: number): string | null {
  if (!run || run.phase !== 'focus') return null;
  if (remainingSec(run, now) <= 0) return null;
  const what = `「${run.label.trim() || '专注'}」`;
  const nth = run.series ? `（连着 ${run.series.total} 场里的第 ${run.series.index} 场）` : '';
  const paused = `${nth}${isPaused(run) ? '（暂停中）' : ''}`;
  if (run.mode === 'stopwatch') return `${what}，正计时，已经走了 ${Math.floor(elapsedSec(run, now) / 60)} 分钟${paused}`;
  return `${what}，约定 ${fmtMinutes(Math.round(run.plannedSec / 60))}，还剩约 ${minsLeft(run, now)} 分钟${paused}`;
}

/** 他此刻是不是正在试炼（专注阶段、钟还没走完；暂停着也算——人还在那一场里）。助手这时候不起话头、不补一句（navigatorPace 的调用处用） */
export const trialFocusing = (run: TrialRun | null, now: number): boolean => !!run && run.phase === 'focus' && remainingSec(run, now) > 0;

/** 连着开的两场之间正歇着：钟自己会接着走，也算「有一场在走」（再出一张卡也开不起来） */
function betweenFact(run: TrialRun | null, now: number): string | null {
  if (!run?.series || run.phase !== 'rest' || remainingSec(run, now) <= 0) return null;
  return `连着 ${run.series.total} 场，第 ${run.series.index} 场刚走完、正歇着，歇完自动接着下一场「${run.label.trim() || '专注'}」`;
}

/** 分诊数据块里的那一行：有一场在走才有（协议里说了「写着正在进行就不要再出 trial」） */
export function trialTriageLine(run: TrialRun | null, now: number): string {
  const fact = focusFact(run, now) ?? betweenFact(run, now);
  return fact ? `【逆境试炼】正在进行：${fact}` : '';
}

export interface TrialTodayFacts { minutes: number; sessions: number; passed: number }

/**
 * 表演阶段背景资料里的几行：
 *   · 正在试炼：事实 + 一句怎么说话（只有这时候才带指令——人在专注，回话要短）；
 *   · 正在歇：一句事实；
 *   · 今天试炼过：合计（他问起「我今天专注了多久」时答得上）。
 */
export function trialContextLines(i: { run: TrialRun | null; now: number; today: TrialTodayFacts }): string[] {
  const out: string[] = [];
  const fact = focusFact(i.run, i.now);
  if (fact) {
    out.push(`【逆境试炼 · 他此刻正在专注】${fact}（他是专注途中抽空来说话的：回话短一点，别起新话头、别追问，也别劝他停下；别的事等他收工再聊）`);
  } else if (i.run && i.run.phase === 'rest' && remainingSec(i.run, i.now) > 0) {
    const more = i.run.series ? `；连着 ${i.run.series.total} 场，歇完自动接着第 ${i.run.series.index + 1} 场` : '';
    out.push(`【逆境试炼】他刚走完一场，正在休息（还剩约 ${minsLeft(i.run, i.now)} 分钟${more}）`);
  }
  if (i.today.sessions > 0) {
    const missed = i.today.sessions - i.today.passed;
    out.push(`他今天在逆境试炼（番茄钟）里专注了 ${fmtMinutes(i.today.minutes)}，通过 ${i.today.passed} 场${missed > 0 ? `、${missed} 场提前收工` : ''}`);
  }
  return out;
}

// ── 分诊协议里的那几段（试炼开着、而且话里有线索词才接进去） ──

/**
 * 线索词：这几轮话里出现了才把 trial 那一段接进分诊协议。宁可宽一点（「专注」是常用词）——
 * 接进去只是让模型多认识一种卡，开不开还是看那条「只认现在就开始计时的明确要求」。
 */
export const TRIAL_CUE_RE = /番茄|专注|计时|试炼|pomodoro|focus/i;

/** actions 清单里多出来的一种 */
export const TRIAL_ACTION_PROTOCOL =
  `{"kind":"trial","label":"这一场做什么","attribute":"knowledge|guts|dexterity|kindness|charm","more":["guts"],"minutes":25,"rounds":1,"stopwatch":false,"todoId":"今日未完成待办里的 id"}（用户**明确要你现在开始专注计时**：「开个番茄钟」「帮我计时 40 分钟，我要背单词」「开一场试炼」。label 是这段时间要做的事（没说就给空串）；他自己说了要同时记在几项上才给 more（attribute 之外的那几项，最多 ${TRIAL_ATTR_MAX - 1} 个），没说就省略；minutes 是他说的时长（${TRIAL_CUSTOM_MIN}~${TRIAL_CUSTOM_MAX}，没说就 ${TRIAL_UNIT_MIN}）；他说了要连着几个 / 几场（「开三个番茄」）才给 rounds（最多 ${TRIAL_ROUNDS_MAX}，中间会自动歇）；他说正计时 / 不限时长才给 stopwatch:true；这一场就是在做【今日未完成待办】里的某一条才带 todoId，否则省略这个字段）`;

/** 规则里多出来的一条 */
export const TRIAL_RULE_PROTOCOL =
  `- 「开个番茄钟 / 帮我计时 / 开一场试炼」出 trial：只认**现在就开始计时**的明确要求。已经做完的事（「刚专注学了一小时」）是 activity；只是说要去做什么（「我去背单词了」）、问番茄钟怎么用，都不出 trial。数据里写着【逆境试炼】正在进行，说明已经有一场在走，不要再出。`;

/** 末尾补的示例（每行「说明 → JSON」，和协议里其它示例同形） */
export const TRIAL_EXAMPLES = [
  `输入末句：帮我开个 45 分钟的番茄钟，我要写论文 → {"actions":[{"kind":"trial","label":"写论文","attribute":"knowledge","minutes":45}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
  `今日未完成待办有 id=t1「背单词」，末句：对着背单词开一场试炼吧 → {"actions":[{"kind":"trial","label":"背单词","attribute":"knowledge","minutes":25,"todoId":"t1"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
  `输入末句：来三个番茄钟，复习高数 → {"actions":[{"kind":"trial","label":"复习高数","attribute":"knowledge","minutes":25,"rounds":3}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
  `输入末句：刚才专注写了一小时代码 → {"actions":[{"kind":"activity","text":"专注写代码一小时","points":{"knowledge":2,"guts":0,"dexterity":1,"kindness":0,"charm":0},"important":false}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
].join('\n');

/** 工具版分诊多出来的那个工具（kind 与文本协议一致，校验走同一个 trialDraftFromAction） */
export const TRIAL_TOOL = {
  name: 'start_trial', kind: 'trial',
  description: '用户明确要你现在开始专注计时（「开个番茄钟」「帮我计时 40 分钟背单词」「开一场试炼」）。已经做完的事用 record_activity；只是说要去做什么、问番茄钟怎么用都不调；【逆境试炼】写着正在进行时不调。',
  parameters: {
    type: 'object',
    properties: {
      label: { type: 'string', description: '这段时间要做的事（没说留空）' },
      attribute: { type: 'string', enum: [...TRIAL_ATTRS] },
      more: { type: 'array', items: { type: 'string', enum: [...TRIAL_ATTRS] }, maxItems: TRIAL_ATTR_MAX - 1, description: '他自己说了要同时记在几项上才填：attribute 之外的那几项，没说就不填' },
      minutes: { type: 'integer', minimum: TRIAL_CUSTOM_MIN, maximum: TRIAL_CUSTOM_MAX, description: `他说的时长，没说就 ${TRIAL_UNIT_MIN}` },
      rounds: { type: 'integer', minimum: 1, maximum: TRIAL_ROUNDS_MAX, description: '他说了要连着开几个 / 几场才填（中间会自动歇），没说就不填' },
      stopwatch: { type: 'boolean', description: '他说正计时 / 不限时长才填 true' },
      todoId: { type: 'string', description: '这一场就是在做【今日未完成待办】里的某一条才填，取自清单' },
    },
    required: ['attribute', 'minutes'],
  },
};

/** 试炼开着时接在工具版系统提示后面的一条 */
export const TOOLS_SYSTEM_TRIAL = `
- 用户明确要你**现在开始专注计时**（「开个番茄钟」「帮我计时 40 分钟」「开一场试炼」）时调 start_trial——它也是一张卡。已经做完的事是 record_activity；只是说要去做什么、问番茄钟怎么用都不调；【逆境试炼】写着正在进行时不调。`;
