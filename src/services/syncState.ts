/**
 * 同步的「账本」与判定（第 38 批 i）——不碰网络、数据库和 store：几个纯函数 + 一小块 localStorage。
 *
 * 以前判断「云端在别处改过」看的是记录的 updated 版本号，判断「推上去会不会丢东西」看的是条数。两样都会误报：
 *   · 推到一半被杀 / 回执丢了：云端已经是本机写的那份，版本号却没记下来 → 下次被当成「别处改过」；
 *   · 每次推送都把所有表重写一遍：另一台设备哪怕什么都没动，所有表的版本号也全变了；
 *   · 本机删了一条（过期的本周目标自动清掉、撤销一次打卡……）：云端条数比本机多 → 被当成「推上去会丢」。
 * 现在改成看**内容**：每张表按行算指纹（与行的顺序无关），记下「上次同步完两边一致时」的那份（基线），
 * 于是每张表都能分清是 本机变了 / 云端变了 / 两边都变了 / 其实一样：
 *   same → 不动；push → 只推这一张；pull → 只拉这一张；both → 逐条合起来（第 38 批 gg，见 syncPlan）。
 * 写云端之前先登记「正要写的是哪一份」（pending），写完一张记一张——中途断了，下次也认得出云端那份是自己写的。
 */
import { comparableRow, stableStringify } from './syncMerge';

type Row = Record<string, unknown>;

/**
 * 字符串哈希：两路 32 位、Math.imul 混合（cyrb53 的做法，输出 64 位）。
 * 落单的代理项（被截断的半个 emoji）按 U+FFFD 算：服务器存 JSON 时会把它换成 U+FFFD，
 * 不这样算的话本机和云端的同一行会得到两个指纹。
 */
