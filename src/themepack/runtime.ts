/**
 * 主题包运行时：装上、换掉、退回。
 *
 * 不依赖 store（store 反过来要问这里「现在按哪套皮肤画」），两边靠 bindPackTheme 接上。
 *
 * 一份包有两半，各有各的开关：长相（颜色、画法、图、字体、音效、用词）和用法（flow）。
 * worn = 身上这一份；active = 它的长相正用着，关了长相就是 null，界面按没换包画。
 */
import { useSyncExternalStore } from 'react';
import type { ThemeType } from '@/types';
import { ACHIEVEMENTS } from '@/constants';
import { copyText, setPackCopy } from '@/i18n/core';
import { zhCN } from '@/i18n/zh-CN';
import type { FontSlot, LayoutSlot, OwnFont, PackFlow, SoundSlot, ThemePack } from './contract';
import { EXTENDS, FONT_SLOTS, PACK_FILE_SUFFIX, RESERVED_PREFIX } from './contract';
import { ALIAS_WIDTH, FONT_ALIASES, borrowedForms, compilePackCss, darkSetOf, ownForm } from './css';
import { formStage } from './recolor';
import { isDark } from './color';
import { BUILTIN_PACKS } from './builtin';
import type { PackReport } from './validate';
import { deletePackRow, getPackRow, listPackRows, putPackRow } from './storage';
import { STYLE_ID, readSession, writeSession } from './session';
import type { PackHalves } from './session';

export type { PackHalves } from './session';
const BOTH: PackHalves = { look: true, use: true };
let worn: ThemePack | null = null;
let half: PackHalves = BOTH;
let active: ThemePack | null = null;
/** back：换之前用着的那份。留一份在内存里——试穿的可能是同一个包的新版本，库里的旧版已经被盖掉了 */
let trial: { prev: string | null; until: number; back: ThemePack | null; half: PackHalves } | null = null;
let images = new Map<string, string>();
let sounds = new Map<string, string>();
/** 按遮罩画的单色图标：SVG 里写了 currentColor 的那些 */
let tinted = new Set<string>();
let faces: FontFace[] = [];
let blobs: string[] = [];
/** 第几次换：字体读到一半又换了包，读完的那份就作废 */
let mounts = 0;
let fontTurn = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** 试穿有了结果（留下 / 换回去）喊一声：换装任务要知道他要不要 */
const trialEnds = new Set<(id: string, kept: boolean) => void>();
export const onTrialEnd = (fn: (id: string, kept: boolean) => void): (() => void) => { trialEnds.add(fn); return () => { trialEnds.delete(fn); }; };
const tellTrial = (id: string, kept: boolean) => [...trialEnds].forEach((fn) => fn(id, kept));
/** 试穿多久 */
export const TRIAL_SECONDS = 15;

/** store 登记：包换上 / 停用时重画皮肤（该按哪套画，问 packTheme） */
let themeSink: (() => void) | null = null;
export const bindPackTheme = (fn: () => void): void => { themeSink = fn; };

export const getActivePack = (): ThemePack | null => active;
/** 身上这一份，不管长相开没开 */
export const getWornPack = (): ThemePack | null => worn;
/** 它的用法；没写、或者关掉了就是 null */
export const packFlow = (): PackFlow | null => (worn && half.use ? worn.flow ?? null : null);
export const packTheme = (): ThemeType | null => (active ? EXTENDS[active.extends] : null);
export const packImage = (slot: string): string | null => images.get(slot) ?? null;
export const packTinted = (slot: string): boolean => tinted.has(slot);
export const packSound = (slot: SoundSlot): string | null => sounds.get(slot) ?? null;
/** 这一块要不要单独换一套形制；null = 跟着整体走 */
export const packForm = (slot: LayoutSlot): ThemeType | null => {
  const form = active?.layout[slot];
  if (!form || form === 'base') return null;
  // 红的形制没有夜间版（米白纸面上会点亮夜间的浅色字）：首页和弹窗到了夜间退回打底的那套，其余几块自带底色不受影响
  if (form === 'red' && (slot === 'home' || slot === 'dialog') && document.documentElement.classList.contains('dark')) return null;
  return EXTENDS[form];
};
/** 昼夜切换之后喊一声：上面那条要跟着重新判断 */
export const pokePackForm = (): void => { if (active) listeners.forEach((fn) => fn()); };
/** 页面底色（App 根、安全区、状态栏图标明暗都认它）和底部栏的面色（系统手势条那一截跟它同色） */
export const packStage = (dark: boolean): { color: string; bar: string; dark: boolean } | null => {
  if (!active) return null;
  const own = ownForm(active);
  if (own || !active.colors) return own && formStage(own, active.colors, dark);
  const set = dark ? darkSetOf(active.colors) : active.colors.light;
  return { color: set.stage!, bar: dark ? set.stage! : set.surface!, dark: isDark(set.stage!) };
};

