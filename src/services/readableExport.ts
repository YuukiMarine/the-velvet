/**
 * services/readableExport.ts — 「给人看的」导出：读库 + 落文件（第 38 批 o）。
 *
 * 文本怎么生成在 utils/readableExport（纯函数）；这里把库里的表读出来、接上属性名 / 人格名 / 卡片注册表，
 * 再交给 native.exportTextFile（原生：分享面板；网页：下载）。
 *
 * 和备份不是一回事：这些文件只出不进。记账流水、聊天原文平时只存在本机——这里是用户自己点的导出，
 * 文件落在用户自己选的地方，不经过任何服务器。
 */
import { db } from '@/db';
import { toLocalDateKey, useAppStore } from '@/store';
import { mergedNavigatorPresets } from '@/constants/navigatorPresets';
import { getAttributeLevelTitle } from '@/utils/attributeLevelTitles';
import { exportTextFile } from '@/utils/native';
import { ACTION_META, buildPreviewLines, navAttrName, type NavigatorDraft } from '@/utils/navigatorRegistry';
import {
  EXPORT_ATTRS, buildChatMd, buildJournalMd, buildLedgerCsv, buildRecordsCsv, buildSummariesMd, buildTodosCsv, dayKey, inRange,
  type AttrNames, type ExportFile, type ExportRange,
} from '@/utils/readableExport';
import type { Activity, NavigatorMessageRow } from '@/types';
import { voiceNameOf } from '@/utils/summaryAI';

export type ReadableKind = 'journal' | 'records' | 'todos' | 'ledger' | 'summaries' | 'chat';

export interface ReadableItem {
  kind: ReadableKind;
  title: string;
  format: 'Markdown' | 'CSV';
  desc: string;
  /** 数量后面跟的量词 */
  unit: string;
  /** 受不受时间范围管（任务清单是「现在的样子」，不分时间） */
  ranged: boolean;
}

// @copy
export const READABLE_ITEMS: ReadableItem[] = [
  { kind: 'journal', title: '成长档案', format: 'Markdown', desc: '记录按月、按天排好，开头带属性面板。放进笔记软件，或者打印出来', unit: '条记录', ranged: true },
  { kind: 'records', title: '成长记录', format: 'CSV', desc: '一条记录一行，五项加点各占一列', unit: '条', ranged: true },
  { kind: 'todos', title: '任务清单', format: 'CSV', desc: '一条任务一行，带状态和累计完成次数。不分时间范围', unit: '条', ranged: false },
  { kind: 'ledger', title: '记账流水', format: 'CSV', desc: '一笔一行。「收支」那一列直接求和就是结余', unit: '笔', ranged: true },
  { kind: 'summaries', title: '成长总结', format: 'Markdown', desc: '周 / 月 / 年总结的全文，连同追问', unit: '篇', ranged: true },
  { kind: 'chat', title: '和助手的对话', format: 'Markdown', desc: '聊天原文，按天排好。图片只留一个记号', unit: '条', ranged: true },
];

const attrNames = (): AttrNames => Object.fromEntries(EXPORT_ATTRS.map((k) => [k, navAttrName(k)])) as AttrNames;

/** 范围 → 消息表 createdAt 索引上的毫秒区间（本地零点到当天最后一毫秒） */
function msBounds(r: ExportRange): [number, number] {
  const at = (k: string, end: boolean): number => {
    const [y, m, d] = k.split('-').map(Number);
    return end ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime() : new Date(y, m - 1, d).getTime();
  };
  return [r.from ? at(r.from, false) : 0, r.to ? at(r.to, true) : Number.MAX_SAFE_INTEGER];
}

const actInRange = (a: Activity, r: ExportRange): boolean => {
  const d = a.date instanceof Date ? a.date : new Date(a.date);
  return !Number.isNaN(d.getTime()) && inRange(dayKey(d), r);
};
const summaryInRange = (s: { startDate: string; endDate: string }, r: ExportRange): boolean =>
  (!r.to || s.startDate <= r.to) && (!r.from || s.endDate >= r.from);