export function hashString(s: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  const n = s.length;
  for (let i = 0; i < n; i++) {
    let ch = s.charCodeAt(i);
    if (ch >= 0xd800 && ch <= 0xdfff) {
      const next = i + 1 < n ? s.charCodeAt(i + 1) : 0;
      if (ch <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        // 成对的代理项：两个都照原样进
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
        ch = next;
        i++;
      } else {
        ch = 0xfffd;
      }
    }
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + '.' + (h1 >>> 0).toString(36);
}

/**
 * 一张表的内容指纹：每行（比较口径，见 comparableRow）稳定序列化后各算一个哈希，排序再合起来算一次。
 * 与行的顺序无关；Date 和它的 ISO 字符串算同一个值——本机的行（Dexie 读出来带 Date）和云端的行（JSON）内容一样就得到同一串。
 * 调用方负责先把两边都过一遍「上云口径」（stripForCloud）。
 */
export function fingerprintRows(table: string, rows: readonly Row[]): string {
  const hs = new Array<string>(rows.length);
  for (let i = 0; i < rows.length; i++) hs[i] = hashString(stableStringify(comparableRow(table, rows[i])));
  hs.sort();
  return `${rows.length}:${hashString(hs.join('|'), rows.length)}`;
}

/** same = 两边一样；push = 只有本机变了；pull = 只有云端变了；both = 两边都变了（或分不清） */
export type Verdict = 'same' | 'push' | 'pull' | 'both';

export interface JudgeInput {
  /** 本机这张表（上云口径）的指纹 */
  local: string;
  /** 云端内容的指纹。null = 云端没有这张表；undefined = 没下载（只在「版本没变且有基线」时才允许不下载） */
  cloud: string | null | undefined;
  /** 基线：上次同步完、两边一致时的指纹 */
  base: string | undefined;
  /** 写前登记的那一份：上次正要写上去的内容 */
  pending: string | undefined;
  /** 云端这张表的版本号和上次推 / 拉时记下的一样（= 那之后没人写过它） */
  versionUnchanged: boolean;
  /**
   * 没有基线时敢不敢自动选边：这台设备已经和云端对过账（别的表有基线），但从没同步过**这张**表
   * （新版本加的表、别的设备先用起来的表）。整本账都没有的时候不敢——刚登录 / 刚清空重来，两边可能是两份不相干的数据。
   */
  canAutoSide: boolean;
  localEmpty: boolean;
  cloudEmpty: boolean;
  /** 两边各加各的表（syncRows 的 ADDS） */
  adds?: boolean;
}

/**
 * 两边都和基线不一样、又变成了一模一样的：各自动过，只是碰巧动得一样（两台各删了同一条、各加了同样多的点）。
 * 正是本机上次写上去的那份（回执丢了）不算——那才是真的「一样」。
 */
export const movedAlike = (i: Pick<JudgeInput, 'local' | 'cloud' | 'base' | 'pending' | 'versionUnchanged'>): boolean =>
  i.local === i.cloud && !i.versionUnchanged && i.base !== undefined && i.local !== i.base && i.cloud !== i.pending;

/** 一张表该怎么办 */
export function judge(i: JudgeInput): Verdict {
  // 云端没有这张表：从没推过 / 老版本没有它 / 别的设备按隐私开关删了——只会往上推，绝不拿「没有」来盖本机
  if (i.cloud === null) return i.localEmpty ? 'same' : 'push';
  // 没下载：云端还是基线那份，只看本机变没变
  if (i.cloud === undefined) return i.local === i.base ? 'same' : 'push';
  // 各加各的表（SP、打卡次数）：两台各加了同样多，结果碰巧一模一样——那是两份增量，不是「没差别」
  if (i.local === i.cloud) return i.adds && movedAlike(i) ? 'both' : 'same';
  // 版本号没变 = 云端是本机上次推 / 拉时的那份，没人动过：差出来的只能是本机后来的改动
  if (i.versionUnchanged) return i.base !== undefined && i.local === i.base ? 'same' : 'push';
  // 版本号变了，但内容正是本机上次写上去的那份：回执丢了 / 写到一半被杀，不是别处改的
  if (i.pending !== undefined && i.cloud === i.pending) return 'push';
  if (i.base === undefined) {
    // 没有基线可以参照：只在 canAutoSide 时自动选边，而且只选不会盖掉东西的那一边——
    // 云端是空表就推，本机是空表就拉；否则分不清谁新，交给用户
    if (i.canAutoSide && i.cloudEmpty) return 'push';
    if (i.canAutoSide && i.localEmpty) return 'pull';
    return 'both';
  }
  if (i.cloud === i.base) return 'push';   // 版本号变了、内容还是基线：别处原样重写过一遍
  if (i.local === i.base) return 'pull';   // 本机没动过，云端变了：别的设备的新内容
  return 'both';
}

/**
 * 缩水保护：一次自动的推 / 拉会让某张表少掉一大截（≥ 10 行且 ≥ 两成），或者把核心表变成空的——不自动做，交给用户确认。
 * 删一两条（撤销打卡、清掉过期目标、打完的心魔）不在此列；整张表没了、本机数据被清过这类才拦。
 * before = 会被覆盖的那一边现在有几行，after = 覆盖之后有几行。
 */
export const SHRINK_MIN_ROWS = 10;
export const SHRINK_MIN_RATIO = 0.2;
export function shrinksTooMuch(before: number, after: number, protectedTable: boolean): boolean {
  if (before <= 0) return false;
  if (protectedTable && after === 0) return true;
  const lost = before - after;
  return lost >= SHRINK_MIN_ROWS && lost >= before * SHRINK_MIN_RATIO;
}

// ── 账本（localStorage） ─────────────────────────────────────────────────────

export interface SyncBook {
  v: 1;
  /** 这本账是和哪个账号记的：换了账号整本作废 */
  owner: string;
  /** 各表上次推 / 拉时云端的版本号 */
  seen: Record<string, string>;
  /** 各表的基线指纹：上次同步完、两边一致时的内容 */
  base: Record<string, string>;
  /** 基线那一刻的行数（没下载云端内容时，云端有几行就看它） */
  rows: Record<string, number>;
  /** 写前登记：正要写上去的那一份的指纹（写成并收到回执后清掉） */
  pending: Record<string, string>;
  /** 最近一次发现「云端有不是本机写的改动」的时刻（ms）：有别的设备在用，自动同步就勤一点 */
  peerAt?: number;
}

const BOOK_KEY = 'velvet:syncBook';
/** 旧版只记了云端版本号（没有基线）：第一次用新账本时接过来，之后同步写回去（装回旧版也不至于盲推） */
const LEGACY_SEEN_KEY = 'velvet:cloudSeen';

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strMap = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (isRecord(v)) for (const k of Object.keys(v)) if (typeof v[k] === 'string') out[k] = v[k] as string;
  return out;
};
const numMap = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (isRecord(v)) for (const k of Object.keys(v)) if (typeof v[k] === 'number' && isFinite(v[k] as number)) out[k] = v[k] as number;
  return out;
};
const readJson = (key: string): unknown => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

/**
 * 读账本。账本是按账号记的：存着的那本不是 owner 的，就当没有（换号登录后不能拿上一个人的基线来判）。
 * legacyOwner = 旧版记的「本机这份数据上次是和谁同步的」：还没有新账本、且就是这个账号时，把旧版的版本号接过来。
 */
