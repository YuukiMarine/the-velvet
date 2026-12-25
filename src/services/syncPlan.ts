/**
 * 一轮同步里「两边都动过」的表怎么合（第 38 批 gg）——纯函数。每张表自己的规矩在 syncRows，这里管先后和牵连。
 *
 * 一件事常常落在好几张表上：记一笔会动记录、点数、成就、打卡；爬塔更是四张表说同一件事。一张一张各合各的会对不上：
 *   · 设置先合（升级门槛在里面）→ 任务 → 打卡（一天最多几次看任务）→ 本周目标 / 委托（两台各领了一遍的要退）→ 记录 → 点数（按留下的记录算）；
 *   · 爬塔的几张（区层 / 心魔 / 战场）只要两边都爬过，就先定整套听哪边的，再一起合——哪怕其中某一张只有一边变了。
 */
import { mergeOwn, mergeRows, ownPoints, pointsIn, snapWorld, worldWinner, type RowsCtx, type RowsResult, type Side, type WorldSide } from './syncRows';
import { countsAsOne, worthKeeping } from './syncWords';
import type { Verdict } from './syncState';
import { isDate, toTime } from './syncMerge';

type Row = Record<string, unknown>;

export interface PlanTable {
  key: string;
  verdict: Verdict;
  /** 本机的行（上云口径） */
  local: Row[];
  /** 云端的行（日期已经还原）；null = 这一轮没下载，云端还是底那份 */
  cloud: Row[] | null;
  /** 底；null = 没留 */
  base: Row[] | null;
  /** 云端这张表最后一次被写的时刻（毫秒） */
  cloudAt: number;
  /** 云端压根没有这张表（没传过 / 老版本不传它） */
  absent?: boolean;
  /** 判定是「一样」，其实两边各自动过、碰巧动得一样（见 syncState.movedAlike） */
  alike?: boolean;
}
export interface PlanOpts {
  /** 比较前先过一遍上云口径 */
  strip: (table: string, row: Row) => Row;
  /** 用户选了「都留着」的表：没动过、又被另一边删掉的也留 */
  keepAll?: ReadonlySet<string>;
  /** 两份不相干的档案合成一份：主的是哪边 */
  main?: Side;
}

const moved = (x: PlanTable | undefined, s: Side): boolean => !!x && (x.verdict === 'both' || x.verdict === (s === 'local' ? 'push' : 'pull'));
/** 两边都爬过塔（区层 / 心魔两边都变了，不一定是同一张） */
const bothClimbed = (t: ReadonlyMap<string, PlanTable>): boolean =>
  (['local', 'cloud'] as const).every(s => moved(t.get('strata'), s) || moved(t.get('shadows'), s));
const TOWER = ['strata', 'shadows', 'battleStates'];
/** 一边动了设置（可能改了升级门槛），另一边动了点数：等级得对着算一遍 */
const crossed = (t: ReadonlyMap<string, PlanTable>): boolean =>
  (['local', 'cloud'] as const).some(s => moved(t.get('settings'), s) && moved(t.get('attributes'), s === 'local' ? 'cloud' : 'local'));
/** 云端动过 */
const stirred = (x: PlanTable | undefined): boolean => moved(x, 'cloud') || x?.alike === true;

/** 这一轮要合哪些表（含被牵连的）。调用方拿它补齐内容：牵连进来的表可能还没下载云端那份 */
export function tablesToMerge(t: ReadonlyMap<string, PlanTable>, o: Pick<PlanOpts, 'keepAll' | 'main'>): Set<string> {
  const out = new Set<string>();
  for (const [k, x] of t) if (o.main ? x.verdict !== 'same' : x.verdict === 'both' || o.keepAll?.has(k)) out.add(k);
  if (!o.main && bothClimbed(t)) for (const k of TOWER) if (t.has(k)) out.add(k);
  // 点数是跟着记录算的：云端那边这两张随便哪张动过，两张就一起对一遍——别的设备可能只传到一半
  const pair = ['activities', 'attributes'];
  if (pair.some(k => out.has(k) || (!o.main && stirred(t.get(k)))) || (!o.main && crossed(t))) for (const k of pair) if (t.has(k)) out.add(k);
  return out;
}

