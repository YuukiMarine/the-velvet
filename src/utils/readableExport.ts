/**
 * readableExport.ts — 「给人看的」导出（第 38 批 o）：把本机的数据写成能直接打开的文件。
 *
 * 和备份的区别：备份（services/backup）是给 App 恢复用的整库 JSON；这里出的是
 *   - CSV：表格软件（Excel / Numbers / WPS）直接打开，一行一条；
 *   - Markdown：笔记软件（Obsidian / Notion…）或打印，按天排好。
 * 只出不进——这些文件不能再导回来。
 *
 * 这个文件全是纯函数（吃数组、吐文本），方便单测；试炼 / 塔罗 / 愿望与倒计时三张表在 readableExportPlay；
 * 读库 / 下载 / 分享在 services/readableExport。
 * 时间一律按本机时区写（和 App 里看到的一致）。
 */
import type { Activity, AttributeId, LedgerEntry, NavigatorMessageRow, PeriodSummary, Todo, TodoCompletion } from '@/types';
import { catMeta, INCOME_META, roundMoney } from '@/utils/ledgerFormat';
import { glueBubbles } from '@/utils/navigatorBubbles';
import { fmtMinutes } from '@/utils/trial';
import { latinName } from '@/i18n/core';
import { recordTextOf } from '@/utils/recordText';

export const EXPORT_ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
export type AttrNames = Record<AttributeId, string>;

/** 一份导出的文件 */
export interface ExportFile {
  filename: string;
  mime: string;
  text: string;
  /** 写进去多少条（记录 / 任务 / 流水 / 总结 / 消息）；0 = 这个范围里没有东西 */
  count: number;
}

// ── 日期 ────────────────────────────────────────────────────────────────────

