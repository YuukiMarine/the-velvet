/**
 * 给「要跑真 store」的单测用的假本机库：每张表一条队列，读写都要等一拍，按发起顺序执行。
 * 模拟的就是 IndexedDB 的口径——写是异步的、同一张表先来先做、读到的是「轮到它那一刻」的内容，
 * 所以「读了旧快照 → 等一会儿 → 整份写回」这类竞态能在这里如实重现。
 */
import { AsyncLocalStorage } from 'node:async_hooks';

type Row = Record<string, unknown>;

const copy = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));

/** 当前这条异步链是不是在某个事务里（里面是这个事务占住的表） */
const txScope = new AsyncLocalStorage<Set<FakeTable>>();

class FakeTable {
  rows = new Map<string, Row>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly world: FakeDb, private readonly key: string) {}

  private run<R>(fn: () => R): Promise<R> {
    const wait = () => new Promise<void>(r => setTimeout(r, this.world.delayMs));
    if (txScope.getStore()?.has(this)) return wait().then(fn); // 事务里：这张表已经占住了，直接做
    const p = this.queue.then(wait).then(fn);
    this.queue = p.then(() => undefined, () => undefined);
    return p;
  }
  /** 占住这张表直到 until 落定；返回「轮到我了」 */
  hold(until: Promise<void>): Promise<unknown> {
    const mine = this.queue;
    this.queue = mine.then(() => until);
    return mine;
  }
  private list(): Row[] { return [...this.rows.values()].map(copy); }
  private keyOf(row: Row): string { return String(row[this.key] ?? row.id); }

  get(id: string) { return this.run(() => copy(this.rows.get(String(id)))); }
  toArray() { return this.run(() => this.list()); }
  count() { return this.run(() => this.rows.size); }
  put(row: Row) { const r = copy(row); return this.run(() => { this.rows.set(this.keyOf(r), r); return this.keyOf(r); }); }
  add(row: Row) { return this.put(row); }
  bulkPut(rows: Row[]) { const rs = copy(rows); return this.run(() => { for (const r of rs) this.rows.set(this.keyOf(r), r); }); }
  bulkAdd(rows: Row[]) { return this.bulkPut(rows); }
  bulkDelete(ids: string[]) { return this.run(() => { for (const id of ids) this.rows.delete(String(id)); }); }
  update(id: string, patch: Row) {
    const p = copy(patch);
    return this.run(() => { const cur = this.rows.get(String(id)); if (!cur) return 0; this.rows.set(String(id), { ...cur, ...p }); return 1; });
  }
  delete(id: string) { return this.run(() => { this.rows.delete(String(id)); }); }
  clear() { return this.run(() => { this.rows.clear(); }); }

  // ── 查询链：只做 store 用得到的那几种 ──
  private query(pick: (rows: Row[]) => Row[]) {
    const q = {
      toArray: () => this.run(() => pick(this.list())),
      count: () => this.run(() => pick(this.list()).length),
      first: () => this.run(() => pick(this.list())[0]),
      primaryKeys: () => this.run(() => pick(this.list()).map(r => this.keyOf(r))),
      reverse: () => this.query(rows => pick(rows).reverse()),
      limit: (n: number) => this.query(rows => pick(rows).slice(0, n)),
      filter: (fn: (r: Row) => boolean) => this.query(rows => pick(rows).filter(fn)),
      delete: () => this.run(() => { for (const r of pick(this.list())) this.rows.delete(this.keyOf(r)); }),
    };
    return q;
  }
  filter(fn: (r: Row) => boolean) { return this.query(rows => rows.filter(fn)); }
  toCollection() { return this.query(rows => rows); }
  orderBy(k: string) {
    return this.query(rows => [...rows].sort((a, b) => (String(a[k] ?? '') < String(b[k] ?? '') ? -1 : 1)));
  }
  where(k: string) {
    const val = (r: Row): string => { const v = r[k]; return v instanceof Date ? v.toISOString() : String(v); };
    const norm = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
    return {
      equals: (v: unknown) => this.query(rows => rows.filter(r => val(r) === norm(v))),
      anyOf: (vs: unknown[]) => this.query(rows => rows.filter(r => vs.map(norm).includes(val(r)))),
      aboveOrEqual: (v: unknown) => this.query(rows => rows.filter(r => val(r) >= norm(v))),
      above: (v: unknown) => this.query(rows => rows.filter(r => val(r) > norm(v))),
      below: (v: unknown) => this.query(rows => rows.filter(r => val(r) < norm(v))),
      between: (a: unknown, b: unknown) => this.query(rows => rows.filter(r => val(r) >= norm(a) && val(r) <= norm(b))),
    };
  }
}

export class FakeDb {
  /** 每一次读写要等多久（毫秒） */
  delayMs = 1;
  private tables = new Map<string, FakeTable>();
  table(name: string): FakeTable {
    let t = this.tables.get(name);
    if (!t) { t = new FakeTable(this, 'id'); this.tables.set(name, t); }
    return t;
  }
  /** 事务：先占住列出来的每张表，做完再放开——外面的读写只看得到做完之后的样子 */
  async transaction(...args: unknown[]): Promise<unknown> {
    const fn = args[args.length - 1] as () => unknown;
    if (txScope.getStore()) return fn(); // 嵌套：并进外层
    const tables = args.slice(1, -1).flat() as FakeTable[];
    await null; // Dexie 的事务要晚一个微任务才真正开：同一拍里跟在后面的读会抢到前面
    let release = () => {};
    const done = new Promise<void>(r => { release = r; });
    await Promise.all(tables.map(t => t.hold(done)));
    try { return await txScope.run(new Set(tables), async () => fn()); } finally { release(); }
  }
  /** 直接塞一行（布置场景用，不排队） */
  seed(name: string, rows: Row[]): void { for (const r of rows) this.table(name).rows.set(String(r.id), copy(r)); }
  peek<T = Row>(name: string, id: string): T | undefined { return this.table(name).rows.get(id) as T | undefined; }
}

/** 当 `db` 用：db.battleStates / db.table('x') / db.transaction 都认 */
export function fakeDbProxy(world: FakeDb): unknown {
  return new Proxy(world, {
    get(target, prop) {
      if (prop in target) return (target as unknown as Record<PropertyKey, unknown>)[prop];
      return typeof prop === 'string' ? target.table(prop) : undefined;
    },
  });
}

/** 让已经发起的读写（和它们引出来的后续）都跑完 */
export async function settle(ms = 300): Promise<void> {
  await new Promise<void>(r => setTimeout(r, ms));
}
