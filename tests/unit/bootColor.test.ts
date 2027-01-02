/**
 * 开屏挂上来之前那一小截铺什么颜色（V2.8.6 第 49 批）：一半在 utils/bootColor 写，一半在 index.html 第一帧之前读。
 * 两边各写了一份键名、字段、默认颜色，这里把它们钉在一起；index.html 里那段就按真的跑一遍。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { constants, inflateSync } from 'node:zlib';
import { BOOT_KEY, BOOT_UNSURE, bootNote, noteBootColor, SPLASH_FIRST } from '@/utils/bootColor';

const ROOT = join(__dirname, '../..');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const store = new Map<string, string>();
const local = { get length() { return store.size; }, getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
(globalThis as Record<string, unknown>).localStorage = local;

/** 把 index.html 里读这个键的那一段脚本原样跑一遍，看它给页面设了什么 */
const firstFrame = (pathname = '/'): string => {
  const at = html.indexOf(`'${BOOT_KEY}'`), from = html.lastIndexOf('(function () {', at), to = html.indexOf('})();', at) + 5;
  let got = '', mark = '';
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  new Function('localStorage', 'location', 'document', html.slice(from, to))(local, { pathname }, { documentElement: { style: { setProperty: (k: string, v: string) => { got = `${k}=${v}`; } }, setAttribute: (k: string) => { mark = k; } } });
  expect(mark, '颜色和记号要么都有、要么都没有').toBe(got ? 'data-boot' : '');
  return got;
};

beforeEach(() => store.clear());

describe('开屏之前先铺的颜色', () => {
  it('要放哪套就铺哪套第一帧的颜色', () => {
    for (const [style, c] of Object.entries(SPLASH_FIRST)) { noteBootColor(style as keyof typeof SPLASH_FIRST, 'always'); expect(firstFrame()).toBe(`--boot=${c}`); }
    noteBootColor('p4', undefined);
    expect(firstFrame()).toBe(`--boot=${SPLASH_FIRST.p4}`);
  });
  it('新装的，什么都没存过：放的是默认那套，两边默认颜色一样', () => {
    expect(firstFrame()).toBe(`--boot=${SPLASH_FIRST.velvet}`);
    expect(bootNote(undefined, undefined).c).toBe(SPLASH_FIRST.velvet);
  });
  it('从旧版本升上来的第一次：不猜是哪套，接着系统启动画面的颜色', () => {
    store.set('velvet:skin.v1', '{"t":"yellow"}');
    expect(firstFrame()).toBe(`--boot=${BOOT_UNSURE}`);
    expect(readFileSync(join(ROOT, 'android/app/src/main/res/values/colors.xml'), 'utf8').toLowerCase()).toContain(`"velvetlaunch">${BOOT_UNSURE}<`);
  });
  it('开屏关掉的铺自己皮肤的底色；每天第一次的，今天放过就不再铺', () => {
    noteBootColor('p4', 'never');
    expect(firstFrame()).toBe('');
    noteBootColor('p4', 'daily');
    expect(firstFrame()).toBe(`--boot=${SPLASH_FIRST.p4}`);
    store.set('velvet:splash.day', new Date().toDateString());
    expect(firstFrame()).toBe('');
    store.set('velvet:splash.day', new Date(Date.now() - 864e5).toDateString());
    expect(firstFrame()).toBe(`--boot=${SPLASH_FIRST.p4}`);
  });
  it('改密码那一页没有开屏；本机那份坏了也不报错', () => {
    expect(firstFrame('/reset-password')).toBe('');
    store.set(BOOT_KEY, '{坏的');
    expect(firstFrame()).toBe('');
  });
  it('苹果：网页画出来之前露的是启动图的底色，不是系统的白', () => {
    // 启动图是一整块底色加中间的标志，左上角第一个点就是底色。只解开头几 KB，不把 2732 见方的图全读进来
    const file = openSync(join(ROOT, 'ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png'), 'r'), head = Buffer.alloc(65536);
    readSync(file, head, 0, head.length, 0); closeSync(file);
    const at = head.indexOf('IDAT') + 4, deep = head[24], kind = head[25];
    expect([deep, kind === 2 || kind === 6], '只认 8 位的真彩图，换了图的格式这条要跟着改').toEqual([8, true]);
    const px = inflateSync(head.subarray(at, at + Math.min(head.readUInt32BE(at - 8), head.length - at)), { finishFlush: constants.Z_SYNC_FLUSH }).subarray(1, 4);
    const config = readFileSync(join(ROOT, 'capacitor.config.ts'), 'utf8');
    expect(/backgroundColor: '(#[0-9a-f]{6})'/.exec(config)?.[1]).toBe(`#${px.toString('hex')}`);
    expect(readFileSync(join(ROOT, 'ios/App/App/AppDelegate.swift'), 'utf8')).toContain('web.backgroundColor = .systemBackground');
  });
  it('这个键没有别人在用（第一版起名撞上了启动看门狗的）', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : []; });
    expect(walk(join(ROOT, 'src')).filter((p) => readFileSync(p, 'utf8').includes(`'${BOOT_KEY}'`)).map((p) => p.split(/[\\/]/).pop())).toEqual(['bootColor.ts']);
  });
});