export const p2 = (n: number): string => String(n).padStart(2, '0');
/** 本地日期键 YYYY-MM-DD */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hhmm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
// @copy
export const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** Date / ISO 字符串 / 毫秒 → Date；读不出来的给 null（从备份恢复过的老数据里，日期字段偶尔是字符串） */
export const asDate = (v: unknown): Date | null => {
  const d = v instanceof Date ? v : typeof v === 'string' || typeof v === 'number' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
export const isKey = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const dateOnly = (v: unknown): string => {
  const d = asDate(v);
  return d ? dayKey(d) : '';
};

// ── 时间范围 ────────────────────────────────────────────────────────────────

export type ExportRangeId = 'all' | 'year' | 'month' | 'lastMonth' | 'custom';
/** from / to 都是 YYYY-MM-DD，含两端；缺 = 不设限 */
export interface ExportRange {
  id: ExportRangeId;
  from?: string;
  to?: string;
}

export function resolveRange(id: ExportRangeId, today: string, custom: { from?: string; to?: string } = {}): ExportRange {
  const [y, m] = today.split('-').map(Number);
  const lastDay = (yy: number, mm: number): number => new Date(yy, mm, 0).getDate();
  switch (id) {
    case 'all':
      return { id };
    case 'year':
      return { id, from: `${y}-01-01`, to: `${y}-12-31` };
    case 'month':
      return { id, from: `${y}-${p2(m)}-01`, to: `${y}-${p2(m)}-${p2(lastDay(y, m))}` };
    case 'lastMonth': {
      const yy = m === 1 ? y - 1 : y;
      const mm = m === 1 ? 12 : m - 1;
      return { id, from: `${yy}-${p2(mm)}-01`, to: `${yy}-${p2(mm)}-${p2(lastDay(yy, mm))}` };
    }
    case 'custom': {
      let from = isKey(custom.from) ? custom.from : undefined;
      let to = isKey(custom.to) ? custom.to : undefined;
      // 填反了就换过来，别给一个空结果
      if (from && to && from > to) [from, to] = [to, from];
      return { id, from, to };
    }
  }
}

export const inRange = (key: string, r: ExportRange): boolean => (!r.from || key >= r.from) && (!r.to || key <= r.to);

/** 给人看的范围说法：全部 / 2026 年 / 2026 年 12 月 / 2026-01-01 ~ 2026-03-31 @copy */
export function rangeLabel(r: ExportRange): string {
  if (!r.from && !r.to) return '全部';
  if (r.id === 'year' && r.from) return `${r.from.slice(0, 4)} 年`;
  if ((r.id === 'month' || r.id === 'lastMonth') && r.from) return `${r.from.slice(0, 4)} 年 ${Number(r.from.slice(5, 7))} 月`;
  return `${r.from ?? '最早'} ~ ${r.to ?? '至今'}`;
}

/** 文件名里的范围：2026 / 2026-12 / 2026-01-01_2026-03-31；全部 = all-导出那天 */
const rangeSlug = (r: ExportRange, today: string): string => {
  if (!r.from && !r.to) return `all-${today}`;
  if (r.id === 'year' && r.from) return r.from.slice(0, 4);
  if ((r.id === 'month' || r.id === 'lastMonth') && r.from) return r.from.slice(0, 7);
  return `${r.from ?? 'start'}_${r.to ?? today}`;
};
/** 文件名一律 ASCII：中文文件名在一些分享目标 / 安卓的文件 URI 里会出岔子 */
export const exportFilename = (what: string, r: ExportRange, today: string, ext: 'csv' | 'md' | 'zip'): string =>
  `the-velvet-${what}-${rangeSlug(r, today)}.${ext}`;

// ── CSV ─────────────────────────────────────────────────────────────────────

export type CsvValue = string | number | null | undefined;

/**
 * 一个单元格。
 * - 数字原样写（负数不加防护：它本来就是数）；
 * - 文本以 = + - @ 制表符 回车 开头的，表格软件会当公式算（写着「-5kg」的记录会变成 #NAME?，
 *   从别处粘进来的「=HYPERLINK(…)」会真的执行）→ 前面补一个单引号，这是通行做法；
 * - 带逗号 / 引号 / 换行 / 首尾空白的用引号包起来，引号本身写两遍。
 */
export function csvCell(v: CsvValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 带 BOM 的 UTF-8（Excel 不带 BOM 会把中文读成乱码）、CRLF 换行 */
export function toCsv(header: string[], rows: CsvValue[][]): string {
  return `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export const CSV_MIME = 'text/csv;charset=utf-8';
const MD_MIME = 'text/markdown;charset=utf-8';

// ── 成长记录 ────────────────────────────────────────────────────────────────

/** 系统替你记下的那些行各叫什么（Record 保证种类加了新的这里不会漏） @copy */
const CATEGORY_LABEL: Record<NonNullable<Activity['category']>, string> = {
  skill_unlock: '技能解锁',
  achievement_unlock: '成就',
  level_up: '升级',
  weekly_goal: '周目标',
  countercurrent: '逆流',
  trial_fine: '试炼没走满', starter: '上手',
  shadow_defeat: '战场',
  confidant: '同伴',
  calling_card_clear: '倒计时达成',
  ledger: '记账',
  terminal_clear: '终端',
  bigdeal_step: '大事 · 一步',
  bigdeal_clear: '大事收官',
  wish_fulfilled: '愿望实现',
  return: '回归',
};
// @copy
const METHOD_LABEL: Record<Activity['method'], string> = { local: '手动', todo: '任务', battle: '战场' };

/** 这一行是什么：自己记的 = 记录；计时计出来的 = 试炼；其余是系统事件 @copy */
export const activityKind = (a: Activity): string => (a.category ? CATEGORY_LABEL[a.category] ?? '其它' : a.trial ? '试炼' : '记录');

const pointsOf = (a: Activity): number[] => EXPORT_ATTRS.map((k) => Number(a.pointsAwarded?.[k]) || 0);

/** 范围内的记录，从早到晚；日期读不出来的放不进任何一天，略过 */
function actsInRange(list: Activity[], r: ExportRange): Array<{ a: Activity; d: Date }> {
  const out: Array<{ a: Activity; d: Date }> = [];
  for (const a of list) {
    const d = asDate(a.date);
    if (d && inRange(dayKey(d), r)) out.push({ a, d });
  }
  return out.sort((x, y) => x.d.getTime() - y.d.getTime());
}

export interface RecordsInput {
  activities: Activity[];
  names: AttrNames;
  range: ExportRange;
  today: string;
  /** 愿望 id → 标题（记录挂在哪个愿望上） */
  wishTitles?: Record<string, string>;
}

// @copy
export function buildRecordsCsv(o: RecordsInput): ExportFile {
  const header = [
    '日期', '时间', '星期', '内容', '类型', '方式', ...EXPORT_ATTRS.map((k) => o.names[k]), '合计',
    '重要', '补记', '专注分钟', '试炼', '升级', '愿望', '天气',
  ];
  const rows = actsInRange(o.activities, o.range).map(({ a, d }): CsvValue[] => {
    const pts = pointsOf(a);
    return [
      dayKey(d), hhmm(d), WEEK[d.getDay()], recordTextOf(a) ?? '', activityKind(a), METHOD_LABEL[a.method] ?? '',
      ...pts, pts.reduce((x, y) => x + y, 0),
      a.important ? '是' : '', a.backfilled ? '是' : '',
      a.trial ? Math.round(a.trial.sec / 60) : '', a.trial ? (a.trial.passed ? '通过' : '提前收工') : '',
      (a.levelUps ?? []).map((l) => `${o.names[l.attribute] ?? l.attribute} Lv.${l.fromLevel}→${l.toLevel}`).join('；'),
      a.wishId ? o.wishTitles?.[a.wishId] ?? '' : '',
      a.weather ? [a.weather.text, a.weather.temp !== undefined ? `${Math.round(a.weather.temp)}°` : ''].filter(Boolean).join(' ') : '',
    ];
  });
  return { filename: exportFilename('records', o.range, o.today, 'csv'), mime: CSV_MIME, text: toCsv(header, rows), count: rows.length };
}

// ── 任务清单 ────────────────────────────────────────────────────────────────

// @copy
export function todoStatus(t: Todo, today: string): string {
  if (t.isBigDeal && t.clearedActivityId) return '已收官';
  if (!t.isActive) return t.completedAt ? '已完成' : '已归档';
  if (t.startDate && t.startDate > today) return '未开始';
  return '进行中';
}

// @copy
const todoMode = (t: Todo): string => {
  if (t.isBigDeal) return '大事';
  const base = t.stepGoal ? `走到 ${t.stepGoal} 步` : t.frequency === 'count' ? (t.isLongTerm ? '长期' : '多次') : '单次';
  return t.repeatDaily && !t.isLongTerm ? `${base} · 每日重复` : base;
};

export interface TodosInput {
  todos: Todo[];
  completions: TodoCompletion[];
  names: AttrNames;
  today: string;
  wishTitles?: Record<string, string>;
}

/** 任务清单是「现在的样子」，不分时间范围：一条任务一行，带它一共打过几次卡 @copy */
export function buildTodosCsv(o: TodosInput): ExportFile {
  const agg = new Map<string, { total: number; days: number; last: string }>();
  for (const c of o.completions) {
    const n = Number(c.count) || 0;
    if (n <= 0) continue;
    const cur = agg.get(c.todoId) ?? { total: 0, days: 0, last: '' };
    cur.total += n;
    cur.days += 1;
    if (c.date > cur.last) cur.last = c.date;
    agg.set(c.todoId, cur);
  }
  const header = [
    '任务', '状态', '类型', '属性', '点数', '额外加成', '目标次数', '累计完成次数', '完成过的天数', '最近一次完成',
    '每周哪几天', '开始日期', '截止', '重要', '步骤', '创建日期', '完成日期', '归档日期', '愿望',
  ];
  const all = WEEK.map((_, i) => i);
  const list = [...o.todos].sort((a, b) => (asDate(a.createdAt)?.getTime() ?? 0) - (asDate(b.createdAt)?.getTime() ?? 0));
  const rows = list.map((t): CsvValue[] => {
    const c = agg.get(t.id);
    // 不写成 1/3：表格软件会当成 1 月 3 日
    const steps = t.isBigDeal && t.steps?.length ? `${t.steps.length} 步做完 ${t.steps.filter((s) => s.done).length} 步` : '';
    const days = t.weekdays?.length && t.weekdays.length < 7 ? all.filter((i) => t.weekdays!.includes(i)).map((i) => WEEK[i]).join(' ') : '';
    return [
      t.title, todoStatus(t, o.today), todoMode(t), o.names[t.attribute] ?? t.attribute, t.points,
      (t.extraBoosts ?? []).map((b) => `${o.names[b.attribute] ?? b.attribute} +${b.points}`).join('；'),
      t.frequency === 'count' ? t.targetCount ?? 1 : '', c?.total ?? 0, c?.days ?? 0, c?.last ?? '',
      days, t.startDate ?? '', t.deadline ? `${t.deadline}${t.deadlineTime ? ` ${t.deadlineTime}` : ''}` : '',
      t.important ? '是' : '', steps, dateOnly(t.createdAt), dateOnly(t.completedAt), dateOnly(t.archivedAt),
      t.wishId ? o.wishTitles?.[t.wishId] ?? '' : '',
    ];
  });
  // 任务不分范围：文件名只带导出那天
  return { filename: `the-velvet-todos-${o.today}.csv`, mime: CSV_MIME, text: toCsv(header, rows), count: rows.length };
}

// ── 记账流水 ────────────────────────────────────────────────────────────────

// @copy
export const ledgerKind = (e: LedgerEntry): string => {
  if (e.direction === 'expense') return e.refund ? '退款' : '支出';
  if (e.direction === 'income') return '收入';
  if (e.direction === 'transfer') return '转账';
  return e.adjustKind === 'initial' ? '期初余额' : '对账';
};

export interface LedgerInput {
  entries: LedgerEntry[];
  range: ExportRange;
  today: string;
}

/**
 * 一笔一行。「金额」照库里存的写（正数；对账是差额、可负）；
 * 「收支」是给求和用的带符号数：支出为负、收入和退款为正，转账 / 对账 / 期初不算收支所以留空——
 * 这一列直接求和就是这段时间的结余。
 * @copy
 */
export function buildLedgerCsv(o: LedgerInput): ExportFile {
  const header = ['日期', '类型', '金额', '收支', '币种', '分类', '细类', '账户', '转入账户', '备注', '值不值', '对账后余额', '记入方式', '记入时间'];
  const list = o.entries
    .filter((e) => isKey(e.date) && inRange(e.date, o.range))
    .sort((a, b) => (a.date === b.date ? (asDate(a.createdAt)?.getTime() ?? 0) - (asDate(b.createdAt)?.getTime() ?? 0) : a.date < b.date ? -1 : 1));
  const rows = list.map((e): CsvValue[] => {
    const amount = roundMoney(Number(e.amount) || 0);
    const flow = e.direction === 'expense' ? (e.refund ? amount : -amount) : e.direction === 'income' ? amount : '';
    const cat = e.direction === 'expense' ? catMeta(e.type).label : e.direction === 'income' ? INCOME_META[e.incomeType ?? 'other']?.label ?? '' : '';
    const made = asDate(e.createdAt);
    return [
      e.date, ledgerKind(e), amount, flow === '' ? '' : roundMoney(flow), e.currency ?? '', cat, e.category ?? '',
      e.channel ?? '', e.toChannel ?? '', e.note ?? '',
      e.evalWorth === 'worth' ? '值' : e.evalWorth === 'notWorth' ? '不值' : '',
      e.direction === 'adjust' && typeof e.balanceAfter === 'number' ? roundMoney(e.balanceAfter) : '',
      e.source === 'ai' ? '助手 / 识别' : '手动', made ? `${dayKey(made)} ${hhmm(made)}` : '',
    ];
  });
  return { filename: exportFilename('ledger', o.range, o.today, 'csv'), mime: CSV_MIME, text: toCsv(header, rows), count: rows.length };
}

// ── Markdown 小工具 ─────────────────────────────────────────────────────────

/**
 * 多行文本放进 Markdown：一段之内的换行写成硬换行（行尾两个空格），空行分段；
 * 续行 / 续段按 indent 缩进（列表项里是两个空格，引用块里是 "> "，正文里是空串）。首尾的空行去掉。
 * 行首的 # 和 > 前面补一个反斜杠：这些都是用户 / 助手说的原话，App 里是照字面显示的，别在导出的文件里变成标题和引用。
 */
export const mdLines = (text: string, indent: string): string => {
  const paras = text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/)
    .map((p) => p.split('\n').map((l) => l.replace(/\s+$/, '').replace(/^(\s*)([#>])/, '$1\\$2')).filter(Boolean))
    .filter((p) => p.length);
  return paras.map((p) => p.join(`  \n${indent}`)).join(`\n${indent.replace(/\s+$/, '')}\n${indent}`);
};
/** 表格单元格里的竖线和换行 */
const mdCell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
/** 「知识 +3 · 胆量 -1」；全是 0 给空串 */
const pointsText = (pts: number[], names: AttrNames): string =>
  EXPORT_ATTRS.map((k, i) => (pts[i] ? `${names[k]} ${signed(pts[i])}` : '')).filter(Boolean).join(' · ');
// @copy
const cnDate = (k: string): string => `${Number(k.slice(5, 7))} 月 ${Number(k.slice(8, 10))} 日`;
// @copy
const cnMonth = (k: string): string => `${k.slice(0, 4)} 年 ${Number(k.slice(5, 7))} 月`;

// ── 成长档案（Markdown）──────────────────────────────────────────────────────

export interface JournalAttr {
  id: AttributeId;
  name: string;
  level: number;
  points: number;
  /** 这一级的称号（有就写） */
  title?: string;
}
export interface JournalInput {
  activities: Activity[];
  names: AttrNames;
  range: ExportRange;
  today: string;
  userName?: string;
  /** 现在的属性面板（导出那一刻的等级 / 累计点数） */
  attrs?: JournalAttr[];
}

/** 一条记录在档案里的一行 @copy */
function journalLine(a: Activity, d: Date, names: AttrNames): string {
  const tag = a.trial ? `〔试炼 · ${a.trial.passed ? '通过' : '提前收工'}〕` : a.category ? `〔${activityKind(a)}〕` : '';
  const pts = pointsText(pointsOf(a), names);
  const tail = [
    pts ? ` — ${pts}` : '',
    a.important ? ' ★' : '',
    a.backfilled ? '（补记）' : '',
  ].join('');
  return `- **${hhmm(d)}** ${tag}${mdLines((recordTextOf(a) ?? '').trim() || '（没有写内容）', '  ')}${tail}`;
}

/**
 * 成长档案：一份从头读得下去的东西。开头是现在的属性面板和这段时间的小结，后面按月、按天排记录（从早到晚）。
 * 系统事件（升级 / 成就 / 逆流…）也在里面，前面带个〔〕标出来——它们是这段路上的路标。
 * @copy
 */
export function buildJournalMd(o: JournalInput): ExportFile {
  const acts = actsInRange(o.activities, o.range);
  const out: string[] = ['# 成长档案', ''];
  out.push(`> ${[o.userName?.trim(), `靛蓝色房间 · ${latinName(false)}`, `导出于 ${o.today}`].filter(Boolean).join(' · ')}  `);
  out.push(`> 范围：${rangeLabel(o.range)}`, '');

  if (o.attrs?.length) {
    out.push('## 现在的我', '', '| 属性 | 等级 | 累计点数 |', '| --- | --- | --- |');
    for (const at of o.attrs) out.push(`| ${mdCell(at.name)} | Lv.${at.level}${at.title ? ` ${mdCell(at.title)}` : ''} | ${at.points} |`);
    out.push('');
  }

  // 这段时间的小结：自己记的、有记录的日子、各项净增、试炼
  const own = acts.filter(({ a }) => !a.category);
  const days = new Set(own.map(({ d }) => dayKey(d)));
  const sum = EXPORT_ATTRS.map(() => 0);
  for (const { a } of acts) pointsOf(a).forEach((n, i) => { sum[i] += n; });
  const trials = own.filter(({ a }) => a.trial);
  const focusMin = Math.round(trials.reduce((n, { a }) => n + (a.trial?.sec ?? 0), 0) / 60);
  out.push('## 这段时间', '');
  if (!acts.length) {
    out.push('这个范围里还没有记录。', '');
  } else {
    out.push(`- 一共 ${acts.length} 条，其中自己记下的 ${own.length} 条；有记录的日子 ${days.size} 天`);
    const net = pointsText(sum, o.names);
    if (net) out.push(`- 各项变化：${net}`);
    if (trials.length) out.push(`- 逆境试炼：${trials.length} 场，通过 ${trials.filter(({ a }) => a.trial?.passed).length} 场，一共专注 ${fmtMinutes(focusMin)}`);
    out.push('');
  }

  let month = '';
  let day = '';
  for (const { a, d } of acts) {
    const k = dayKey(d);
    if (k.slice(0, 7) !== month) {
      if (month) out.push('');
      month = k.slice(0, 7);
      const inMonth = acts.filter((x) => dayKey(x.d).slice(0, 7) === month);
      const mSum = EXPORT_ATTRS.map(() => 0);
      for (const x of inMonth) pointsOf(x.a).forEach((n, i) => { mSum[i] += n; });
      const mNet = pointsText(mSum, o.names);
      out.push(`## ${cnMonth(k)}`, '', `${inMonth.length} 条${mNet ? ` · ${mNet}` : ''}`, '');
    }
    if (k !== day) {
      if (day && day.slice(0, 7) === month) out.push('');
      day = k;
      out.push(`### ${cnDate(k)} ${WEEK[d.getDay()]}`, '');
    }
    out.push(journalLine(a, d, o.names));
    for (const l of a.levelUps ?? []) out.push(`  - ↑ ${o.names[l.attribute] ?? l.attribute} 升到 Lv.${l.toLevel}`);
  }
  return { filename: exportFilename('journal', o.range, o.today, 'md'), mime: MD_MIME, text: `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`, count: acts.length };
}

