/**
 * 同步测试用的「小世界」：一台假的 PocketBase 服务器 + 若干台设备（各有各的本机库 / localStorage / 界面状态）。
 * services/sync.ts 是真的，它依赖的 db / pocketbase / store 换成这里的假货（见 syncReconcile.test.ts 顶上的 vi.mock）。
 *
 * 世界挂在 globalThis 上：测试里用 vi.resetModules() 模拟「App 重启」时，这个文件也会被重新求值，状态不能跟着丢。
 * 假服务器的行为按 PocketBase 的口径：每次 create / update 都刷新 updated；JSON 字段原样存（走一遍 JSON 往返）。
 */

export type Row = Record<string, any>;

export interface UiState {
  syncStatus: string;
  lastError: string | null;
  /** 正在问用户的那件事（一下少了很多 / 两份档案 / 这台是空的） */
  ask: any;
  /** 刚合好的一轮（底下那条小提示） */
  news: any;
  /** 账号页常驻的「还有事等你定」 */
  pendingReview: { archives: boolean; guarded: any[] };
}

export interface Device {
  name: string;
  /** 登录的账号 */
  userId: string;
  loggedIn: boolean;
  ls: Map<string, string>;
  tables: Map<string, Row[]>;
  ui: UiState;
  /** initializeApp 被叫了几次（= 拉取之后重载了几次内存态） */
  reloads: number;
  /** 本地通知 / 桌面小组件被要求重排了几次 */
  notifResyncs: number;
  /** 重载内存态时卡住不回（= 落库之后、重载途中 App 被系统挂起 / 杀掉） */
  hangReload: boolean;
  /** 同步要往本机库里写之前跑一次（= 判定之后、落库之前用户正好又动了数据） */
  beforeLocalWrite: (() => void) | null;
  /** 内存里的设置读进来没有：false = 冷启动、开机还没读本机数据（store 里是默认值） */
  storeLoaded: boolean;
  /** 往本机库里写的那个事务要这么久才提交（表很大 / 机器很慢；走假定时器） */
  slowWriteMs: number;
  /** 主键已经有了还 bulkAdd：真库会让整个事务回滚，这里也报错 */
  strictAdd: boolean;
}

export interface Server {
  recs: Map<string, Row>;
  seq: number;
  clock: number;
  /** 请求流水：list:ids / list:full / get:<key> / write:<key> / delete:<key> / users.update */
  log: string[];
  faults: {
    /** 写到了服务器、回执没回来（弱网 / 切后台被挂起） */
    applyThenDrop: Set<string>;
    /** 写到了服务器之后永远不返回（= 进程在这儿被冻结 / 杀掉） */
    hangAt: string | null;
    /** 写之前就失败（500），服务器上没有变化 */
    failKeys: Set<string>;
    /** 每写一次跑一下（= 另一台设备赶在这个当口也写了） */
    onWrite: ((key: string) => void) | null;
    /** 每列一次版本号跑一下 */
    onList: (() => void) | null;
    /** 所有请求都失败（断网） */
    offline: boolean;
    /** 整份下载（带内容的列表）失败；只看版本号的小请求照常 */
    failFull: boolean;
    /** 每个请求都要等这么久才有结果（网慢；走假定时器） */
    delayMs: number;
  };
  /** 模拟集合上没建 updated / created 字段的服务器 */
  lacksUpdated: boolean;
}

interface World { server: Server; dev: Device }
const G = globalThis as unknown as { __syncWorld?: World };

export const world = (): World => {
  if (!G.__syncWorld) throw new Error('先 newWorld()');
  return G.__syncWorld;
};
const srv = (): Server => world().server;
const dev = (): Device => world().dev;

const blankUi = (): UiState => ({ syncStatus: 'idle', lastError: null, ask: null, news: null, pendingReview: { archives: false, guarded: [] } });

