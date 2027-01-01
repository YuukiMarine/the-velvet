/**
 * 桌面小组件的两份原生代码（安卓 Java、iOS Swift）里有几样是照网页端抄过去的：月相的式子、一天分几段、斜着写的角度。
 * 组件跑在别的进程里，引用不到这边，只能各写一份——这里把它们钉在一起，改了一边忘了另一边就报错（第 47 批 e）。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { daySlotOf } from '@/utils/dayTime';
import { lastSky, noteSky } from '@/utils/lastSky';
import { moonMarkOf } from '@/utils/moonPhase';

const A = 'android/app/src/main/', J = A + 'java/com/pgt/app/', S = 'ios/App/VelvetWidget/';
const text = (p: string) => readFileSync(p, 'utf8');
const NAME = { night: '深夜', dawn: '清晨', morning: '上午', noon: '中午', afternoon: '下午', dusk: '傍晚', evening: '夜晚' };

describe('月相：三处同一个起点、同一个周期', () => {
  const origin = Date.UTC(2000, 0, 6, 18, 14);
  it('起点和周期', () => {
    expect(text('src/utils/moonPhase.ts')).toContain("new Date('2000-01-06T18:14:00Z')");
    expect(text(J + 'VelvetMonthFace.java')).toContain('SYNODIC_MS = 29.530588 * 86400000, NEW_MOON = utc(2000, 1, 6, 18, 14)');
    expect(text(S + 'VelvetMonthFace.swift')).toContain(`origin = ${origin}.0`);
    expect(text(S + 'VelvetMonthFace.swift')).toContain('synodic = 29.530588 * 86400000, mean = 29.530588853 * 86400000');
  });
  it('按原生那条式子算，一整年里每天的月相都和 App 一样', () => {
    const q = (29.530588 * 86400000) / 4, marks = ['new', 'first', 'full', 'last'];
    for (let i = 0; i < 366; i++) {
      const d = new Date(2026, 0, 1 + i), from = d.getTime() - origin, to = new Date(2026, 0, 2 + i).getTime() - origin, at = Math.ceil(from / q);
      expect(at * q < to ? marks[((at % 4) + 4) % 4] : undefined).toBe(moonMarkOf(d.getFullYear(), d.getMonth(), d.getDate()));
    }
  });
});

describe('一天分几段', () => {
  /** 网页端从几点起换哪个词 */
  const turns = Array.from({ length: 24 }, (_, h) => [h, NAME[daySlotOf(h)]] as const).filter(([h], i, all) => i === 0 || all[i - 1][1] !== NAME[daySlotOf(h)]);
  it('安卓', () => {
    const s = text(J + 'VelvetSkyFace.java');
    expect(s).toContain(`SLOT_AT = { ${turns.map(([h]) => h).join(', ')} }`);
    expect(s).toContain(`SLOT = { ${turns.map(([, n]) => `"${n}"`).join(', ')} }`);
  });
  it('iOS', () => { expect(text(S + 'VelvetSkyFace.swift')).toContain(`= [${turns.map(([h, n]) => `(${h}, "${n}")`).join(', ')}]`); });
});

describe('安卓那只自己走的钟', () => {
  const xml = text(A + 'res/layout/widget_velvet_moment.xml'), face = text(J + 'VelvetSkyFace.java');
  it('红的斜几度、压多扁，布局和底图写的是同一个数', () => {
    const [, turn, wide] = face.match(/RED_TURN = (-?\d+), RED_WIDE = ([\d.]+)f/)!;
    expect(xml).toContain(`android:rotation="${turn}"`);
    expect(xml).toContain(`android:textScaleX="${wide}"`);
  });
  it('四套皮肤各一只，用到的字体都在包里', () => {
    const fonts = [...xml.matchAll(/@font\/(\w+)/g)].map((m) => m[1]);
    expect(fonts).toHaveLength(4);
    const have = readdirSync(A + 'res/font');
    for (const f of fonts) expect(have).toContain(`${f}.ttf`);
  });
});

it('每一种小组件都登记了：清单里有的，催重画的名单里也有', () => {
  const inManifest = [...text(A + 'AndroidManifest.xml').matchAll(/android:name="\.(VelvetWidget\w+)"/g)].map((m) => m[1]).filter((n) => n !== 'VelvetWidgetClock').sort();
  const list = text(J + 'VelvetWidgetBase.java').match(/PROVIDERS = new Class<\?>\[\] \{([^}]*)\}/)![1];
  expect([...list.matchAll(/(VelvetWidget\w+)\.class/g)].map((m) => m[1]).sort()).toEqual(inManifest);
});