// ── 成长总结（Markdown）──────────────────────────────────────────────────────

// @copy
const PERIOD_LABEL: Record<PeriodSummary['period'], string> = { week: '周总结', month: '月总结', year: '年度总结' };
const PERIOD_ORDER: Record<PeriodSummary['period'], number> = { week: 0, month: 1, year: 2 };

/** 老记录的单个 followUp + 新的 followUps 合成一列（口径同 utils/summaryAI.followUpsOf） */
function followUpsOf(s: PeriodSummary): NonNullable<PeriodSummary['followUps']> {
  const list = s.followUps ? [...s.followUps] : [];
  if (s.followUp && !list.some((f) => f.question === s.followUp!.question && f.answer === s.followUp!.answer)) list.unshift(s.followUp);
  return list;
}

/** 总结正文本身是 Markdown：里面的标题往下降两级，别和这份文件自己的「## 每一篇」打架 */
const demoteHeadings = (md: string): string => md.replace(/^(#{1,4})(?=\s)/gm, (_m, h: string) => `##${h}`);

export interface SummariesInput {
  summaries: PeriodSummary[];
  range: ExportRange;
  today: string;
  /** 自带风格的名字按现在的叫法写（主题包能改）；没给就用存着的那个 */
  writerOf?: (s: PeriodSummary) => string;
}

/** 周 / 月 / 年总结的全文，按时间排；范围按「这一期和范围有没有交集」算 @copy */
export function buildSummariesMd(o: SummariesInput): ExportFile {
  const list = o.summaries
    .filter((s) => isKey(s.startDate) && isKey(s.endDate) && (!o.range.to || s.startDate <= o.range.to) && (!o.range.from || s.endDate >= o.range.from))
    .sort((a, b) => (a.startDate === b.startDate ? PERIOD_ORDER[a.period] - PERIOD_ORDER[b.period] : a.startDate < b.startDate ? -1 : 1));
  const out: string[] = ['# 成长总结', '', `> 靛蓝色房间 · ${latinName(false)} · 导出于 ${o.today}  `, `> 范围：${rangeLabel(o.range)} · 共 ${list.length} 篇`, ''];
  if (!list.length) out.push('这个范围里还没有总结。', '');
  for (const s of list) {
    const meta = [
      `${s.startDate} ~ ${s.endDate}`, PERIOD_LABEL[s.period] ?? '总结',
      `记录 ${s.activityCount ?? 0} 条`, `共 ${signed(s.totalPoints ?? 0)} 点`,
      s.promptPresetName ? `执笔：${o.writerOf?.(s) ?? s.promptPresetName}` : '',
    ].filter(Boolean).join(' · ');
    out.push(`## ${s.label || `${s.startDate} ~ ${s.endDate}`}`, '', `*${meta}*`, '', demoteHeadings((s.content ?? '').trim()) || '（正文是空的）', '');
    for (const f of followUpsOf(s)) {
      if (!f?.question?.trim() && !f?.answer?.trim()) continue;
      out.push(`**追问**：${mdLines((f.question ?? '').trim(), '')}`, '', demoteHeadings((f.answer ?? '').trim()), '');
    }
    out.push('---', '');
  }
  return { filename: exportFilename('summaries', o.range, o.today, 'md'), mime: MD_MIME, text: `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`, count: list.length };
}

// ── 和助手的对话（Markdown）──────────────────────────────────────────────────

/** 隔了这么久再开口，重新标一次是谁、几点（和喂给模型的历史同一个口径） */
const CHAT_GAP_MS = 5 * 60 * 1000;

export interface ChatInput {
  /** 消息行（图片的 data URL 用不上：只看有没有） */
  messages: NavigatorMessageRow[];
  /** 会话 id → 这场会话是哪个人格 */
  sessionPreset: Record<string, string>;
  /** 人格 id → 名字 */
  presetNames: Record<string, string>;
  userName?: string;
  range: ExportRange;
  today: string;
  /** 卡片写成哪几行（第一行是「种类」）；服务层接到卡片注册表上，这里不认识具体的卡 */
  describeCard?: (m: NavigatorMessageRow) => string[];
}

// @copy
const cardStatus = (m: NavigatorMessageRow): string =>
  m.undone ? '已撤销' : m.cardStatus === 'done' ? '已确认' : m.cardStatus === 'cancelled' ? '已取消' : '没有确认';

/**
 * 对话按天排，一天之内谁在说话标在前面。助手一条回复切出来的几泡按原标点接回一段；
 * 卡片写成引用块（做了什么 / 确认没有 / 回执）；图片只留一个记号（原图不进这份文件）。
 * @copy
 */
export function buildChatMd(o: ChatInput): ExportFile {
  const me = o.userName?.trim() || '我';
  const nameOf = (m: NavigatorMessageRow): string => o.presetNames[o.sessionPreset[m.sessionId] ?? ''] ?? '助手';
  const rows = o.messages
    .filter((m) => typeof m.createdAt === 'number' && Number.isFinite(m.createdAt) && inRange(dayKey(new Date(m.createdAt)), o.range))
    .sort((a, b) => a.createdAt - b.createdAt);

  const personas = new Set(rows.filter((m) => m.role === 'cat').map(nameOf));
  const title = personas.size === 1 ? `和${[...personas][0]}的对话` : '和助手的对话';
  const out: string[] = [`# ${title}`, ''];
  out.push(`> 靛蓝色房间 · ${latinName(false)} · 导出于 ${o.today}  `);
  out.push(`> 范围：${rangeLabel(o.range)} · 共 ${rows.length} 条  `);
  out.push('> 聊天原文只存在你的设备上；这份文件是你自己导出的副本，放在哪、给谁看由你决定。', '');
  if (!rows.length) out.push('这个范围里还没有对话。', '');

  let day = '';
  // 正在拼的这一段（同一个人连着说的）：speaker 是标头，paras 是还没转成 Markdown 的原文段落
  let cur: { speaker: string; ts: number; paras: string[]; lastSep?: string; lastWasCat: boolean } | null = null;
  let lastTs = 0;
  const flush = (): void => {
    if (!cur) return;
    out.push(`**${cur.speaker}** · ${hhmm(new Date(cur.ts))}`, '', cur.paras.map((p) => mdLines(p, '')).filter(Boolean).join('\n\n'), '');
    cur = null;
  };

  for (const m of rows) {
    const d = new Date(m.createdAt);
    const k = dayKey(d);
    if (k !== day) {
      flush();
      day = k;
      out.push(`## ${k.slice(0, 4)} 年 ${cnDate(k)} ${WEEK[d.getDay()]}`, '');
      lastTs = 0;
    }
    const gap = !lastTs || m.createdAt - lastTs > CHAT_GAP_MS;
    lastTs = m.createdAt;

    if (m.role === 'card') {
      flush();
      const lines = o.describeCard?.(m) ?? [];
      const [kind, ...detail] = lines.length ? lines : ['卡片'];
      const body = [`〔${kind} · ${cardStatus(m)}${m.userEdited ? ' · 手改过' : ''}〕`, ...detail, ...(m.receipt?.trim() ? [`↳ ${m.receipt.trim()}`] : [])];
      out.push(body.map((l) => `> ${mdLines(l, '> ')}`).join('  \n'), '');
      continue;
    }
    if (m.role === 'summary') {
      flush();
      if (m.text?.trim()) out.push(`> 〔早前的对话收进了记忆〕${mdLines(m.text.trim(), '> ')}`, '');
      continue;
    }

    const isCat = m.role === 'cat';
    const speaker = isCat ? nameOf(m) : me;
    const text = (m.text ?? '').trim();
    const pieces: string[] = [];
    if (m.imageDataUrl) pieces.push(`〔图片${m.imageDesc?.trim() ? `：${m.imageDesc.trim().replace(/\s*\n\s*/g, ' ')}` : ''}〕`);
    if (text) pieces.push(text);
    if (!pieces.length) continue;

    if (cur && cur.speaker === speaker && !gap) {
      // 助手同一条回复的几泡：按当时切掉的标点接回去（没有记录的老消息按句读补）；其余的另起一段
      if (isCat && cur.lastWasCat && text && !m.imageDataUrl) {
        cur.paras[cur.paras.length - 1] = glueBubbles(cur.paras[cur.paras.length - 1], cur.lastSep, text);
      } else {
        cur.paras.push(...pieces);
      }
    } else {
      flush();
      cur = { speaker, ts: m.createdAt, paras: [...pieces], lastWasCat: false };
    }
    cur.lastSep = m.sep;
    cur.lastWasCat = isCat && !!text;
    if (isCat && m.sources?.length) {
      cur.paras.push(`来源：${m.sources.map((s) => `[${(s.title || s.site || s.url).replace(/[[\]]/g, ' ').trim()}](${s.url})`).join('、')}`);
      cur.lastWasCat = false;
    }
  }
  flush();
  return { filename: exportFilename('chat', o.range, o.today, 'md'), mime: MD_MIME, text: `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`, count: rows.length };
}
