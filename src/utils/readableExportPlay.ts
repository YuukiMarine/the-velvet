/**
 * readableExportPlay.ts — 「给人看的」导出里后加的三张表（第 38 批 ff）：试炼记录 / 塔罗 / 愿望与倒计时。
 * 和 readableExport 一样全是纯函数：吃数组、吐文本。
 */
import { FORTUNE_META, TAROT_BY_ID, spreadPositionsFor } from '@/constants/tarot';
import type { Activity, CallingCard, DailyDivination, FateGlimpse, LongReading, Todo, Wish } from '@/types';
import { TRIAL_UNNAMED, trialAttrsOf, trialLabelOf, trialOf } from '@/utils/trial';
import {
  CSV_MIME, EXPORT_ATTRS, WEEK, asDate, dateOnly, dayKey, exportFilename, hhmm, inRange, isKey, toCsv,
  type AttrNames, type CsvValue, type ExportFile, type ExportRange,
} from '@/utils/readableExport';

const mins = (sec: number): number => Math.round(sec / 6) / 10;

// ── 试炼记录 ────────────────────────────────────────────────────────────────

export const trialsInRange = (list: Activity[], r: ExportRange): Array<{ a: Activity; d: Date }> => list
  .flatMap((a) => { const d = asDate(a.date); return d && trialOf(a) && inRange(dayKey(d), r) ? [{ a, d }] : []; })
  .sort((x, y) => x.d.getTime() - y.d.getTime());

export interface TrialsInput { activities: Activity[]; names: AttrNames; range: ExportRange; today: string }

/** 一场一行。老版本没记的几样（几点开始、离开过没有）留空，不拿别的数凑 @copy */
export function buildTrialsCsv(o: TrialsInput): ExportFile {
  const header = [
    '日期', '星期', '开始', '收工', '做什么', '结果', '怎么计时', '约好（分钟）', '专注（分钟）', '记在', '加点', '其中逆境加成',
    '暂停几次', '离开几次', '离开（分钟）', '严格', '没走满扣 1 点', '连着几场', '改短前（分钟）',
  ];
  const rows = trialsInRange(o.activities, o.range).map(({ a, d }): CsvValue[] => {
    const t = trialOf(a)!, from = asDate(t.startedAt);
    return [
      dayKey(d), WEEK[d.getDay()], from ? hhmm(from) : '', hhmm(d), trialLabelOf(a) || TRIAL_UNNAMED, t.passed ? '通过' : '提前收工',
      t.mode === 'stopwatch' ? '正计时' : '倒计时', t.plannedMin > 0 ? t.plannedMin : '', mins(t.sec),
      trialAttrsOf(a).map((k) => o.names[k] ?? k).join('、'), EXPORT_ATTRS.reduce((n, k) => n + (Number(a.pointsAwarded?.[k]) || 0), 0), t.bonus || '',
      t.pauses ?? '', t.leaves ?? '', t.awaySec !== undefined ? mins(t.awaySec) : '', t.strict ? '是' : '',
      t.fine === 'taken' ? '扣了' : t.fine === 'on' ? '开着，没扣' : '',
      t.round ? `第 ${t.round} 场${t.rounds ? `，约了 ${t.rounds} 场` : ''}` : '', t.amendedFrom ? mins(t.amendedFrom) : '',
    ];
  });
  return { filename: exportFilename('trials', o.range, o.today, 'csv'), mime: CSV_MIME, text: toCsv(header, rows), count: rows.length };
}

// ── 塔罗 ────────────────────────────────────────────────────────────────────

export interface TarotInput {
  daily: DailyDivination[];
  readings: LongReading[];
  glimpses: FateGlimpse[];
  names: AttrNames;
  range: ExportRange;
  today: string;
}

const cardName = (id: string): string => TAROT_BY_ID[id]?.name ?? id;
// @copy
const side = (o: string | undefined): string => (o === 'reversed' ? '逆位' : o === 'upright' ? '正位' : '');
const say = (s: string | undefined): string => (s ?? '').trim();

/**
 * 一张牌一行：每日抽的、占卜牌阵里的每一张、追问的那一张。
 * 一次占卜的解读只写在它的第一张牌那行（一篇长文抄三遍没法看）；窥探命运没有新牌，单独一行，不算进张数。
 * @copy
 */
