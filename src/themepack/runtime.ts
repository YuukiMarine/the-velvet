/**
 * 主题包运行时：装上、换掉、退回。
 *
 * 不依赖 store（store 反过来要问这里「现在按哪套皮肤画」），两边靠 bindPackTheme 接上。
 */
import { useSyncExternalStore } from 'react';
import type { ThemeType } from '@/types';
import { setPackCopy } from '@/i18n/core';
import { zhCN } from '@/i18n/zh-CN';
import type { FontSlot, LayoutSlot, SoundSlot, ThemePack } from './contract';
import { EXTENDS, PACK_FILE_SUFFIX } from './contract';
import { compilePackCss, darkSetOf } from './css';
import { isDark } from './color';
import { BUILTIN_PACKS } from './builtin';
import type { PackReport } from './validate';
import { deletePackRow, getPackRow, listPackRows, putPackRow } from './storage';
import { STYLE_ID, readSession, writeSession } from './session';

let active: ThemePack | null = null;
let trial: { prev: string | null; until: number } | null = null;
let images = new Map<string, string>();
let sounds = new Map<string, string>();
let faces: FontFace[] = [];
let blobs: string[] = [];
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** store 登记：包换上 / 停用时重画皮肤（该按哪套画，问 packTheme） */
let themeSink: (() => void) | null = null;
export const bindPackTheme = (fn: () => void): void => { themeSink = fn; };

export const getActivePack = (): ThemePack | null => active;
export const packTheme = (): ThemeType | null => (active ? EXTENDS[active.extends] : null);
export const packImage = (slot: string): string | null => images.get(slot) ?? null;
export const packSound = (slot: SoundSlot): string | null => sounds.get(slot) ?? null;
/** 这一块要不要单独换一套形制；null = 跟着整体走 */
export const packForm = (slot: LayoutSlot): ThemeType | null => {
  const form = active?.layout[slot];
  return form && form !== 'base' ? EXTENDS[form] : null;
};
/** 页面底色（App 根、安全区、状态栏图标明暗都认它）和底部栏的面色（系统手势条那一截跟它同色） */
export const packStage = (dark: boolean): { color: string; bar: string; dark: boolean } | null => {
  if (!active) return null;
  const set = dark ? darkSetOf(active) : active.colors.light;
  return { color: set.stage!, bar: dark ? set.stage! : set.surface!, dark: isDark(set.stage!) };
};

export const usePack = (): ThemePack | null => useSyncExternalStore(subscribe, getActivePack, () => null);
export const usePackForm = (slot: LayoutSlot): ThemeType | null => {
  const read = () => packForm(slot);
  return useSyncExternalStore(subscribe, read, read);
};
export const usePackImage = (slot: string): string | null => {
  const read = () => packImage(slot);
  return useSyncExternalStore(subscribe, read, read);
};
export const usePackVersion = (): number => useSyncExternalStore(subscribe, () => version, () => 0);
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

const unmount = () => {
  const root = document.documentElement;
  root.removeAttribute('data-theme-pack');
  document.getElementById(STYLE_ID)?.remove();
  faces.forEach((f) => document.fonts?.delete(f));
  blobs.forEach((u) => URL.revokeObjectURL(u));
  faces = []; blobs = []; images = new Map(); sounds = new Map();
};

const mount = (pack: ThemePack, css: string) => {
  unmount();
  const root = document.documentElement;
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) { style = document.createElement('style'); style.id = STYLE_ID; document.head.appendChild(style); }
  style.textContent = css;
  root.setAttribute('data-theme-pack', pack.id);
  images = new Map(Object.entries(pack.assets.images).map(([k, v]) => [k, toUrl(v)]));
  sounds = new Map(Object.entries(pack.assets.sounds).map(([k, v]) => [k, toUrl(v as string)]));
  for (const [slot, src] of Object.entries(pack.assets.fonts) as [FontSlot, string][]) {
    if (typeof FontFace === 'undefined') break;
    const face = new FontFace(`vt-${slot}`, src.startsWith('data:') ? toBytes(src).bytes.buffer as ArrayBuffer : `url(${src})`, { display: 'swap' });
    document.fonts.add(face);
    faces.push(face);
    face.load().catch(() => { /* 字体坏了就用系统字，不影响使用 */ });
  }
};

let css = '';
const swap = (pack: ThemePack | null) => {
  css = pack ? compilePackCss(pack) : '';
  if (pack) mount(pack, css); else unmount();
  active = pack;
  setPackCopy(pack?.copy ?? null);
  themeSink?.();
};

export const findPack = async (id: string): Promise<ThemePack | null> =>
  BUILTIN_PACKS.find((p) => p.id === id) ?? (await getPackRow(id))?.pack ?? null;

/** 换上一份包。trialSeconds > 0：先试穿，到点没点「保留」就退回去 */
export const applyPack = (pack: ThemePack, trialSeconds = 0): void => {
  const prev = active?.id ?? null;
  swap(pack);
  trial = trialSeconds > 0 ? { prev, until: Date.now() + trialSeconds * 1000 } : null;
  writeSession({ v: 1, id: pack.id, css, trial: trial ? { prev } : null });
  emit();
};
export const keepPack = (): void => {
  if (!active || !trial) return;
  trial = null;
  writeSession({ v: 1, id: active.id, css, trial: null });
  emit();
};
export const leavePack = (): void => {
  if (!active && !readSession()) return;
  trial = null;
  writeSession(null);
  swap(null);
  emit();
};
/** 试穿不满意：回到换之前的那份（之前没用包就回到原来的皮肤） */
export const revertPack = async (): Promise<void> => {
  const prev = trial?.prev ? await findPack(trial.prev).catch(() => null) : null;
  if (prev) applyPack(prev); else leavePack();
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
    applyPack(pack);
  } catch { unmount(); }
};

// ── 装 / 删 / 导出 ───────────────────────────────────────────────────────────
export const installPack = async (fileText: string): Promise<PackReport> => {
  // 校验只有装包的时候用得到，不进主包
  const { parsePack } = await import('./validate');
  const report = parsePack(fileText, { messages: zhCN });
  if (report.pack) await putPackRow({ id: report.pack.id, installedAt: Date.now(), bytes: fileText.length, pack: report.pack });
  return report;
};
export const listPacks = async (): Promise<Array<{ pack: ThemePack; builtin: boolean; bytes: number }>> => {
  const rows = await listPackRows().catch(() => []);
  return [...BUILTIN_PACKS.map((pack) => ({ pack, builtin: true, bytes: 0 })), ...rows.map((r) => ({ pack: r.pack, builtin: false, bytes: r.bytes }))];
};
export const removePack = async (id: string): Promise<void> => {
  if (active?.id === id) leavePack();
  await deletePackRow(id);
};
export const packFileName = (pack: ThemePack): string => `${pack.id}-${pack.version}${PACK_FILE_SUFFIX}`;
export const packFileText = (pack: ThemePack): string => JSON.stringify(pack, null, 2);
