/**
 * 「这一版多了什么」（V2.8.6 第 48 批 c）：更新后弹一次，作者定的固定项目。
 * 发版改了版本号却没写这一版的，这里会红——去 src/constants/whatsNew.ts 补。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const world = vi.hoisted(() => ({ user: { theme: 'blue' } as { theme: string } | null, phone: true }));
vi.hoisted(() => {
  const m = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear() };
});
vi.mock('@/store', () => ({ useAppStore: Object.assign(() => undefined, { getState: () => ({ user: world.user, currentPage: 'dashboard', actionsSubTab: 'todos' }) }), toLocalDateKey: () => '2027-01-01' }));
vi.mock('@/ui/layoutMode', () => ({ isPhoneLayout: () => world.phone }));
vi.mock('@/pages/settings/nav', () => ({ openSettingsAt: () => undefined }));
vi.mock('@/themepack/runtime', () => ({ getActivePack: () => null }));

import { NEWS, NEWS_MAX } from '@/constants/whatsNew';
import { TIPS } from '@/components/guide/tips';
import { markNewsSeen, newsDue, newsNow } from '@/utils/news';

const ROOT = join(__dirname, '../..');
const version = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;

beforeEach(() => { localStorage.clear(); world.user = { theme: 'blue' }; world.phone = true; });

describe('每一版都要写', () => {
  it('现在这个版本号有对应的一条，而且在最前面', () => {
    expect(NEWS[0]?.version, `package.json 是 ${version}：在 src/constants/whatsNew.ts 最前面给它写一条（只是改版本号、内容没换的话，把那条的 version 改成它）`).toBe(version);
    expect(new Set(NEWS.map((n) => n.version)).size).toBe(NEWS.length);
  });
  it('一次最多三件；手机电脑、哪个主题都有得说', () => {
    expect(NEWS_MAX).toBe(3);
    for (const phone of [true, false]) for (const theme of ['blue', 'pink', 'yellow', 'red', 'custom']) {
      world.phone = phone; world.user = { theme };
      const n = newsNow(version).length;
      expect(n, `${phone ? '手机' : '电脑'} ${theme}`).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(NEWS_MAX);
    }
  });
  it('标题和说明都短，按钮指着的小窍门、图都在', () => {
    const ids = TIPS.map((t) => t.id);
    for (const x of NEWS.flatMap((n) => n.items)) {
      expect(x.title.length, x.title).toBeLessThanOrEqual(12);
      expect(x.what.length, x.title).toBeLessThanOrEqual(40);
      if (x.act && 'tip' in x.act.go) expect(ids, x.title).toContain(x.act.go.tip);
      if (typeof x.art === 'object') for (const f of 'img' in x.art ? [x.art.img] : ['blue', 'pink', 'yellow', 'red', 'custom'].map((s) => `widgets/${s}-${(x.art as { widget: string }).widget}.webp`)) expect(existsSync(join(ROOT, 'public', f)), f).toBe(true);
    }
  });
});

describe('弹一次', () => {
  it('没看过的弹，看过的不弹；换了版本号再弹', () => {
    expect(newsDue(version)).toBe(true);
    markNewsSeen(version);
    expect(newsDue(version)).toBe(false);
    markNewsSeen('2.0.0');
    expect(newsDue(version)).toBe(true);
  });
  it('还没建档的不弹；这一版没写东西的也不弹', () => {
    world.user = null;
    expect(newsDue(version)).toBe(false);
    world.user = { theme: 'red' };
    expect(newsDue('99.0.0')).toBe(false);
  });
});