export function newDevice(name: string, userId = 'u1'): Device {
  return { name, userId, loggedIn: true, ls: new Map(), tables: new Map(), ui: blankUi(), reloads: 0, notifResyncs: 0, hangReload: false, beforeLocalWrite: null, storeLoaded: true, slowWriteMs: 0, strictAdd: true };
}

/** 新世界：一台空服务器。返回服务器；设备用 newDevice + use */
export function newWorld(): Server {
  const server: Server = {
    recs: new Map(), seq: 0, clock: Date.UTC(2026, 11, 1, 0, 0, 0), log: [],
    faults: { applyThenDrop: new Set(), hangAt: null, failKeys: new Set(), onWrite: null, onList: null, offline: false, failFull: false, delayMs: 0 },
    lacksUpdated: false,
  };
  G.__syncWorld = { server, dev: newDevice('none') };
  (globalThis as any).localStorage = {
    getItem: (k: string) => (dev().ls.has(k) ? dev().ls.get(k)! : null),
    setItem: (k: string, v: string) => { dev().ls.set(k, String(v)); },
    removeItem: (k: string) => { dev().ls.delete(k); },
  };
  return server;
}

/** 切到这台设备（之后的同步调用、本机库读写、localStorage 都是它的） */
export const use = (d: Device): Device => { world().dev = d; return d; };

/** 界面上弹过的东西收起来（用户点了「先不同步」/ 关掉了弹层） */
export const dismissUi = (d: Device): void => { d.ui.ask = null; d.ui.news = null; };

// ── 假服务器 ────────────────────────────────────────────────────────────────

const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
class FakeResponseError extends Error {
  status = 0;
  isAbort = false;
  response: Row = {};
}
const fail = (status: number, message: string): FakeResponseError => Object.assign(new FakeResponseError(message), { status });
const stamp = (): string => {
  const s = srv();
  s.clock = Math.max(s.clock + 137, Date.now());             // 服务器的钟和设备的差不多（测试里的时间是假的）
  return new Date(s.clock).toISOString().replace('T', ' ');
};
const present = (r: Row, fields?: string): Row => {
  const out: Row = {};
  const names = fields ? fields.split(',') : Object.keys(r);
  for (const f of names) {
    if (srv().lacksUpdated && (f === 'updated' || f === 'created')) continue;
    if (f in r) out[f] = r[f];
  }
  return json(out);
};
const mine = (): Row[] => [...srv().recs.values()].filter(r => r.user === dev().userId);
/** 每个请求进门先过这里：网慢就等一会儿，断网就失败 */
const guardOnline = async (): Promise<void> => {
  const ms = srv().faults.delayMs;
  if (ms > 0) await new Promise<void>(r => setTimeout(r, ms));
  if (srv().faults.offline) throw fail(0, 'Failed to fetch');
};

const userData = {
  async getFullList(opts: Row = {}) {
    await guardOnline();
    const full = !(opts.fields && !String(opts.fields).includes('value'));
    if (full && srv().faults.failFull) throw fail(0, 'Failed to fetch');
    srv().log.push(full ? 'list:full' : 'list:ids');
    const out = mine().map(r => present(r, opts.fields));
    srv().faults.onList?.();
    return out;
  },
  async getOne(id: string) {
    await guardOnline();
    const r = srv().recs.get(id);
    if (!r || r.user !== dev().userId) throw fail(404, 'not found');
    srv().log.push(`get:${r.key}`);
    return present(r);
  },
  async getList() {
    await guardOnline();
    return { totalItems: mine().length };
  },
  async write(id: string | null, body: Row) {
    await guardOnline();
    const s = srv();
    const existing = id ? s.recs.get(id) : null;
    if (id && !existing) throw fail(404, 'not found');
    const key: string = existing ? existing.key : body.key;
    if (s.faults.failKeys.has(key)) throw fail(500, 'boom');
    let rec: Row;
    if (existing) {
      rec = existing;
      rec.value = json(body.value);
      rec.updated = stamp();
    } else {
      const nid = 'r' + (++s.seq);
      const t = stamp();
      rec = { id: nid, user: body.user, key, value: json(body.value), created: t, updated: t };
      s.recs.set(nid, rec);
    }
    s.log.push(`write:${key}`);
    s.faults.onWrite?.(key);
    if (s.faults.hangAt === key) return new Promise<Row>(() => { /* 永远不回 */ });
    if (s.faults.applyThenDrop.has(key)) throw fail(0, 'Failed to fetch');
    return present(rec);
  },
  update(id: string, body: Row) { return this.write(id, body); },
  create(body: Row) { return this.write(null, body); },
  async delete(id: string) {
    await guardOnline();
    const r = srv().recs.get(id);
    if (r) srv().log.push(`delete:${r.key}`);
    srv().recs.delete(id);
  },
};
const users = {
  async update(id: string) {
    await guardOnline();
    srv().log.push('users.update');
    return { id };
  },
};