export const usePack = (): ThemePack | null => useSyncExternalStore(subscribe, getActivePack, () => null);
export const useWornPack = (): ThemePack | null => useSyncExternalStore(subscribe, getWornPack, () => null);
export const usePackHalves = (): PackHalves => useSyncExternalStore(subscribe, () => half, () => BOTH);
export const usePackFlow = (): PackFlow | null => useSyncExternalStore(subscribe, packFlow, () => null);
/** 包里的字体顶替好了就变一次：照字宽排版的地方拿它重新量 */
export const usePackFonts = (): number => useSyncExternalStore(subscribe, () => fontTurn, () => 0);
export const usePackForm = (slot: LayoutSlot): ThemeType | null => {
  const read = () => packForm(slot);
  return useSyncExternalStore(subscribe, read, read);
};
export const usePackImage = (slot: string): string | null => {
  const read = () => packImage(slot);
  return useSyncExternalStore(subscribe, read, read);
};
export const usePackTrial = (): { prev: string | null; until: number } | null => useSyncExternalStore(subscribe, () => trial, () => null);

const toBytes = (dataUrl: string): { mime: string; bytes: Uint8Array } => {
  const comma = dataUrl.indexOf(',');
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: dataUrl.slice(5, dataUrl.indexOf(';')), bytes };
};
/** 内嵌素材转成 blob 地址：几 MB 的 data: 串反复进 DOM 会卡 */
const toUrl = (value: string): string => {
  if (!value.startsWith('data:')) return value;
  const { mime, bytes } = toBytes(value);
  const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: mime }));
  blobs.push(url);
  return url;
};

const isTintedSvg = (value: string): boolean => {
  if (!value.startsWith('data:image/svg+xml')) return false;
  return new TextDecoder().decode(toBytes(value).bytes).includes('currentColor');
};

const unmount = () => {
  const root = document.documentElement;
  root.removeAttribute('data-theme-pack');
  document.getElementById(STYLE_ID)?.remove();
  faces.forEach((f) => document.fonts?.delete(f));
  blobs.forEach((u) => URL.revokeObjectURL(u));
  faces = []; blobs = []; images = new Map(); sounds = new Map(); tinted = new Set();
  mounts++;
};

/** 这款字平均一个字多宽（em）；字库里没有这些字就量不出来，给 0 */
const widthOf = (family: string, probe: string): number => {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return 0;
  const [a, b] = ['monospace', 'serif'].map((spare) => { ctx.font = `100px '${family}', ${spare}`; return ctx.measureText(probe).width; });
  return a === b ? a / probe.length / 100 : 0;
};
/** 样式里点名要的正文和粗黑体：包里给了字体，也用同样的名字再登记一份，写死了字体名的地方跟着换；缺的字照样落回自带的 */
const PLAIN_NAMES: Partial<Record<FontSlot, string>> = { body: 'Velvet Sans SC', display: 'Noto Sans SC Black' };
/** 点名用的自带字体：文件和 index.css 里那两条 @font-face 是同一份 */
const OWN_FILES: Record<OwnFont, { file: string; weight: string }> = { serif: { file: 'fonts/velvet-serif-sc.v2.woff2', weight: '200 900' }, round: { file: 'fonts/velvet-round-sc.v4.woff2', weight: '100 900' } };
const DIGITS = '0123456789', CAPS = `ABCDEFGHIJKLMNOPQRSTUVWXYZ${DIGITS}`;

