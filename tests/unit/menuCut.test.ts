/**
 * 进出菜单时要不要当场换页（transitionDirector.cutAtMenu）。
 * 蓝、黄进页时从镜头前扫过去一道，红只硬切，中性皮照旧淡；退回菜单一律不扫；主题包可以另选一套转场。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let form: string | null = null, channel = 'neutral';
vi.mock('@/themepack/runtime', () => ({ packForm: () => form }));
vi.stubGlobal('document', { documentElement: { getAttribute: () => channel, classList: { contains: () => false } } });

const { cutAtMenu, _registerMenuPass } = await import('@/ui/transitionDirector');
const seen: string[] = [];
let off = () => {};
beforeEach(() => { seen.length = 0; form = null; off = _registerMenuPass((r) => { seen.push(r.form); }); });
afterEach(() => off());

describe('进出菜单', () => {
  it.each([['p3', ['p3']], ['p4', ['p4']], ['p5', []]])('%s 频道：进页当场换，扫过去的是 %j', (c, pass) => {
    channel = c;
    expect(cutAtMenu(true)).toBe(true);
    expect(seen).toEqual(pass);
  });
  it.each(['p3', 'p4', 'p5'])('%s 频道：退回菜单也当场换，但不再扫一道', (c) => {
    channel = c;
    expect(cutAtMenu(false)).toBe(true);
    expect(seen).toEqual([]);
  });
  it('中性皮照旧淡，不扫', () => {
    channel = 'neutral';
    expect(cutAtMenu(true)).toBe(false);
    expect(cutAtMenu(false)).toBe(false);
    expect(seen).toEqual([]);
  });
  it('主题包另选了转场，就跟主题包走', () => {
    channel = 'p3'; form = 'yellow';
    expect(cutAtMenu(true)).toBe(true);
    expect(seen).toEqual(['p4']);
    channel = 'neutral'; form = 'pink';
    expect(cutAtMenu(true)).toBe(true);
    expect(seen).toEqual(['p4', 'p3']);
  });
  it('没人接（演出层还没挂上）也照样换页', () => {
    off(); channel = 'p4';
    expect(cutAtMenu(true)).toBe(true);
  });
});
