/**
 * 用法：从来路不明的 JSON 里读一份干净的 PackFlow。装包的校验、用户在设置里自己排的那份，都从这里过。
 *
 * 只认 themepack/contract 里列好的名字。哪里不对用代号说（FlowWhy），要说给人听的话由校验那边翻，不进主包。
 */
import {
  ACTS, CARD_LISTS, CELEBRATE, FACTS, FLOW_LIMITS, FLOW_PAGES, HAPTICS, HOME_BLOCKS, MENU_ITEMS, MENU_KEEP, NAV_SIZE, SOUND_FROM, SOUND_SLOTS, STEPS, SWIPES, WHEEL_SIZE,
} from '@/themepack/contract';
import type { Act, CardRow, Fact, FlowPage, MenuItem, PackCard, PackFlow, Routine, SoundFrom, SoundSlot, Step, Swipe } from '@/themepack/contract';

export type FlowWhy = 'shape' | 'unknown' | 'twice' | 'keep' | 'range' | 'long' | 'many' | 'empty' | 'time' | 'act' | 'fact';
export type Tell = (path: string, why: FlowWhy) => void;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** 名字在不在表里（不吃原型链上的） */
export const isOne = <K extends string>(table: Record<K, unknown>, v: unknown): v is K => typeof v === 'string' && Object.prototype.hasOwnProperty.call(table, v);
/** 控制字符和会把文字方向翻过来的不可见字符：能让界面显示的和实际的不一样，一律去掉 */
export const cleanText = (s: string): string =>
  Array.from(s).filter((ch) => {
    const c = ch.codePointAt(0)!;
    return !((c < 32 && c !== 10) || c === 127 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069));
  }).join('');

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/, CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/, HOLE = /\{([^{}]*)\}/g;
export const isAct = (v: unknown): v is Act => isOne(ACTS, v) || (typeof v === 'string' && v.startsWith('go.') && isOne(FLOW_PAGES, v.slice(3)));