it('展示字：代码里点到的每一份，两端包里都有', () => {
  const used = new Set([...text(J + 'VelvetSkyFace.java').matchAll(/"(blue|yellow|flare|ynum|red|slab|narrow)"/g), ...text(J + 'VelvetMonthFace.java').matchAll(/show\("(\w+)"/g), ...text(J + 'VelvetDateFace.java').matchAll(/"(blue|yellow|yday|red|slab|narrow)"/g)].map((m) => m[1]));
  expect(used.size).toBeGreaterThan(5);
  const a = readdirSync(A + 'assets/widget'), i = readdirSync(S + 'Fonts');
  for (const f of used) { expect(a).toContain(`velvet-${f}.ttf`); expect(i).toContain(`velvet-${f}.ttf`); }
  expect(text('ios/App/App.xcodeproj/project.pbxproj')).toContain('/* Fonts in Resources */,');
});

describe('日期牌：首页那块、安卓、iPhone 是同一份稿子（第 48 批 b）', () => {
  const java = text(J + 'VelvetDateFace.java'), swift = text(S + 'VelvetDateFace.swift'), web = text('src/components/home/DateCard.tsx');
  /** 一段里的数，按顺序 */
  const nums = (t: string) => [...t.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  it('四张浪的水位、起伏', () => {
    const w = [...web.matchAll(/const (BACK|FOOT|MID|LOW): Wave = .*?top: (.*?), foot: (.*?) };/g)].map((m) => nums(m[2] + ' ' + m[3]));
    const j = [...java.slice(java.indexOf('WAVES = {')).split('};')[0].matchAll(/\{ \{(.*?)\}, \{(.*?)\} \}/g)].map((m) => nums((m[1] + ' ' + m[2]).replace(/f\b/g, '')));
    const i = [...swift.matchAll(/\(top: (.*?), foot: (.*?)\),?\n/g)].map((m) => nums(m[1] + ' ' + m[2]));
    expect(w).toHaveLength(4);
    expect(j).toEqual(w);
    expect(i).toEqual(w);
  });
  it('剪字：挑哪套字、多高、能不能小写，掷的是同一串随机数', () => {
    const faces = [...text('src/components/p5r/Ransom.tsx').matchAll(/\['"Velvet (Red Slab|Red Narrow|Red Fat|Yellow Display)"', ([\d.]+), (true|false)\]/g)].map((m) => [{ 'Red Slab': 'slab', 'Red Narrow': 'narrow', 'Red Fat': 'red', 'Yellow Display': 'yellow' }[m[1]], Number(m[2]), m[3]]);
    expect(faces).toHaveLength(5);
    expect(java).toContain(`FACES = { ${faces.map((f) => `"${f[0]}"`).join(', ')} }`);
    expect(nums(java.match(/TALL = \{(.*?)\}/)![1].replace(/f/g, ''))).toEqual(faces.map((f) => f[1]));
    expect(java).toContain(`LOW = { ${faces.map((f) => f[2]).join(', ')} }`);
    expect([...swift.matchAll(/\("(\w+)", ([\d.]+), (true|false)\)/g)].map((m) => [m[1], Number(m[2]), m[3]])).toEqual(faces);
    for (const n of ['2166136261', '16777619', '2246822507', '3266489909']) for (const t of [java, swift]) expect(t).toContain(n);
  });
  it('安卓那块不铺底、不让桌面裁圆角', () => {
    expect(text(A + 'res/layout/widget_velvet_bare.xml')).toMatch(/android:id="@android:id\/background"[\s\S]*android:clipToOutline="true"/);
    expect(text(J + 'VelvetFaces.java')).toContain('b.radius, which == DATE)');
  });
});

it('七块的名字：网页、安卓、iPhone 叫的是同一套，iPhone 上也都登记了', () => {
  const names = text('src/utils/nativeWidget.ts').match(/export type WidgetName = (.*?);/)![1].match(/\w+/g)!.sort();
  expect(names).toHaveLength(7);
  expect([...text(J + 'VelvetWidgetPlugin.java').matchAll(/\{ "(\w+)", VelvetWidget\w+\.class/g)].map((m) => m[1]).sort()).toEqual(names);
  const ios = [...text('ios/App/App/VelvetWidgetPlugin.swift').matchAll(/"(Velvet\w+)": "(\w+)"/g)], bundle = text(S + 'VelvetWidgetBundle.swift');
  expect(ios.map((m) => m[2]).sort()).toEqual(names);
  for (const [, kind] of ios) { expect(bundle).toContain(`StaticConfiguration(kind: "${kind}"`); expect(bundle).toContain(`        ${kind}Widget()\n`); }
});

it('iPhone 工程里：小组件文件夹的每份代码都编得进去，插件的每个方法都登记了', () => {
  const proj = text('ios/App/App.xcodeproj/project.pbxproj');
  for (const f of readdirSync(S).filter((n) => n.endsWith('.swift'))) expect(proj).toContain(`/* ${f} in Sources */,`);
  // 两边都要用的：App 送单子、组件照着取
  expect(proj.split('/* VelvetSky.swift in Sources */,')).toHaveLength(3);
  const swift = [...text('ios/App/App/VelvetWidgetPlugin.swift').matchAll(/@objc func (\w+)\(/g)].map((m) => m[1]).sort();
  expect([...text('ios/App/App/VelvetWidgetPlugin.m').matchAll(/CAP_PLUGIN_METHOD\((\w+),/g)].map((m) => m[1]).sort()).toEqual(swift);
});

describe('带给「此刻」的天气', () => {
  it('说法、度数、几点取的都在；老版本只记了图标的不算', () => {
    const kept = new Map<string, string>(), was = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
    try {
      expect(lastSky()).toBeNull();
      noteSky('rain', 1000);
      expect(lastSky()).toBeNull();
      noteSky('rain', 2000, { text: '小雨', temp: -3 });
      expect(lastSky()).toEqual({ icon: 'rain', text: '小雨', temp: -3, at: 2000 });
    } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: was }); }
  });
});
