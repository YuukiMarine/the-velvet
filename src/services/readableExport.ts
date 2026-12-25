/**
 * services/readableExport.ts — 「给人看的」导出：读库 + 落文件（第 38 批 o；ff 起能挑几样打成一个压缩包）。
 *
 * 文本怎么生成在 utils/readableExport、utils/readableExportPlay（纯函数）；这里把库里的表读出来、接上属性名 / 人格名 / 卡片注册表，
 * 再交给 utils/native（原生：分享面板；网页：下载）。只挑一样 = 直接给那个文件；两样以上 = utils/zip 装成一包。
 *
 * 和备份不是一回事：这些文件只出不进。记账流水、聊天原文平时只存在本机——这里是用户自己点的导出，
 * 文件落在用户自己选的地方，不经过任何服务器。
 */
import { db } from '@/db';
import { toLocalDateKey, useAppStore } from '@/store';
import { mergedNavigatorPresets } from '@/constants/navigatorPresets';
import { getAttributeLevelTitle } from '@/utils/attributeLevelTitles';
import { exportBinaryFile, exportTextFile } from '@/utils/native';
import { voiceNameOf } from '@/utils/summaryAI';
import { ACTION_META, buildPreviewLines, navAttrName, type NavigatorDraft } from '@/utils/navigatorRegistry';
import {
  EXPORT_ATTRS, buildChatMd, buildJournalMd, buildLedgerCsv, buildRecordsCsv, buildSummariesMd, buildTodosCsv, dayKey, exportFilename, inRange,
  type AttrNames, type ExportFile, type ExportRange,
} from '@/utils/readableExport';
import { buildTarotCsv, buildTrialsCsv, buildWishesCsv, cardsInRange, trialsInRange, wishesInRange } from '@/utils/readableExportPlay';
import { zipEntry, zipFiles, zipSize, type ZipEntry } from '@/utils/zip';
import type { Activity, NavigatorMessageRow } from '@/types';

export type ReadableKind = 'journal' | 'records' | 'todos' | 'ledger' | 'summaries' | 'chat' | 'trials' | 'tarot' | 'wishes';

export interface ReadableItem {
  kind: ReadableKind;
  title: string;
  /** 打开以后是什么：文档（Markdown，按天排好能从头读）/ 表格（CSV，一行一条） */
  format: '文档' | '表格';
  desc: string;
  /** 数量后面跟的量词 */
  unit: string;
}

// @copy
export const READABLE_ITEMS: ReadableItem[] = [
  { kind: 'journal', title: '成长档案', format: '文档', desc: '记录按月、按天排好，开头带属性面板，能从头读下去', unit: '条' },
  { kind: 'records', title: '成长记录', format: '表格', desc: '一条记录一行，五项加点各占一列', unit: '条' },
  { kind: 'todos', title: '任务清单', format: '表格', desc: '一条任务一行，带状态和累计完成次数；是现在的样子，不分时间', unit: '条' },
  { kind: 'ledger', title: '记账流水', format: '表格', desc: '一笔一行，「收支」那一列直接求和就是结余', unit: '笔' },
  { kind: 'summaries', title: '成长总结', format: '文档', desc: '周、月、年总结的全文，连同追问', unit: '篇' },
  { kind: 'chat', title: '助手的对话', format: '文档', desc: '聊天原文，按天排好，图片只留一个记号', unit: '条' },
  { kind: 'trials', title: '试炼记录', format: '表格', desc: '一场一行：几点开始、约了多久、走了多久、有没有通过', unit: '场' },
  { kind: 'tarot', title: '塔罗', format: '表格', desc: '一张牌一行：每日抽的、占卜的、追问的，连同解读', unit: '张' },
  { kind: 'wishes', title: '愿望与倒计时', format: '表格', desc: '一个一行：走到哪儿了、哪天到、拆成了哪几步', unit: '个' },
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
  const none = () => 0;
  const [ledger, summaries, chat, tarot, wishes] = await Promise.all([
    db.ledgerEntries.toArray().then((rows) => rows.filter((e) => typeof e.date === 'string' && inRange(e.date, range)).length).catch(none),
    db.summaries.toArray().then((rows) => rows.filter((x) => summaryInRange(x, range)).length).catch(none),
    db.navigatorMessages.where('createdAt').between(lo, hi, true, true).count().catch(none),
    // 张数的口径（占卜几张、追问算不算）只在 buildTarotCsv 里写一份
    buildReadable('tarot', range).then((f) => f.count).catch(none),
    Promise.all([db.wishes.toArray(), db.callingCards.toArray()]).then(([w, c]) => wishesInRange(w, range).length + cardsInRange(c, range).length).catch(none),
  ]);
  return { journal: acts, records: acts, todos: s.todos.length, ledger, summaries, chat, trials: trialsInRange(s.activities, range).length, tarot, wishes };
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
    case 'trials':
      return buildTrialsCsv({ activities: await db.activities.toArray(), names, range, today });
    case 'tarot': {
      const [daily, readings, glimpses] = await Promise.all([db.dailyDivinations.toArray(), db.longReadings.toArray(), db.fateGlimpses.toArray().catch(() => [])]);
      return buildTarotCsv({ daily, readings, glimpses, names, range, today });
    }
    case 'wishes': {
      const [wishes, cards, todos] = await Promise.all([db.wishes.toArray(), db.callingCards.toArray(), db.todos.toArray()]);
      return buildWishesCsv({ wishes, cards, todos, range, today });
    }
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

/** 备好的一样：文件本身 + 压好准备装包的那一份 */
export interface ReadablePrepared { kind: ReadableKind; file: ExportFile; entry: ZipEntry }

export async function prepareReadable(kind: ReadableKind, range: ExportRange): Promise<ReadablePrepared> {
  const file = await buildReadable(kind, range), title = READABLE_ITEMS.find((x) => x.kind === kind)!.title;
  // 包里的文件名用中文（解开就认得是什么）；包本身和单个文件走 ASCII，见 exportFilename
  return { kind, file, entry: await zipEntry(`${title}${file.filename.slice(file.filename.lastIndexOf('.'))}`, file.text, new Date()) };
}

/** 交出去的东西多大：一样 = 那个文件，几样 = 压缩包 */
export const readableSize = (list: ReadablePrepared[]): number => (list.length === 1 ? list[0].entry.rawSize : zipSize(list.map((x) => x.entry)));

/** 网页端留给界面的「另存为」链接；原生端走分享面板，是 null */
export type ReadableLink = { url: string; filename: string; size: string } | null;

// @copy
export async function shareReadable(list: ReadablePrepared[], range: ExportRange): Promise<ReadableLink> {
  if (list.length === 1) {
    const { kind, file } = list[0];
    return exportTextFile(file.filename, file.text, { mime: file.mime, title: `靛蓝色房间 · ${READABLE_ITEMS.find((x) => x.kind === kind)!.title}` });
  }
  return exportBinaryFile(exportFilename('export', range, toLocalDateKey(), 'zip'), zipFiles(list.map((x) => x.entry)), { mime: 'application/zip', title: '靛蓝色房间 · 导出' });
}