export const readFlow = (raw: unknown, tell: Tell = () => {}): PackFlow => {
  if (raw === undefined || raw === null) return {};
  if (!isObj(raw)) { tell('', 'shape'); return {}; }
  const out: PackFlow = {};

  const say = (v: unknown, path: string, max: number): string | undefined => {
    if (v === undefined) return undefined;
    const s = typeof v === 'string' ? cleanText(v).trim() : '';
    if (!s) { tell(path, 'empty'); return undefined; }
    if (Array.from(s).length > max) { tell(path, 'long'); return Array.from(s).slice(0, max).join(''); }
    return s;
  };
  /** 一串名字：不认识的、重复的去掉；一个都不剩就当没写 */
  const names = <T extends string>(key: string, ok: (v: unknown) => v is T, max = 99): T[] | undefined => {
    const v = raw[key];
    if (v === undefined) return undefined;
    if (!Array.isArray(v)) { tell(key, 'shape'); return undefined; }
    const list: T[] = [];
    v.forEach((x, i) => {
      if (!ok(x)) tell(`${key}[${i}]`, 'unknown');
      else if (list.includes(x)) tell(`${key}[${i}]`, 'twice');
      else if (list.length >= max) tell(`${key}[${i}]`, 'many');
      else list.push(x);
    });
    return list.length || (key === 'hide' && !v.length) ? list : undefined;
  };
  const pick = <K extends string>(table: Record<K, unknown>, v: unknown, path: string): K | undefined => {
    if (v === undefined) return undefined;
    if (isOne(table, v)) return v;
    tell(path, 'unknown');
    return undefined;
  };
  const act = (v: unknown, path: string): Act | undefined => { if (v === undefined) return undefined; if (isAct(v)) return v; tell(path, 'act'); return undefined; };

  // ── 小卡片 ──
  const row = (v: unknown, path: string): CardRow | null => {
    if (!isObj(v)) { tell(path, 'shape'); return null; }
    if ('text' in v) {
      const text = say(v.text, path, FLOW_LIMITS.text);
      if (!text) return null;
      if ([...text.matchAll(HOLE)].some((m) => !isOne(FACTS, m[1]))) { tell(path, 'fact'); return null; }
      return { text };
    }
    if ('num' in v) {
      if (!isOne(FACTS, v.num)) { tell(path, 'fact'); return null; }
      const label = say(v.label, `${path}.label`, FLOW_LIMITS.label), unit = say(v.unit, `${path}.unit`, FLOW_LIMITS.unit);
      return { num: v.num, ...(label ? { label } : {}), ...(unit ? { unit } : {}) };
    }
    if ('bar' in v) {
      const of = typeof v.of === 'number' && Number.isFinite(v.of) && v.of > 0 && v.of <= 1e9 ? v.of : isOne(FACTS, v.of) ? v.of as Fact : null;
      if (!isOne(FACTS, v.bar) || of === null) { tell(path, 'fact'); return null; }
      const label = say(v.label, `${path}.label`, FLOW_LIMITS.label);
      return { bar: v.bar, of, ...(label ? { label } : {}) };
    }
    if ('buttons' in v) {
      if (!Array.isArray(v.buttons)) { tell(path, 'shape'); return null; }
      const buttons = v.buttons.flatMap((b, i) => {
        const at = `${path}.buttons[${i}]`;
        if (i >= FLOW_LIMITS.buttons) { tell(at, 'many'); return []; }
        if (!isObj(b)) { tell(at, 'shape'); return []; }
        const label = say(b.label, `${at}.label`, FLOW_LIMITS.label), to = act(b.do, `${at}.do`);
        if (b.label === undefined) tell(`${at}.label`, 'empty');
        return label && to ? [{ label, do: to }] : [];
      });
      return buttons.length ? { buttons } : null;
    }
    if ('list' in v) {
      const list = pick(CARD_LISTS, v.list, path);
      if (!list) return null;
      const n = typeof v.n === 'number' && v.n >= 1 && v.n <= 5 ? Math.round(v.n) : v.n === undefined ? 3 : (tell(`${path}.n`, 'range'), 3);
      return { list, n };
    }
    tell(path, 'shape');
    return null;
  };
  const list = (key: 'cards' | 'routines', max: number): Array<[Obj, string, string]> => {
    const v = raw[key];
    if (v === undefined) return [];
    if (!Array.isArray(v)) { tell(key, 'shape'); return []; }
    const seen = new Set<string>();
    return v.flatMap((x, i): Array<[Obj, string, string]> => {
      const at = `${key}[${i}]`;
      if (!isObj(x) || typeof x.id !== 'string' || !ID.test(x.id) || x.id.length > 32) { tell(at, 'shape'); return []; }
      if (seen.has(x.id)) { tell(at, 'twice'); return []; }
      if (seen.size >= max) { tell(at, 'many'); return []; }
      seen.add(x.id);
      return [[x, at, x.id]];
    });
  };
  const cards = list('cards', FLOW_LIMITS.cards).flatMap(([x, at, id]): PackCard[] => {
    const rowsRaw = Array.isArray(x.rows) ? x.rows : [];
    const rows = rowsRaw.flatMap((r, i) => { const p = `${at}.rows[${i}]`; if (i >= FLOW_LIMITS.cardRows) { tell(p, 'many'); return []; } const y = row(r, p); return y ? [y] : []; });
    if (!rows.length) { tell(`${at}.rows`, 'empty'); return []; }
    const title = say(x.title, `${at}.title`, FLOW_LIMITS.title), tap = act(x.tap, `${at}.tap`);
    return [{ id, ...(title ? { title } : {}), rows, ...(tap ? { tap } : {}) }];
  });
  if (cards.length) out.cards = cards;

  // ── 流程 ──
  const routines = list('routines', FLOW_LIMITS.routines).flatMap(([x, at, id]): Routine[] => {
    const name = say(x.name, `${at}.name`, FLOW_LIMITS.title), { from, to } = x;
    if (x.name === undefined) tell(`${at}.name`, 'empty');
    if (typeof from !== 'string' || typeof to !== 'string' || !CLOCK.test(from) || !CLOCK.test(to) || from === to) { tell(at, 'time'); return []; }
    const steps = (Array.isArray(x.steps) ? x.steps : []).flatMap((s, i): Routine['steps'] => {
      const p = `${at}.steps[${i}]`, what = isObj(s) ? s : { do: s };
      if (i >= FLOW_LIMITS.steps) { tell(p, 'many'); return []; }
      const step = pick<Step>(STEPS, what.do, p), words = say((what as Obj).say, `${p}.say`, FLOW_LIMITS.step);
      return step ? [{ do: step, ...(words ? { say: words } : {}) }] : [];
    });
    if (!steps.length) { tell(`${at}.steps`, 'empty'); return []; }
    const done = say(x.done, `${at}.done`, FLOW_LIMITS.text);
    return name ? [{ id, name, from, to, steps, ...(done ? { done } : {}) }] : [];
  });
  if (routines.length) out.routines = routines;

  // ── 排版 ──
  const home = names('home', (v): v is string => isOne(HOME_BLOCKS, v) || (typeof v === 'string' && v.startsWith('card.') && ID.test(v.slice(5))));
  if (home) out.home = home;
  const menu = names<MenuItem>('menu', (v): v is MenuItem => isOne(MENU_ITEMS, v));
  if (menu) out.menu = menu;
  const wanted = names<MenuItem>('hide', (v): v is MenuItem => isOne(MENU_ITEMS, v)), hide = wanted?.filter((x) => { if (!MENU_KEEP.includes(x)) return true; tell(`hide.${x}`, 'keep'); return false; });
  // 明着写空的 = 一个都不收（用户把包收起来的都放回来了）；写了但都收不得，就当没写
  if (hide && (hide.length || !wanted!.length)) out.hide = hide;
  const wheel = names<FlowPage | 'assistant'>('wheel', (v): v is FlowPage | 'assistant' => v === 'assistant' || isOne(FLOW_PAGES, v), WHEEL_SIZE);
  if (wheel) out.wheel = wheel;
  // 首页和助手本来就钉在底部栏上
  const nav = names<FlowPage>('nav', (v): v is FlowPage => v !== 'dashboard' && isOne(FLOW_PAGES, v), NAV_SIZE);
  if (nav) out.nav = nav;
  const start = pick(FLOW_PAGES, raw.start, 'start');
  if (start) out.start = start;

  // ── 手感、手势 ──
  if (raw.pace !== undefined) {
    if (typeof raw.pace !== 'number' || !Number.isFinite(raw.pace)) tell('pace', 'shape');
    else { if (raw.pace < 0 || raw.pace > 2) tell('pace', 'range'); out.pace = Math.min(2, Math.max(0, raw.pace)); }
  }
  const celebrate = pick(CELEBRATE, raw.celebrate, 'celebrate'), haptics = pick(HAPTICS, raw.haptics, 'haptics'), center = act(raw.center, 'center');
  if (celebrate) out.celebrate = celebrate;
  if (haptics) out.haptics = haptics;
  if (center) out.center = center;
  if (raw.sounds !== undefined) {
    if (!isObj(raw.sounds)) tell('sounds', 'shape');
    else {
      const sounds: Partial<Record<SoundSlot, SoundFrom>> = {};
      for (const [k, v] of Object.entries(raw.sounds)) {
        if (!(SOUND_SLOTS as readonly string[]).includes(k)) { tell(`sounds.${k}`, 'unknown'); continue; }
        const from = pick(SOUND_FROM, v, `sounds.${k}`);
        if (from) sounds[k as SoundSlot] = from;
      }
      if (Object.keys(sounds).length) out.sounds = sounds;
    }
  }
  if (raw.swipe !== undefined) {
    if (!isObj(raw.swipe)) tell('swipe', 'shape');
    else {
      const left = pick<Swipe>(SWIPES, raw.swipe.left, 'swipe.left'), right = pick<Swipe>(SWIPES, raw.swipe.right, 'swipe.right');
      if (left || right) out.swipe = { ...(left ? { left } : {}), ...(right ? { right } : {}) };
    }
  }

  const KNOWN = ['home', 'menu', 'hide', 'wheel', 'nav', 'start', 'pace', 'celebrate', 'haptics', 'sounds', 'center', 'swipe', 'routines', 'cards'];
  for (const k of Object.keys(raw)) if (!KNOWN.includes(k)) tell(k.slice(0, 40), 'unknown');
  return out;
};