export function loadBook(owner: string, legacyOwner: string | null): SyncBook {
  const raw = readJson(BOOK_KEY);
  if (isRecord(raw)) {
    if (raw.v === 1 && raw.owner === owner) {
      return {
        v: 1, owner, seen: strMap(raw.seen), base: strMap(raw.base), rows: numMap(raw.rows), pending: strMap(raw.pending),
        ...(typeof raw.peerAt === 'number' ? { peerAt: raw.peerAt } : {}),
      };
    }
    return { v: 1, owner, seen: {}, base: {}, rows: {}, pending: {} };
  }
  return { v: 1, owner, seen: legacyOwner === owner ? strMap(readJson(LEGACY_SEEN_KEY)) : {}, base: {}, rows: {}, pending: {} };
}

export function saveBook(book: SyncBook): void {
  try {
    localStorage.setItem(BOOK_KEY, JSON.stringify(book));
    localStorage.setItem(LEGACY_SEEN_KEY, JSON.stringify(book.seen));
  } catch { /* localStorage 不可用：这一轮的账记不下来，下次按内容重新判（多下载一次，不会判错方向） */ }
}

/** 一张表同步完了（两边一致）：记基线、行数、云端版本，清掉写前登记 */
export function settleTable(book: SyncBook, key: string, fp: string, rows: number, version: string | undefined): void {
  book.base[key] = fp;
  book.rows[key] = rows;
  if (version) book.seen[key] = version; else delete book.seen[key];
  delete book.pending[key];
}

/** 把一张表从账本里抹掉（云端那份没了 / 这台设备不再同步它） */
export function dropTable(book: SyncBook, key: string): void {
  delete book.base[key];
  delete book.rows[key];
  delete book.seen[key];
  delete book.pending[key];
}

/**
 * 忘掉整本账：本机数据被整体换掉（清空数据 / 导入备份）或云端被删空之后调用。
 * 基线说的是「本机这份数据上次和云端一致时的样子」，数据换了一份它就不作数了——
 * 留着的话，清空后的空表会被判成「本机删光了」而去覆盖云端。忘掉之后回到「没对过账」：内容不一样就问用户。
 */
export function forgetSyncBook(): void {
  try {
    localStorage.removeItem(BOOK_KEY);
    localStorage.removeItem(LEGACY_SEEN_KEY);
    localStorage.removeItem(REVIEW_KEY);
  } catch { /* ignore */ }
}

// ── 等用户定的事 ─────────────────────────────────────────────────────────────

/** 一同步就会让某一边少掉一大截、先没动的一张表 */
export interface GuardedTable {
  key: string;
  /** push = 这台少了，推上去云端也会跟着少；pull = 云端少了，拉下来这台也会跟着少 */
  dir: 'push' | 'pull';
  local: number;
  cloud: number;
  /** 会少掉几条 */
  lost: number;
}

/**
 * 自动同步没敢替用户定的（第 38 批 gg 起只剩两种）：guarded = 一下少了很多；archives = 这台设备和这个账号没对过账、两边各有一份档案。
 * 弹窗 24 小时只提一次，这份名单常驻在账号页——不然状态写着「已同步」，其实还悬着。
 */
export interface PendingReview { archives: boolean; guarded: GuardedTable[] }
export const NO_REVIEW: PendingReview = { archives: false, guarded: [] };
export const hasReview = (r: PendingReview): boolean => r.archives || r.guarded.length > 0;
const REVIEW_KEY = 'velvet:syncReview';

/** 读名单（按账号记：不是 owner 的那份当没有；上一版的格式也当没有——那几张表下次同步就自己合了） */
export function readPendingReview(owner: string | null | undefined): PendingReview {
  const raw = readJson(REVIEW_KEY);
  if (!owner || !isRecord(raw) || raw.owner !== owner) return NO_REVIEW;
  const guarded = (Array.isArray(raw.guarded) ? raw.guarded : []).filter((g): g is GuardedTable =>
    isRecord(g) && typeof g.key === 'string' && (g.dir === 'push' || g.dir === 'pull') && typeof g.lost === 'number');
  return raw.archives === true || guarded.length ? { archives: raw.archives === true, guarded } : NO_REVIEW;
}

export function savePendingReview(owner: string, review: PendingReview): void {
  try {
    if (hasReview(review)) localStorage.setItem(REVIEW_KEY, JSON.stringify({ owner, ...review }));
    else localStorage.removeItem(REVIEW_KEY);
  } catch { /* ignore */ }
}

/** 这个账号最近有没有别的设备在写（14 天内见过不是本机写的改动） */
export const PEER_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
export function hasRecentPeer(book: Pick<SyncBook, 'peerAt'>, now = Date.now()): boolean {
  return typeof book.peerAt === 'number' && now - book.peerAt < PEER_WINDOW_MS;
}

/** 只读一下「有没有别的设备在用」（节流判断用，不需要整本账） */
export function readPeerAt(owner: string): number | undefined {
  const raw = readJson(BOOK_KEY);
  return isRecord(raw) && raw.v === 1 && raw.owner === owner && typeof raw.peerAt === 'number' ? raw.peerAt : undefined;
}
