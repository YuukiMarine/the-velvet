/**
 * 装好的主题包放在单独一个库里，不进主库：
 *   · 主库不用升版本，老版本 App 也不会因为多一张表打不开；
 *   · 不参与云同步和主备份——包里可能有几 MB 的字体和图，而且是别人做的东西，不该跟着用户的数据上服务器。
 */
import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { ThemePack } from './contract';

export interface PackRow { id: string; installedAt: number; bytes: number; pack: ThemePack }

class PackDatabase extends Dexie {
  packs!: Table<PackRow, string>;
  jobs!: Table<{ id: string; job: unknown }, string>;
  constructor() {
    super('velvet-theme-packs');
    this.version(1).stores({ packs: 'id, installedAt' });
    // 换装任务做到哪儿了（src/tailor）：只有一行，关掉 App 再打开能接着做
    this.version(2).stores({ packs: 'id, installedAt', jobs: 'id' });
  }
}
let instance: PackDatabase | null = null;
const packDb = () => (instance ??= new PackDatabase());

export const listPackRows = (): Promise<PackRow[]> => packDb().packs.orderBy('installedAt').reverse().toArray();
export const getPackRow = (id: string): Promise<PackRow | undefined> => packDb().packs.get(id);
export const putPackRow = (row: PackRow): Promise<string> => packDb().packs.put(row);
export const deletePackRow = (id: string): Promise<void> => packDb().packs.delete(id);

const JOB = 'tailor';
export const getTailorRow = async (): Promise<unknown> => (await packDb().jobs.get(JOB))?.job;
export const putTailorRow = (job: unknown): Promise<string> => packDb().jobs.put({ id: JOB, job });
export const deleteTailorRow = (): Promise<void> => packDb().jobs.delete(JOB);
