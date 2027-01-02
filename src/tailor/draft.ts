/**
 * 换装任务的纯计算那一半：给模型看的一份怎么瘦身、它回的话怎么读、改动怎么并进去。不碰仓、不发请求。
 *
 * 模型每次只回「要改的地方」，不回整份包：一份包几十 KB，来回抄一遍又慢又贵，还容易抄丢东西。
 */
import { FONT_SLOTS, IMAGE_SLOTS, OWN_FONTS, RESERVED_PREFIX } from '@/themepack/contract';
import type { ExtendsId, ThemePack } from '@/themepack/contract';
import { tryExtractJSON } from '@/utils/aiJson';

export type Raw = Record<string, unknown>;
export interface Ask { q: string; options: string[] }
export interface Reply {
  /** 给用户看的一句话 */
  say: string;
  ask: Ask | null;
  change: Raw;
  /** 它自己画的：素材位 → 整段 SVG */
  draw: Record<string, string>;
}

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const line = (v: unknown, max: number): string => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);

/** 一层层并：对象往里并，写 null 是去掉，别的直接换。最多六层，再深的不是主题包里的东西 */
export const merge = (base: Raw, change: Raw, depth = 0): Raw => {
  const out: Raw = { ...base };
  for (const [k, v] of Object.entries(change)) {
    if (BAD.has(k)) continue;
    if (v === null) delete out[k];
    else if (isObj(v) && depth < 6) out[k] = merge(isObj(out[k]) ? out[k] as Raw : {}, v, depth + 1);
    else out[k] = v;
  }
  return out;
};

const SVG = /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i;
/** 整段 SVG → 内嵌素材 */
export const svgUrl = (svg: string): string => {
  const bytes = new TextEncoder().encode(svg.trim());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
};
const svgOf = (url: string): string | null => {
  if (!url.startsWith('data:image/svg+xml;base64,')) return null;
  try { return new TextDecoder().decode(Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))); } catch { return null; }
};

/** 字体只认自带那两款的名字：别的字要带文件，它给不出来 */
const fontName = (v: unknown): v is string => typeof v === 'string' && Object.keys(OWN_FONTS).includes(v);
/** 给模型看的图标原文加起来最多这么长：再多就只说「有」 */
const DRAWN_ROOM = 6000;
/** 瘦身：图、字体、音效的内容不带，只说有没有；它自己画过的小图标带上原文，才改得动。按原句改的词一多也只带前几十条 */
export const slim = (raw: Raw): Raw => {
  const { assets, making: _making, $schema: _schema, ...rest } = raw;
  void _making; void _schema;
  const kinds = isObj(assets) ? assets : {}, out: Raw = {};
  let room = DRAWN_ROOM;
  for (const [kind, slots] of Object.entries(kinds)) {
    if (!isObj(slots)) continue;
    out[kind] = Object.fromEntries(Object.entries(slots).map(([slot, v]) => {
      if (kind === 'fonts' && fontName(v)) return [slot, v];
      const svg = kind === 'images' && typeof v === 'string' ? svgOf(v) : null;
      if (!svg || svg.length > 900 || svg.length > room) return [slot, '（有）'];
      room -= svg.length;
      return [slot, svg];
    }));
  }
  const copy = isObj(rest.copy) ? { ...rest.copy } : undefined;
  if (copy && isObj(copy.source) && Object.keys(copy.source).length > 40) copy.source = Object.fromEntries(Object.entries(copy.source).slice(0, 40));
  return { ...rest, ...(copy ? { copy } : {}), ...(Object.keys(out).length ? { assets: out } : {}) };
};