export function buildTarotCsv(o: TarotInput): ExportFile {
  const header = ['日期', '哪一种', '问的是', '位置', '牌', '正逆', '运势', '加成', '解读', '建议', '手记'];
  const list: Array<{ day: string; ts: number; row: CsvValue[]; cards: number }> = [];
  const on = (day: string): boolean => isKey(day) && inRange(day, o.range);
  for (const d of o.daily) {
    if (!on(d.date)) continue;
    const e = d.effect;
    list.push({
      day: d.date, ts: 0, cards: 1,
      row: [d.date, '每日一张', '', '', cardName(d.cardId), side(d.orientation), d.fortune ? FORTUNE_META[d.fortune]?.label ?? '' : '', e ? `${o.names[e.attribute] ?? e.attribute} ×${e.multiplier}` : '', say(d.narration), say(d.advice), say(d.memo)],
    });
  }
  for (const r of o.readings) {
    const made = asDate(r.createdAt), picked = r.picked ?? [], pos = spreadPositionsFor(r.period, picked.length), day = dateOnly(r.createdAt);
    if (on(day)) picked.forEach((c, i) => list.push({
      day, ts: (made?.getTime() ?? 0) + i, cards: 1,
      row: [day, '占卜', say(r.question), pos[i] ?? '', cardName(c.cardId), side(c.orientation), '', '', i ? '' : say(r.content), '', i ? '' : say(r.memo)],
    }));
    for (const f of r.followUps ?? []) {
      const k = dateOnly(f.createdAt);
      if (on(k)) list.push({ day: k, ts: asDate(f.createdAt)?.getTime() ?? 0, cards: 1, row: [k, '追问', say(f.question), '', cardName(f.cardId), side(f.orientation), '', '', say(f.content), '', ''] });
    }
  }
  for (const g of o.glimpses) {
    const day = dateOnly(g.createdAt);
    if (on(day)) list.push({ day, ts: asDate(g.createdAt)?.getTime() ?? 0, cards: 0, row: [day, '窥探命运', '', '', (g.days ?? []).map((x) => `${cardName(x.cardId)}${x.orientation === 'reversed' ? '（逆）' : ''}`).join('、'), '', '', '', [g.verdict, g.summary, g.outlook].map(say).filter(Boolean).join('\n'), say(g.advice), ''] });
  }
  list.sort((a, b) => (a.day === b.day ? a.ts - b.ts : a.day < b.day ? -1 : 1));
  return { filename: exportFilename('tarot', o.range, o.today, 'csv'), mime: CSV_MIME, text: toCsv(header, list.map((x) => x.row)), count: list.reduce((n, x) => n + x.cards, 0) };
}

// ── 愿望与倒计时 ────────────────────────────────────────────────────────────

/** 从哪天到哪天「在」：还没了结的一直算在 */
const lives = (from: string, to: string, r: ExportRange): boolean => (!r.to || !from || from <= r.to) && (!r.from || !to || to >= r.from);
const wishEnd = (w: Wish): string => dateOnly(w.fulfilledAt) || dateOnly(w.archivedAt);
/** 自己立的愿望（不含它底下拆出来的小步） */
export const wishesInRange = (list: Wish[], r: ExportRange): Wish[] => list.filter((w) => !w.parentId && lives(dateOnly(w.createdAt), wishEnd(w), r));
/** 倒计时 / 宣告卡；行动终端派出来的 24 小时小步不算 */
export const cardsInRange = (list: CallingCard[], r: ExportRange): CallingCard[] => list.filter((c) => !c.terminal && lives(isKey(c.startDate) ? c.startDate : dateOnly(c.createdAt), dateOnly(c.archivedAt), r));

export interface WishesInput { wishes: Wish[]; cards: CallingCard[]; todos: Todo[]; range: ExportRange; today: string }

// @copy
export const wishState = (w: Wish): string => (w.fulfilledAt ? '已实现' : w.status === 'active' ? '进行中' : w.status === 'done' ? '已完成' : '已收起');
// @copy
export const cardState = (c: CallingCard, today: string): string => {
  if (!c.archived) return c.targetDate && c.targetDate < today ? '日子过了' : '进行中';
  return c.archiveReason === 'auto_todos' ? '达成' : c.archiveReason === 'auto_date' ? '日子到了' : '已收起';
};

// @copy
export function buildWishesCsv(o: WishesInput): ExportFile {
  const header = ['类型', '标题', '状态', '进度', '开始', '目标日期', '结束', '步骤', '挂着几件任务', '说明', '现在的情况', '进度怎么来的'];
  const steps = (w: Wish): string => [
    ...(w.steps ?? []).map((s) => ({ t: s.title, done: !!s.done })),
    ...o.wishes.filter((x) => x.parentId === w.id).map((x) => ({ t: x.title, done: x.status === 'done' || !!x.fulfilledAt })),
  ].map((s) => `${s.done ? '✓' : '○'} ${s.t}`).join('；');
  const wishRows = wishesInRange(o.wishes, o.range).map((w) => ({
    from: dateOnly(w.createdAt),
    row: [
      '愿望', w.title, wishState(w), typeof w.progressPct === 'number' ? `${Math.round(w.progressPct)}%` : '', dateOnly(w.createdAt), '', wishEnd(w), steps(w),
      o.todos.filter((t) => t.wishId === w.id).length || '', say(w.note), say(w.currentState), say(w.progressBasis),
    ] as CsvValue[],
  }));
  const cardRows = cardsInRange(o.cards, o.range).map((c) => {
    const from = isKey(c.startDate) ? c.startDate : dateOnly(c.createdAt);
    return { from, row: [c.targetDate ? '倒计时' : '宣告', c.title, cardState(c, o.today), '', from, c.targetDate ?? '', dateOnly(c.archivedAt), '', c.linkedTodoIds?.length || '', say(c.subtitle), '', ''] as CsvValue[] };
  });
  const rows = [...wishRows, ...cardRows].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)).map((x) => x.row);
  return { filename: exportFilename('wishes', o.range, o.today, 'csv'), mime: CSV_MIME, text: toCsv(header, rows), count: rows.length };
}