const mount = (pack: ThemePack, css: string) => {
  unmount();
  const root = document.documentElement;
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) { style = document.createElement('style'); style.id = STYLE_ID; document.head.appendChild(style); }
  style.textContent = css;
  root.setAttribute('data-theme-pack', pack.id);
  images = new Map(Object.entries(pack.assets.images).map(([k, v]) => [k, toUrl(v)]));
  tinted = new Set(Object.entries(pack.assets.images).filter(([, v]) => isTintedSvg(v)).map(([k]) => k));
  sounds = new Map(Object.entries(pack.assets.sounds).map(([k, v]) => [k, toUrl(v as string)]));
  const fonts = pack.assets.fonts, solid = !!pack.type.noFakeBold, urls = new Map<string, string>();
  for (const [slot, value] of Object.entries(fonts) as [FontSlot, string][]) {
    if (typeof FontFace === 'undefined') break;
    // 写的是别的位的名字 = 用那个位的字体
    const src = (FONT_SLOTS as readonly string[]).includes(value) ? fonts[value as FontSlot]! : value, stock = src in OWN_FILES ? OWN_FILES[src as OwnFont] : null;
    if (!urls.has(src)) urls.set(src, stock ? `${import.meta.env.BASE_URL}${stock.file}` : toUrl(src));
    // 几个名字共用一个地址，用到哪个才读哪个
    const from = `url(${urls.get(src)})`, own = `vt-${slot}`, turn = mounts;
    const add = (name: string, more: FontFaceDescriptors & { sizeAdjust?: string } = {}) => { const face = new FontFace(name, from, { display: 'swap', ...more }); document.fonts.add(face); faces.push(face); return face; };
    const stand = (names: Record<string, string>, probe: string) => {
      const wide = widthOf(own, probe);
      for (const [name, weight] of Object.entries(names)) {
        const k = wide ? Math.max(0.6, ALIAS_WIDTH[name] / wide) : 1;
        if (k > 0.97) { add(name, { weight }); continue; }
        // 只缩西文和数字；包里带了中文的话，中文照原来的大小
        add(name, { weight, unicodeRange: 'U+0-2FF', sizeAdjust: `${Math.round(k * 100)}%` });
        add(name, { weight, unicodeRange: 'U+300-10FFFF' });
      }
    };
    // 说自己包下所有粗细，系统就不会去描粗；自带的那两款本来就粗细都有
    const whole = stock?.weight ?? (solid ? '100 900' : undefined);
    add(own, whole ? { weight: whole } : {}).load().then(() => {
      if (turn !== mounts) return;
      const plain = PLAIN_NAMES[slot];
      if (plain) add(plain, { weight: whole ?? '400' });
      stand(FONT_ALIASES[slot], slot === 'numeral' ? DIGITS : CAPS);
      // 「大号数字，不给就跟 display」：黄频道的数字也一样
      if (slot === 'display' && !pack.assets.fonts.numeral) stand(FONT_ALIASES.numeral, DIGITS);
      fontTurn++; emit();
    }).catch(() => { /* 字体坏了就用原来的字，不影响使用 */ });
  }
};

let css = '';
/** index.html 里写的原标题 */
let pageTitle: string | null = null;
const swap = (pack: ThemePack | null, nextCss = '', next: PackHalves = BOTH) => {
  css = nextCss;
  worn = pack; half = pack ? next : BOTH;
  active = pack && next.look ? pack : null;
  if (active) mount(active, css); else unmount();
  setPackCopy(active?.copy ?? null);
  // 浏览器标签页上的名字
  pageTitle ??= document.title;
  document.title = copyText(pageTitle);
  themeSink?.();
};

export const findPack = async (id: string): Promise<ThemePack | null> =>
  (await BUILTIN_PACKS.find((p) => p.id === id)?.load()) ?? (await getPackRow(id))?.pack ?? null;