export function planMerges(t: ReadonlyMap<string, PlanTable>, o: PlanOpts): Map<string, RowsResult> {
  const todo = tablesToMerge(t, o);
  const out = new Map<string, RowsResult>();
  const cloudOf = (k: string): Row[] => { const x = t.get(k); return x ? x.cloud ?? x.base ?? x.local : []; };
  const sideOf = (k: string, s: Side): Row[] => (s === 'local' ? t.get(k)?.local ?? [] : cloudOf(k));
  /** 这一轮做完之后，这张表是什么样 */
  const after = (k: string): Row[] => out.get(k)?.rows ?? (t.get(k)?.verdict === 'pull' ? cloudOf(k) : t.get(k)?.local ?? []);
  const run = (k: string, ctx?: RowsCtx): void => {
    const x = t.get(k);
    if (!x || !todo.has(k)) return;
    out.set(k, mergeRows({
      table: k, base: o.main ? null : x.base, local: x.local, cloud: cloudOf(k), cloudAt: x.cloudAt,
      strip: r => o.strip(k, r), ctx, keepAll: o.keepAll?.has(k), main: o.main,
    }));
  };

  run('settings');
  run('todos');
  run('todoCompletions', { todos: after('todos') });
  run('weeklyGoals');
  run('quests');
  run('activities', { twice: out.get('weeklyGoals')?.twice });

  const [conf] = after('settings');
  run('attributes', { thresholds: Array.isArray(conf?.levelThresholds) ? (conf.levelThresholds as number[]) : undefined, ...pointsAfter() });

  // 爬塔那一套
  const world = (s: Side): WorldSide => ({ strata: sideOf('strata', s), shadows: sideOf('shadows', s), personas: sideOf('personas', s), battle: sideOf('battleStates', s)[0] });
  if ([...TOWER, 'personas'].some(k => todo.has(k))) {
    const [l, c] = [world('local'), world('cloud')];
    const climbed = { local: moved(t.get('strata'), 'local') || moved(t.get('shadows'), 'local'), cloud: moved(t.get('strata'), 'cloud') || moved(t.get('shadows'), 'cloud') };
    // 云端没有塔（没传过 / 老版本不传区层）：不拿空的换掉本机的
    const w = TOWER.some(k => t.get(k)?.absent) && l.battle ? 'local' : o.main ?? worldWinner(climbed, l, c);
    const follow = !o.main && climbed.local && climbed.cloud;
    run('strata', { world: w });
    run('shadows', { world: w });
    run('personas', { world: w });
    run('battleStates', { world: w, follow, sp: out.get('quests')?.sp });
    if (follow) {
      const [now, was] = [snapWorld(w === 'local' ? l : c), snapWorld(w === 'local' ? c : l)];
      const at = out.get('strata') ?? out.get('battleStates');
      if (at && worthKeeping('battle', 'world', { where: now.where }, { where: was.where })) {
        // @copy
        at.kept.push({ id: `battle:${Date.now().toString(36)}`, table: 'battle', key: '__single__', title: '高塔', world: { now, was } });
      }
    }
  }

  for (const k of todo) if (!out.has(k)) run(k);
  return out;

  /** 合完之后每一项多少点：记录之外的底数（两边的变动都算）+ 留下来的记录加的 */
  function pointsAfter(): Pick<RowsCtx, 'points' | 'records'> {
    const x = t.get('attributes'), acts = t.get('activities');
    const records = pointsIn(after('activities'));
    const own = (rows: readonly Row[]): Map<string, number | undefined> => new Map(rows.map(r => [String(r.id), ownPoints(r)]));
    const [l, c, b] = [own(x?.local ?? []), own(cloudOf('attributes')), own((!o.main && x?.base) || [])];
    // 上次还在、后来有一边删掉了的那些：两边都删了的，和删了又留下来的
    const [inL, inC, left] = [acts?.local ?? [], cloudOf('activities'), after('activities')].map(rows => new Set(rows.map(r => r.id)));
    const was = acts?.base ?? [];
    const gone = {
      both: pointsIn(was.filter(r => !inL.has(r.id) && !inC.has(r.id))),
      local: pointsIn(was.filter(r => !inL.has(r.id) && left.has(r.id))),
      cloud: pointsIn(was.filter(r => !inC.has(r.id) && left.has(r.id))),
    };
    const points: Record<string, number> = {};
    for (const id of new Set([...l.keys(), ...c.keys()])) {
      const n = mergeOwn(l.get(id), c.get(id), b.get(id), { both: gone.both[id] ?? 0, local: gone.local[id] ?? 0, cloud: gone.cloud[id] ?? 0 }, o.main ?? 'local');
      if (n !== undefined) points[id] = n + (records[id] ?? 0);
    }
    return { points, records };
  }
}

// ── 两份档案各是什么样 ───────────────────────────────────────────────────────

export interface ArchiveInfo {
  name: string;
  /** 记录有几条（升级那种系统记的不算） */
  records: number;
  /** 用户认得出的东西一共几条（谁是「主的那份」看它） */
  total: number;
  /** 最近一次动静（毫秒；没有 = 0） */
  latest: number;
}
/** 「最近」看哪几张表的哪个时间 */
const LATEST: Record<string, string> = { activities: 'date', todoCompletions: 'date', dailyDivinations: 'createdAt', confidantEvents: 'createdAt' };
export function archiveInfo(rowsOf: (table: string) => readonly Row[], tables: readonly string[], now = Date.now()): ArchiveInfo {
  const info: ArchiveInfo = { name: '', records: 0, total: 0, latest: 0 };
  for (const k of tables) {
    const rows = rowsOf(k);
    if (k === 'users') { const n = rows[0]?.name; if (typeof n === 'string') info.name = n.trim(); continue; }
    for (const r of rows) {
      if (countsAsOne(k, r)) { info.total++; if (k === 'activities') info.records++; }
      const f = LATEST[k];
      if (!f) continue;
      const v = r[f];
      // 只有日期的（打卡）按那天的开头算；记到以后去的（改过时间）不算「最近」
      const at = isDate(v) ? v.getTime() : typeof v === 'string' && v.length === 10 ? new Date(`${v}T00:00:00`).getTime() : toTime(v);
      if (at <= now && at > info.latest) info.latest = at;
    }
  }
  return info;
}