export const pocketbaseModule = () => ({
  pb: {
    authStore: {
      get isValid() { return dev().loggedIn; },
      token: 'tok',
      save() { /* no-op */ },
      get record() { return { id: dev().userId }; },
    },
    collection: (name: string) => (name === 'user_data' ? userData : users),
  },
  getUserId: (): string | null => (dev().loggedIn ? dev().userId : null),
  cloudEnabled: true,
  getAuthRecord: () => (dev().loggedIn ? { id: dev().userId } : null),
});

/** 服务器上这个账号的某张表（没有返回 undefined） */
export const cloudTable = (key: string, userId = 'u1'): Row[] | undefined =>
  [...srv().recs.values()].find(r => r.user === userId && r.key === key)?.value;
export const cloudKeys = (userId = 'u1'): string[] => [...srv().recs.values()].filter(r => r.user === userId).map(r => r.key as string).sort();

/** 取走并清空请求流水 */
export const takeLog = (): string[] => {
  const l = srv().log;
  srv().log = [];
  return l;
};
export const writesIn = (log: string[]): string[] => log.filter(l => l.startsWith('write:')).map(l => l.slice(6)).filter(k => k !== '_meta').sort();

// ── 假本机库（Dexie 的那一小部分接口） ─────────────────────────────────────────

const clone = <T,>(v: T): T => structuredClone(v);
function tableOf(name: string) {
  const rows = (): Row[] => {
    const t = dev().tables;
    if (!t.has(name)) t.set(name, []);
    return t.get(name)!;
  };
  const q = (get: () => Row[]) => ({
    toArray: async () => clone(get()),
    reverse: () => q(() => get().slice().reverse()),
    limit: (n: number) => q(() => get().slice(0, n)),
    filter: (f: (r: Row) => boolean) => q(() => get().filter(f)),
    count: async () => get().length,
  });
  const at = (id: unknown): number => rows().findIndex(r => r.id === id);
  const put = (r: Row): void => { const i = at(r.id); if (i < 0) rows().push(clone(r)); else rows()[i] = clone(r); };
  return {
    toArray: async () => clone(rows()),
    count: async () => rows().length,
    clear: async () => { dev().tables.set(name, []); },
    bulkAdd: async (rs: Row[]) => {
      if (dev().strictAdd) {
        const ids = [...rows(), ...rs].map(r => r.id);
        if (new Set(ids).size !== ids.length) throw new Error(`ConstraintError: ${name} 主键重复`);
      }
      rows().push(...clone(rs));
    },
    get: async (id: unknown) => { const r = rows()[at(id)]; return r ? clone(r) : undefined; },
    put: async (r: Row) => { put(r); return r.id; },
    bulkPut: async (rs: Row[]) => { rs.forEach(put); },
    delete: async (id: unknown) => { const i = at(id); if (i >= 0) rows().splice(i, 1); },
    bulkDelete: async (ids: unknown[]) => { dev().tables.set(name, rows().filter(r => !ids.includes(r.id))); },
    toCollection: () => ({ primaryKeys: async () => rows().map(r => r.id) }),
    orderBy: (k: string) => q(() => rows().slice().sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0))),
    where: (k: string) => ({ equals: (v: unknown) => q(() => rows().filter(r => r[k] === v)) }),
  };
}
export const dbModule = () => ({
  db: new Proxy({
    table: (name: string) => tableOf(name),
    transaction: async (mode: string, _tables: unknown, fn: () => Promise<unknown>) => {
      const d = dev();
      if (mode === 'r') return fn();
      const hook = d.beforeLocalWrite;
      d.beforeLocalWrite = null;
      hook?.();
      if (d.slowWriteMs > 0) await new Promise<void>(r => setTimeout(r, d.slowWriteMs));
      // 中途出错整个回滚（真库就是这样）
      const before = new Map([...d.tables].map(([k, v]) => [k, clone(v)]));
      try { return await fn(); } catch (e) { d.tables = before; throw e; }
    },
  } as Row, {
    get(target, prop: string) { return prop in target ? target[prop] : tableOf(prop); },
  }),
});

