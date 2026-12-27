/**
 * 朴素界面（settings.plainUi）：主题色不变，频道一律当没有；蓝另外挂 data-classic，换回上一版的蓝色界面。
 * 粉、黄、红、自定义都不挂（作者定的：粉色不要换回上一版）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThemeType } from '@/types';
import { applyUiChannel, currentChannel, setPlainUi, shellChannel, skinChannel, syncDarkClass, themeToChannel } from '@/ui/channel';

const THEMES: ThemeType[] = ['blue', 'pink', 'yellow', 'red', 'custom'];

/** 只有这里用得到的那几样 */
const page = () => {
  const attrs = new Map<string, string>(), names = new Set<string>();
  const root = {
    getAttribute: (k: string) => attrs.get(k) ?? null, hasAttribute: (k: string) => attrs.has(k),
    setAttribute: (k: string, v: string) => { attrs.set(k, v); }, removeAttribute: (k: string) => { attrs.delete(k); },
    toggleAttribute: (k: string, on: boolean) => { if (on) attrs.set(k, ''); else attrs.delete(k); },
    classList: { contains: (c: string) => names.has(c), add: (c: string) => { names.add(c); }, toggle: (c: string, on: boolean) => { if (on) names.add(c); else names.delete(c); } },
  };
  return { root, seen: () => ({ t: attrs.get('data-theme'), c: attrs.get('data-ui-channel'), k: attrs.has('data-classic'), d: names.has('dark') }) };
};
let now: ReturnType<typeof page>, disk: Map<string, string>;
const show = (p: ReturnType<typeof page>) => { now = p; vi.stubGlobal('document', { documentElement: p.root }); };

beforeEach(() => { disk = new Map(); vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } }); show(page()); });
afterEach(() => { setPlainUi(false); vi.unstubAllGlobals(); });

/** 和 store 换肤时一样的三步 */
const wear = (theme: ThemeType, plain: boolean, dark = false) => { setPlainUi(plain); now.root.setAttribute('data-theme', theme); applyUiChannel(theme); syncDarkClass(dark); return now.seen(); };

describe('朴素界面', () => {
  it('不开就是现在的样子', () => {
    expect(THEMES.map((t) => wear(t, false).c)).toEqual(['p3', 'p3', 'p4', 'p5', undefined]);
    expect(THEMES.map((t) => wear(t, false).k)).toEqual([false, false, false, false, false]);
  });

  it('开了以后五种颜色都没有频道，主题色照旧', () => {
    for (const t of THEMES) expect(wear(t, true)).toMatchObject({ t, c: undefined });
    expect(THEMES.map(skinChannel)).toEqual(THEMES.map(() => 'neutral'));
  });

  it('只有蓝色换回上一版，粉色不换', () => {
    expect(THEMES.filter((t) => wear(t, true).k)).toEqual(['blue']);
    wear('blue', true); expect([currentChannel(), shellChannel()]).toEqual(['neutral', 'p3']);
    wear('pink', true); expect([currentChannel(), shellChannel()]).toEqual(['neutral', 'neutral']);
  });

  it('关掉、换颜色，标记都跟着走', () => {
    wear('blue', true); expect(wear('blue', false)).toMatchObject({ c: 'p3', k: false });
    wear('blue', true); expect(wear('red', true)).toMatchObject({ c: undefined, k: false });
  });

  it('红色平时不跟夜间走，朴素的红跟', () => {
    expect(wear('red', false, true).d).toBe(false);
    expect(wear('red', true, true).d).toBe(true);
  });

  it('主题包借版式问的是「这个颜色归哪个频道」，不受开关影响', () => {
    setPlainUi(true); expect(THEMES.map(themeToChannel)).toEqual(['p3', 'p3', 'p4', 'p5', 'neutral']);
  });

  it('下次打开，第一帧就是对的（index.html 里那段和 noteSkin 对得上）', () => {
    const html = readFileSync(join(__dirname, '../../index.html'), 'utf8'), at = html.indexOf('velvet:skin.v1');
    const from = html.lastIndexOf('(function', at), to = html.indexOf('})();', at) + 5;
    for (const [t, plain, dark] of [['blue', true, false], ['blue', true, true], ['blue', false, false], ['pink', true, false], ['yellow', false, true], ['red', true, true], ['custom', false, false]] as Array<[ThemeType, boolean, boolean]>) {
      const last = wear(t, plain, dark); show(page());
      new Function('document', 'localStorage', 'location', html.slice(from, to))({ documentElement: now.root }, globalThis.localStorage, { pathname: '/' });
      expect(now.seen(), `${t} 朴素=${plain} 夜=${dark}`).toEqual(last); show(page());
    }
  });
});