const remember = () => { if (worn) writeSession({ v: 1, id: worn.id, css: half.look ? css : '', trial: trial ? { prev: trial.prev } : null, half }); };
/** 换上一份包。trialSeconds > 0：先试穿，到点没点「保留」就退回去。刚换上的两半都开着 */
export const applyPack = async (pack: ThemePack, trialSeconds = 0, next: PackHalves = BOTH): Promise<void> => {
  // 频道的颜色表只有借了频道形制的包才用得上，不进主包
  const palette = ownForm(pack) || borrowedForms(pack).length ? (await import('./formPalette')).FORM_PALETTE : undefined;
  const nextCss = compilePackCss(pack, palette);
  // 试穿途中又换了一份：退回去的应该是最早点过「保留」的那份，不是刚才那份没点头的
  const back = trial ? trial.back : worn, backHalf = trial ? trial.half : half;
  swap(pack, nextCss, next);
  // 同一个包的新版本：重开之后库里只剩新版，退不回旧的，就退到不用包
  const prev = back && back.id !== pack.id ? back.id : null;
  trial = trialSeconds > 0 ? { prev, until: Date.now() + trialSeconds * 1000, back, half: backHalf } : null;
  remember();
  emit();
};
/** 只要它的颜色、不要它的用法（或者反过来） */
export const setPackHalves = (next: PackHalves): void => {
  if (!worn || (next.look === half.look && next.use === half.use)) return;
  swap(worn, css, next);
  remember();
  emit();
};
export const keepPack = (): void => {
  if (!worn || !trial) return;
  trial = null;
  remember();
  emit();
  tellTrial(worn.id, true);
};
export const leavePack = (): void => {
  if (!worn && !readSession()) return;
  const tried = trial && worn?.id;
  trial = null;
  writeSession(null);
  swap(null);
  emit();
  if (tried) tellTrial(tried, false);
};
/** 试穿不满意：回到换之前的那份（之前没用包就回到原来的皮肤） */
export const revertPack = async (): Promise<void> => {
  // 倒计时四分之一秒查一次，换回去又是异步的：第一次就把 trial 摘掉，免得连着退两回
  if (!trial) return;
  const { back, half: was } = trial, tried = worn?.id;
  trial = null;
  if (back) await applyPack(back, 0, was); else leavePack();
  if (tried) tellTrial(tried, false);
};

/**
 * 开机：在 React 画第一笔之前调。没用主题包的人一步就返回，不碰数据库。
 * 进不去 App 的两条退路：启动看门狗判了安全模式、或地址带 ?pack=off，都直接停用。
 */
export const bootPack = async (opts: { safeMode: boolean }): Promise<void> => {
  const s = readSession();
  if (!s) return;
  const off = new URLSearchParams(window.location.search).get('pack') === 'off';
  const wanted = s.trial ? s.trial.prev : s.id;
  if (opts.safeMode || off || !wanted) { leavePack(); return; }
  try {
    const pack = await Promise.race([findPack(wanted), new Promise<null>((r) => { window.setTimeout(() => r(null), 1500); })]);
    // 数据库被占着、1.5 秒没读出来：这次用原来的皮肤进，设置留着，下次再试
    if (!pack) { unmount(); return; }
    // 试穿途中被关掉的：退回去的是上一份，不带刚才那份的开关
    await applyPack(pack, 0, s.trial ? BOTH : s.half ?? BOTH);
  } catch { unmount(); }
};

// ── 装 / 删 / 导出 ───────────────────────────────────────────────────────────
export const installPack = async (fileText: string): Promise<PackReport> => {
  // 校验只有装包的时候用得到，不进主包
  const { parsePack } = await import('./validate');
  const report = parsePack(fileText, { messages: zhCN, achievements: ACHIEVEMENTS.map((a) => a.id) });
  if (report.pack) await putPackRow({ id: report.pack.id, installedAt: Date.now(), bytes: fileText.length, pack: report.pack });
  return report;
};
export const listPacks = async (): Promise<Array<{ pack: ThemePack; builtin: boolean; bytes: number }>> => {
  const [rows, own] = await Promise.all([
    listPackRows().catch(() => []),
    // 离线又没缓存过的时候取不到，那就先不列
    Promise.all(BUILTIN_PACKS.map((b) => b.load().catch(() => null))),
  ]);
  return [...own.flatMap((pack) => (pack ? [{ pack, builtin: true, bytes: 0 }] : [])), ...rows.map((r) => ({ pack: r.pack, builtin: false, bytes: r.bytes }))];
};
export const removePack = async (id: string): Promise<void> => {
  if (worn?.id === id) leavePack();
  await deletePackRow(id);
};
export const packFileName = (pack: ThemePack): string => `${pack.id}-${pack.version}${PACK_FILE_SUFFIX}`;
/** 导出内置包 = 拿去改：id 换成自己的前缀，不然装回来会被当成冒充官方的 */
export const packForExport = (pack: ThemePack): ThemePack =>
  pack.id.startsWith(RESERVED_PREFIX) ? { ...pack, id: `my.${pack.id.slice(RESERVED_PREFIX.length)}` } : pack;
export const packFileText = (pack: ThemePack): string => JSON.stringify(pack, null, 2);