// ── 假 store ────────────────────────────────────────────────────────────────

export const storeModule = () => ({
  toLocalDateKey: (date: Date = new Date()): string =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
  useAppStore: {
    getState: () => {
      const t = dev().tables;
      // 开机还没读本机数据时，内存里的设置是默认值（同步若按它算口径就错了——见 sync.ts 的 readPolicy）
      const settings: Row = dev().storeLoaded ? ((t.get('settings') ?? [])[0] ?? {}) : {};
      return {
        settings,
        user: (t.get('users') ?? [])[0] ?? null,
        attributes: t.get('attributes') ?? [],
        achievements: t.get('achievements') ?? [],
        skills: t.get('skills') ?? [],
        updateSettings: async (patch: Row) => { Object.assign(settings, patch); },
        initializeApp: async () => {
          const d = dev();
          d.reloads++;
          d.storeLoaded = true;
          if (d.hangReload) await new Promise<void>(() => { /* 卡在这儿 */ });
        },
        runTasksMergeMigration: async () => { /* no-op */ },
        syncNotifications: async () => { dev().notifResyncs++; },
      };
    },
  },
});

export const cloudStoreModule = () => ({
  useCloudStore: {
    getState: () => {
      const ui = dev().ui;
      return {
        ...ui,
        setSyncStatus: (s: string) => { ui.syncStatus = s; },
        setLastError: (e: string | null) => { ui.lastError = e; },
        setLastSyncAt: () => { /* no-op */ },
        setAsk: (a: unknown) => { ui.ask = a; },
        setNews: (n: unknown) => { ui.news = n; },
        setPendingReview: (r: UiState['pendingReview']) => { ui.pendingReview = { archives: r.archives, guarded: [...r.guarded] }; },
      };
    },
  },
});

export const navigatorStoreModule = () => ({
  invalidateNavigatorPresets: () => { /* no-op */ },
  useNavigatorStore: { getState: () => ({ loadPresets: async () => { /* no-op */ } }) },
});

// ── 一份像样的本机数据 ───────────────────────────────────────────────────────

const D = (s: string): Date => new Date(s);
/** 一条新记录（不加点的那种；要加点就自己带 knowledge，并把点数那张表也改了） */
export const newActivity = (id: string, description = '新记录', date = '2026-12-01T03:00:00.000Z', knowledge = 0): Row => ({
  id, userId: 'local-user', date: D(date), description,
  pointsAwarded: { knowledge, guts: 0, dexterity: 0, kindness: 0, charm: 0 }, method: 'local',
});