/** 每一项在这个范围里各有多少（界面上先给个数；0 的那一项按钮是灰的） */
export async function countReadable(range: ExportRange): Promise<Record<ReadableKind, number>> {
  const s = useAppStore.getState();
  const acts = s.activities.filter((a) => actInRange(a, range)).length;
  const [lo, hi] = msBounds(range);
  const [ledger, summaries, chat] = await Promise.all([
    db.ledgerEntries.toArray().then((rows) => rows.filter((e) => typeof e.date === 'string' && inRange(e.date, range)).length).catch(() => 0),
    db.summaries.toArray().then((rows) => rows.filter((x) => summaryInRange(x, range)).length).catch(() => 0),
    db.navigatorMessages.where('createdAt').between(lo, hi, true, true).count().catch(() => 0),
  ]);
  return { journal: acts, records: acts, todos: s.todos.length, ledger, summaries, chat };
}

const wishTitleMap = async (): Promise<Record<string, string>> => {
  const rows = await db.wishes.toArray().catch(() => []);
  return Object.fromEntries(rows.map((w) => [w.id, w.title]));
};

/** 对话里的一张卡写成哪几行：种类 + 卡面上那几行预览（和确认卡上看到的一样） @copy */
function describeCard(m: NavigatorMessageRow): string[] {
  if (!m.draftJson) return ['卡片'];
  try {
    const draft = JSON.parse(m.draftJson) as NavigatorDraft;
    const label = ACTION_META[draft.kind]?.label;
    if (!label) return ['卡片'];
    return [label, ...buildPreviewLines(draft)];
  } catch {
    return ['卡片'];
  }
}

/** 生成一份（不落文件）：界面和测试都从这里拿 */
export async function buildReadable(kind: ReadableKind, range: ExportRange): Promise<ExportFile> {
  const s = useAppStore.getState();
  const today = toLocalDateKey();
  const names = attrNames();
  switch (kind) {
    case 'journal': {
      const attrs = EXPORT_ATTRS.map((id) => {
        const row = s.attributes.find((a) => a.id === id);
        const level = row?.level ?? 1;
        return { id, name: names[id], level, points: row?.points ?? 0, title: getAttributeLevelTitle(s.settings.attributeLevelTitles, id, level) };
      });
      return buildJournalMd({ activities: await db.activities.toArray(), names, range, today, userName: s.user?.name, attrs });
    }
    case 'records':
      return buildRecordsCsv({ activities: await db.activities.toArray(), names, range, today, wishTitles: await wishTitleMap() });
    case 'todos':
      return buildTodosCsv({ todos: await db.todos.toArray(), completions: await db.todoCompletions.toArray(), names, today, wishTitles: await wishTitleMap() });
    case 'ledger':
      return buildLedgerCsv({ entries: await db.ledgerEntries.toArray(), range, today });
    case 'summaries':
      return buildSummariesMd({ summaries: await db.summaries.toArray(), range, today, writerOf: (x) => voiceNameOf({ id: x.promptPresetId, name: x.promptPresetName }) });
    case 'chat': {
      const [lo, hi] = msBounds(range);
      const messages: NavigatorMessageRow[] = [];
      // 逐行过：图片的 data URL 很大，这里只要知道「有没有」，不把它们全攥在内存里
      await db.navigatorMessages.where('createdAt').between(lo, hi, true, true).each((r) => {
        messages.push(r.imageDataUrl ? { ...r, imageDataUrl: '1' } : r);
      });
      const sessions = await db.navigatorSessions.toArray().catch(() => []);
      const presets = mergedNavigatorPresets(await db.navigatorPresets.toArray().catch(() => []));
      return buildChatMd({
        messages, range, today, userName: s.user?.name, describeCard,
        sessionPreset: Object.fromEntries(sessions.map((x) => [x.id, x.presetId])),
        presetNames: Object.fromEntries(presets.map((p) => [p.id, p.name])),
      });
    }
  }
}

export interface ReadableSaved {
  file: ExportFile;
  /** 网页端：留给界面的「另存为」链接；原生端走分享面板，是 null */
  link: { url: string; filename: string; size: string } | null;
}

/** 生成并交出去。范围里什么都没有就不落文件（file.count === 0，界面提示一句） @copy */
export async function saveReadable(kind: ReadableKind, range: ExportRange): Promise<ReadableSaved> {
  const file = await buildReadable(kind, range);
  if (!file.count) return { file, link: null };
  const title = READABLE_ITEMS.find((x) => x.kind === kind)?.title ?? '导出';
  const link = await exportTextFile(file.filename, file.text, { mime: file.mime, title: `靛蓝色房间 · ${title}` });
  return { file, link };
}