const NS = 'svg-ns', SVG_NS = 'http://www.w3.org/2000/svg';
/** 命名空间换回来；没写的补上，不然当图片用的时候画不出来 */
const withNs = (svg: string): string => {
  const s = svg.split(NS).join(SVG_NS);
  return s.includes('xmlns=') ? s : s.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`);
};

/** 读它回的那个 JSON；读不出来给 null */
export const readReply = (text: string): Reply | null => {
  // 命名空间里有两条斜杠：JSON 写坏了要修的时候，修补器会把它当注释砍掉，先换成记号
  const o = tryExtractJSON(text.replace(/https?:\/\/www\.w3\.org\/2000\/svg/g, NS));
  if (!o) return null;
  const change = isObj(o.change) ? o.change : null;
  const a = isObj(o.ask) ? o.ask : null, q = line(a?.q, 80);
  const options = (Array.isArray(a?.options) ? a!.options as unknown[] : []).map((x) => line(x, 20)).filter(Boolean).slice(0, 4);
  const draw: Record<string, string> = {};
  const take = (from: unknown) => { if (isObj(from)) for (const [slot, v] of Object.entries(from)) if (typeof v === 'string' && SVG.test(v) && IMAGE_SLOTS.includes(slot)) draw[slot] = withNs(v); };
  take(o.draw);
  // 有的模型会把图直接写进 assets 里：认得出来的照收，认不出来的（文件名、链接）丢掉，别把原来的图冲了
  if (change && isObj(change.assets)) { take(change.assets.images); take(change.assets); }
  // 也有写进 change.draw 里的
  if (change) take(change.draw);
  if (!change && !q && !Object.keys(draw).length) return null;
  const { assets, fonts: named, making: _m, id: _i, format: _f, version: _v, draw: _d, say: _s, ask: _a, ...rest } = change ?? {};
  void _m; void _i; void _f; void _v; void _d; void _s; void _a;
  // 去掉某张图写的是 null：这一种留着
  const gone = isObj(assets) && isObj(assets.images) ? Object.fromEntries(Object.entries(assets.images).filter(([, v]) => v === null)) : {};
  const fontsRaw = { ...(isObj(assets) && isObj(assets.fonts) ? assets.fonts : {}), ...(isObj(named) ? named : {}) };
  const fonts = Object.fromEntries(Object.entries(fontsRaw).filter(([slot, v]) => (FONT_SLOTS as readonly string[]).includes(slot) && (v === null || fontName(v))));
  const kinds = { ...(Object.keys(gone).length ? { images: gone } : {}), ...(Object.keys(fonts).length ? { fonts } : {}) };
  return { say: line(o.say, 80), ask: q ? { q, options } : null, change: Object.keys(kinds).length ? { ...rest, assets: kinds } : rest, draw };
};

/** 把这一稿并进去 */
export const applyReply = (raw: Raw, reply: Reply): Raw => {
  const next = merge(raw, reply.change);
  if (!Object.keys(reply.draw).length) return next;
  return merge(next, { assets: { images: Object.fromEntries(Object.entries(reply.draw).map(([slot, svg]) => [slot, svgUrl(svg)])) } });
};

/** 1.0.3 → 1.0.4 */
export const bump = (v: unknown): string => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(typeof v === 'string' ? v : '');
  return m ? `${m[1]}.${m[2]}.${Number(m[3]) + 1}` : '1.0.0';
};

/** 自己做的包的 id：原来是别人的、官方的，改成自己名下的；自己的接着用 */
export const ownId = (id: string, seed: string): string => {
  if (id.startsWith('my.')) return id;
  const tail = (id.startsWith(RESERVED_PREFIX) ? id.slice(RESERVED_PREFIX.length) : id.split('.').slice(1).join('-')) || 'look';
  return `my.${tail}-${seed}`.slice(0, 64);
};

/** 从哪儿改起：穿着包就从那份改；没穿就照现在的主题色打底；说了新做就从干净的开始 */
export const startFrom = (from: { pack: ThemePack | null; base: ExtendsId; accent: string; author: string; fresh: boolean; seed: string }): { raw: Raw; origin: string } => {
  const { pack, base, accent, author, fresh, seed } = from;
  if (pack && !fresh) {
    const { making, ...rest } = pack;
    const mine = pack.id.startsWith('my.');
    return {
      raw: { ...rest, id: ownId(pack.id, seed), ...(mine && making ? { making } : {}) } as unknown as Raw,
      origin: mine ? making?.from ?? '' : `${pack.name}（${pack.author}）`,
    };
  }
  const ext: ExtendsId = fresh ? 'neutral' : base;
  return {
    raw: {
      format: 1, id: `my.look-${seed}`, name: '新的一身', version: '1.0.0', author, license: '自己做的，没有用别人的素材', description: '', extends: ext,
      // 频道打底可以不写颜色；干净的那套必须有，先给一份能看的
      ...(ext === 'neutral' ? { colors: { light: { stage: '#f4f4f2', surface: '#ffffff', ink: '#1b1c1f', accent } } } : {}),
    },
    origin: '',
  };
};