export function seed(d: Device): Device {
  const T = d.tables;
  T.set('users', [{ id: 'local-user', name: '客人', createdAt: D('2026-01-01T02:00:00.000Z'), theme: 'blue', avatarDataUrl: 'data:image/jpeg;base64,AAAA' }]);
  T.set('attributes', ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'].map((id, i) => ({ id, displayName: id, points: 10 * i, level: i < 4 ? 1 : 2, levelThresholds: [0, 40, 90], unlocked: true })));
  T.set('activities', Array.from({ length: 30 }, (_, i) => ({
    ...newActivity('act' + i, '读书 ' + i, `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T12:00:00.000Z`, 2),
    weather: { icon: '100', temp: 20 },
  })));
  T.set('achievements', Array.from({ length: 12 }, (_, i) => ({
    id: 'ach' + i, title: '成就' + i, description: 'd', icon: '*', unlocked: i < 3,
    unlockedDate: i < 3 ? D('2026-02-01T00:00:00.000Z') : undefined,
    condition: { type: 'total_points', value: 100 * (i + 1), currentProgress: 30 },
  })));
  T.set('skills', Array.from({ length: 6 }, (_, i) => ({ id: 'skill' + i, name: '技能' + i, description: 'd', requiredAttribute: 'knowledge', requiredLevel: i + 1, unlocked: i < 2 })));
  T.set('dailyEvents', []);
  T.set('dailyDivinations', Array.from({ length: 5 }, (_, i) => ({
    id: 'dd' + i, date: `2026-11-2${i}`, drawnFrom: ['a', 'b', 'c'], pickedIndex: 0, cardId: 'a', orientation: 'upright',
    effect: { attribute: 'guts', multiplier: 1.2 }, narration: 'n', advice: 'a', source: 'offline', createdAt: D(`2026-11-2${i}T01:00:00.000Z`),
  })));
  T.set('longReadings', [{ id: 'lr1', question: 'q', period: 'recent', drawnFrom: [], picked: [], content: 'c', followUps: [], archived: false, createdAt: D('2026-11-01T00:00:00.000Z'), expiresAt: '2026-12-31' }]);
  T.set('fateGlimpses', []);
  T.set('stamps', [{ id: '2026-11-07-term', kind: 'term', name: '立冬', date: '2026-11-07', year: 2026, collectedAt: '2026-11-07T03:04:05.678Z' }]);
  T.set('settings', [{
    id: 'default', attributeNames: { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' }, levelThresholds: [0, 40, 90],
    openaiEnabled: false, openaiApiKey: 'sk-local', keywordRules: [], darkMode: false,
    backgroundImage: 'data:image/png;base64,BBBB', backgroundOrientation: 'portrait', weatherApiKey: 'wk', weatherCity: { name: '上海', lat: 31, lon: 121 },
    bgmEnabled: true, bgmVolume: 60, summaryApiKey: 'sk-sum', aiProfiles: { deepseek: { key: 'sk-x' } },
    lastOpenedAt: '2026-11-30T10:00:00.000Z', ledgerRewardDate: '2026-11-30', ledgerSpToday: 3, navigatorGreetDates: { cat: '2026-11-30' },
    notificationsEnabled: true, soundRespectSilent: true, todoAutoCalendar: false, cloudConsentAt: '2026-06-01T00:00:00.000Z',
  }]);
  T.set('todos', [
    { id: 'todo1', title: '晨跑', attribute: 'guts', points: 2, frequency: 'count', repeatDaily: true, isActive: true, createdAt: D('2026-10-01T00:00:00.000Z'), deadline: '2026-12-31', deadlineTime: '21:30' },
    { id: 'todo2', title: '交报告', attribute: 'knowledge', points: 3, frequency: 'single', isActive: false, createdAt: D('2026-10-02T00:00:00.000Z'), archivedAt: D('2026-10-05T00:00:00.000Z'), completedAt: D('2026-10-05T00:00:00.000Z'), steps: [{ id: 's1', title: 'a', done: true, doneAt: '2026-10-04T08:00:00.000Z', source: 'manual' }] },
  ]);
  T.set('todoCompletions', Array.from({ length: 8 }, (_, i) => ({ id: 'tc' + i, todoId: 'todo1', date: `2026-11-1${i}`, count: 1 })));
  T.set('summaries', [{ id: 'sum1', period: 'week', startDate: '2026-11-16', endDate: '2026-11-22', label: 'w', content: 'c', promptPresetId: 'p', promptPresetName: 'p', totalPoints: 10, attributePoints: {}, activityCount: 5, createdAt: D('2026-11-23T00:00:00.000Z'), reqContext: { baseUrl: 'x', model: 'm', messages: [] } }]);
  T.set('weeklyGoals', [{ id: 'wg1', weekStart: '2026-11-23', weekEnd: '2026-11-29', goals: [{ type: 'activity_count', target: 5, current: 3 }], reward: '奶茶', completed: false, createdAt: D('2026-11-23T00:00:00.000Z') }]);
  T.set('quests', Array.from({ length: 3 }, (_, i) => ({ id: `2026-W48-${i}`, weekKey: '2026-W48', slot: i, templateId: 'record_7days', target: 7, rewardSp: 10, createdAt: '2026-11-23T00:00:00.000Z', ...(i === 0 ? { claimedAt: '2026-11-25T09:00:00.000Z' } : {}) })));
  T.set('personas', [{ id: 'p1', name: 'Arsene', createdAt: D('2026-03-01T00:00:00.000Z') }]);
  T.set('shadows', [{ id: 'sh1', name: '影', level: 2, hp: 50 }]);
  T.set('battleStates', [{ id: 'default', sp: 12, totalSpEarned: 100, status: 'idle' }]);
  T.set('confidants', [{ id: 'c1', name: '小林', arcanaId: 'magician', intimacy: 3, customAvatarDataUrl: 'data:image/png;base64,CCCC', createdAt: D('2026-04-01T00:00:00.000Z'), dailyUsedDate: '2026-11-30' }]);
  T.set('confidantEvents', [{ id: 'ce1', confidantId: 'c1', date: '2026-11-01', type: 'meet', narrative: 'n', createdAt: D('2026-11-01T00:00:00.000Z') }]);
  T.set('counselArchives', []);
  T.set('callingCards', [
    { id: 'cc1', title: '考试', mode: 'date', targetDate: '2026-12-25', startDate: '2026-11-01', tone: 'red', pinned: true, archived: false, createdAt: D('2026-11-01T00:00:00.000Z') },
    { id: 'cc-term', title: '小步', mode: 'date', startDate: '2026-11-30', tone: 'blue', pinned: false, archived: false, createdAt: D('2026-11-30T00:00:00.000Z'), terminal: { sourceKind: 'wish', sourceId: 'w1', startedAt: '2026-11-30T00:00:00.000Z', expiresAt: '2026-12-01T00:00:00.000Z' } },
  ]);
  T.set('wishes', [{ id: 'w1', title: '愿望', status: 'active', source: 'manual', createdAt: D('2026-05-01T00:00:00.000Z') }]);
  T.set('strata', [{ id: 'st1', level: 2, name: '层', createdAt: D('2026-09-01T00:00:00.000Z') }]);
  T.set('navigatorPresets', []);
  T.set('navigatorMemos', []);
  T.set('navigatorSessions', []);
  return d;
}

/** 本机某张表（直接改它 = 用户在这台设备上的操作） */
export const local = (d: Device, key: string): Row[] => {
  if (!d.tables.has(key)) d.tables.set(key, []);
  return d.tables.get(key)!;
};
export const localSettings = (d: Device): Row => local(d, 'settings')[0];

/** 账本（基线 / 版本 / 写前登记） */
export const bookOf = (d: Device): Row => JSON.parse(d.ls.get('velvet:syncBook') ?? '{}');
