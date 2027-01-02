/**
 * 主题包校验：把来路不明的 JSON 变成一份干净的 ThemePack。
 *
 * 错误（errors）= 装不上；提示（warnings）= 那一条忽略掉、其余照装。原则是「认识的才收」：
 * 每个字段都按白名单重新拼一份，原始对象不会流进后面的代码。
 */
import {
  COLOR_ROLES, DOMAINS, EXTENDS, FONT_MIME, FONT_SLOTS, IMAGE_MIME, IMAGE_SLOTS, LAYOUT_FORMS, LAYOUT_SLOTS, LIMITS, PACK_FORMAT, PALETTE_FAMILIES, PARTS, PART_PROPERTIES, REQUIRED_ROLES, RESERVED_PREFIX, SOUND_MIME, SOUND_SLOTS,
  OWN_FONTS, VOICE_ATTRS, VOICE_LIMITS,
} from './contract';
import type { ColorRole, ColorSet, ExtendsId, LayoutForm, LayoutSlot, LayoutSpec, PackColors, PackMaking, PackVoice, ThemePack } from './contract';
import { contrast, isHex } from './color';
import { darkSetOf, ownForm, resolveRoles } from './css';
import type { Roles } from './css';
import { checkPartValue } from './partValue';
import { cleanText, readFlow } from '@/flow/read';
import type { FlowWhy } from '@/flow/read';
import { placeholdersOf } from '@/i18n/format';
import { TERMS } from '@/i18n/terms';

export interface PackIssue { path: string; message: string }
export interface PackReport { pack: ThemePack | null; errors: PackIssue[]; warnings: PackIssue[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/** 用法里哪里不对，说给人听 */
// @copy
const FLOW_SAY: Record<FlowWhy, string> = {
  shape: '格式不对，已忽略', unknown: '不认识的名字，已忽略', twice: '写了两遍，只算第一次', keep: '这个入口收不起来，已忽略', range: '超出范围，已收回到边上',
  long: '太长，已截短', many: '太多，多出来的没收', empty: '缺文字，已忽略', time: '时间要写成 06:00 这样，头尾不能一样，已忽略', act: '不认识的动作，已忽略', fact: '不认识的数，这一行已忽略',
};

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const DATA_URL = /^data:([a-z0-9+.-]+\/[a-z0-9+.-]+);base64,([A-Za-z0-9+/]+={0,2})$/;
// @copy
const checkAsset = (value: unknown, mimes: string[], max: number): string | null => {
  if (typeof value !== 'string') return '要写成 data: 形式的内嵌素材';
  const head = value.slice(0, 64);
  if (/^https?:/i.test(head)) return '不能用外链，请把文件放进包里（打包脚本会自动内嵌）';
  // 大文件上不跑带回溯的正则：先切头、再单独看正文
  const comma = value.indexOf(',');
  const m = DATA_URL.exec(`${value.slice(0, comma + 1)}AAAA`);
  if (!m || comma < 0) return '不是合法的 base64 内嵌素材';
  if (!mimes.includes(m[1])) return `不支持 ${m[1]}，可用：${mimes.join('、')}`;
  const bytes = Math.floor(((value.length - comma - 1) * 3) / 4);
  if (bytes > max) return `太大（${(bytes / 1048576).toFixed(1)} MB，上限 ${(max / 1048576).toFixed(1)} MB）`;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value.slice(comma + 1))) return 'base64 内容损坏';
  if (m[1] === 'image/svg+xml') {
    let svg = '';
    try { svg = atob(value.slice(comma + 1)); } catch { return 'base64 内容损坏'; }
    if (/<script|<foreignobject|\son[a-z]+\s*=|javascript:|(?:href|src)\s*=\s*["']\s*(?:https?:)?\/\//i.test(svg)) return 'SVG 里不能有脚本或外链';
  }
  return null;
};

// @copy
export const validatePack = (raw: unknown, opts: { builtin?: boolean; messages?: Record<string, string>; /** 内置成就有哪些；不给就不查 id */ achievements?: readonly string[] } = {}): PackReport => {
  const errors: PackIssue[] = [], warnings: PackIssue[] = [];
  const err = (path: string, message: string) => { errors.push({ path, message }); };
  const warn = (path: string, message: string) => { warnings.push({ path, message }); };
  if (!isObj(raw)) return { pack: null, errors: [{ path: '', message: '不是主题包文件' }], warnings };

  if (typeof raw.format !== 'number') err('format', '缺少 format（现在是 1）');
  else if (raw.format > PACK_FORMAT) err('format', `这份包是给更新的版本做的（format ${raw.format}），请先更新 App`);
  else if (raw.format !== PACK_FORMAT) err('format', `不认识的 format：${raw.format}`);

  const text = (key: string, max: number, required: boolean): string => {
    const v = raw[key];
    if (v === undefined || v === null || v === '') { if (required) err(key, '必填'); return ''; }
    if (typeof v !== 'string') { err(key, '要写成文字'); return ''; }
    const s = cleanText(v).trim();
    if (s.length > max) { err(key, `太长（最多 ${max} 字）`); return ''; }
    if (!s && required) err(key, '必填');
    return s;
  };
  const id = text('id', 64, true);
  if (id && !ID.test(id)) err('id', '要写成「作者.包名」，只用小写字母、数字和连字符，例如 lin.paper-lantern');
  if (id && !opts.builtin && id.startsWith(RESERVED_PREFIX)) err('id', `${RESERVED_PREFIX} 开头留给官方内置包`);
  const name = text('name', 24, true), author = text('author', 40, true);
  const license = text('license', 200, true), description = text('description', 200, false);
  const version = text('version', 14, true);
  if (version && !VERSION.test(version)) err('version', '要写成 1.0.0 这样的三段数字');
  let homepage: string | undefined;
  if (raw.homepage !== undefined) {
    if (typeof raw.homepage === 'string' && /^https:\/\/[^\s"'<>]{4,200}$/.test(raw.homepage)) homepage = raw.homepage;
    else warn('homepage', '只收 https 链接，已忽略');
  }

  const objOf = (v: unknown, path: string): Obj => {
    if (v === undefined) return {};
    if (!isObj(v)) { warn(path, '格式不对，已忽略'); return {}; }
    return v;
  };
  const entries = (o: Obj) => Object.entries(o).filter(([k]) => !BAD_KEYS.has(k));

  let ext: ExtendsId = 'neutral';
  if (raw.extends !== undefined) {
    if (typeof raw.extends === 'string' && Object.keys(EXTENDS).includes(raw.extends)) ext = raw.extends as ExtendsId;
    else warn('extends', '不认识的打底皮肤，按 neutral 处理');
  }

  // ── 颜色 ──
  const readColors = (v: unknown, path: string): ColorSet | null => {
    if (!isObj(v)) { err(path, '缺少颜色'); return null; }
    const set: ColorSet = {};
    for (const [k, c] of entries(v)) {
      if (!Object.keys(COLOR_ROLES).includes(k)) { warn(`${path}.${k}`, '不认识的颜色角色，已忽略'); continue; }
      if (!isHex(c)) { err(`${path}.${k}`, '颜色要写成 #RRGGBB'); continue; }
      set[k as ColorRole] = c.toLowerCase();
    }
    // 写了但写错的上面已经单独报过，这里只说完全没写的
    const missing = REQUIRED_ROLES.filter((k) => !(k in v));
    if (missing.length) err(path, `缺少：${missing.join('、')}`);
    if (REQUIRED_ROLES.some((k) => !set[k])) return null;
    const need = (fg: string, bg: string, min: number, what: string) => {
      const c = contrast(fg, bg);
      if (c < min) err(path, `${what}看不清（对比度 ${c.toFixed(1)}，至少要 ${min}）`);
    };
    need(set.ink!, set.surface!, 4.5, '卡片上的正文');
    need(set.ink!, set.stage!, 4.5, '页面底色上的正文');
    if (set.onAccent) need(set.onAccent, set.accent!, 3, '主按钮上的字');
    if (contrast(set.accent!, set.surface!) < 3) warn(`${path}.accent`, '主色在卡片上偏淡，用它写的字会不好认');
    return set;
  };
  // 频道打底的包可以整段不写：颜色保持那套频道原来的（只想换名字、换图标的包就这样写）
  const plain = raw.colors === undefined || raw.colors === null;
  const colorsRaw = objOf(raw.colors ?? undefined, 'colors');
  const light = plain && ext !== 'neutral' ? null : readColors(colorsRaw.light, 'colors.light');
  const dark = colorsRaw.dark === undefined ? undefined : readColors(colorsRaw.dark, 'colors.dark') ?? undefined;
  const colors: PackColors | null = light && { light, ...(dark ? { dark } : {}) };

  const hexMap = <K extends string>(v: unknown, path: string, known: readonly K[]): Partial<Record<K, string>> => {
    const out: Partial<Record<K, string>> = {};
    for (const [k, c] of entries(objOf(v, path))) {
      if (!(known as readonly string[]).includes(k)) warn(`${path}.${k}`, '不认识，已忽略');
      else if (!isHex(c)) warn(`${path}.${k}`, '颜色要写成 #RRGGBB，已忽略');
      else out[k as K] = c.toLowerCase();
    }
    return out;
  };

  const num = (o: Obj, key: string, path: string, min: number, max: number, dflt: number): number => {
    const v = o[key];
    if (v === undefined) return dflt;
    if (typeof v !== 'number' || !Number.isFinite(v)) { warn(`${path}.${key}`, `要写数字，按 ${dflt} 处理`); return dflt; }
    if (v < min || v > max) warn(`${path}.${key}`, `超出范围（${min}～${max}），已收回到边上`);
    return Math.min(max, Math.max(min, v));
  };
  const shapeRaw = objOf(raw.shape, 'shape'), typeRaw = objOf(raw.type, 'type');
  let shadow: ThemePack['shape']['shadow'] = 'soft';
  if (shapeRaw.shadow !== undefined) {
    if (shapeRaw.shadow === 'none' || shapeRaw.shadow === 'soft' || shapeRaw.shadow === 'hard') shadow = shapeRaw.shadow;
    else warn('shape.shadow', '只有 none / soft / hard，按 soft 处理');
  }

  // ── 布局 ──
  const layout: LayoutSpec = {};
  for (const [slot, v] of entries(objOf(raw.layout, 'layout'))) {
    if (!Object.prototype.hasOwnProperty.call(LAYOUT_SLOTS, slot)) warn(`layout.${slot}`, '不认识的布局槽位，已忽略');
    else if (!(LAYOUT_FORMS as readonly unknown[]).includes(v)) warn(`layout.${slot}`, `只有 ${LAYOUT_FORMS.join(' / ')}，按 base 处理`);
    else if (v !== 'base') layout[slot as LayoutSlot] = v as LayoutForm;
  }

  // ── 零件 ──
  // 写死的颜色昼夜共用一份：白天挑的深色字，夜里可能就看不见了。按这个零件平时垫着的颜色两头都量一遍
  const modes: Array<[string, Roles]> = colors && !ownForm({ extends: ext })
    ? [['日间', resolveRoles(colors.light)], ['夜间', resolveRoles(darkSetOf(colors))]] : [];
  const hexOf = (v: string | undefined, r: Roles): string | null => {
    if (!v) return null;
    if (isHex(v)) return v;
    const role = /^var\(\s*--vt-([a-z0-9-]+)-hex\s*\)$/.exec(v)?.[1].replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    return role && role in r ? r[role as ColorRole] : null;
  };
  /** 字和它底下的颜色分不分得清；说不准的（渐变、频道形制）不管 */
  const faint = (part: string, decls: Record<string, string>): { prop: string; why: string } | null => {
    const back = decls['background-color'] ?? decls.background, own = PARTS[part].on;
    for (const [mode, r] of modes) {
      const bg = back === undefined ? r[own] : hexOf(back, r), ink = decls.color === undefined ? r[own === 'accent' ? 'onAccent' : 'ink'] : hexOf(decls.color, r);
      if (bg && ink && contrast(ink, bg) < 3) return { prop: decls.color === undefined ? (decls['background-color'] ? 'background-color' : 'background') : 'color', why: `${mode}看不清字（对比度 ${contrast(ink, bg).toFixed(1)}，至少要 3），已忽略` };
    }
    return null;
  };
  const parts: ThemePack['parts'] = {};
  for (const [part, decls] of entries(objOf(raw.parts, 'parts'))) {
    if (!Object.prototype.hasOwnProperty.call(PARTS, part) || !isObj(decls)) { warn(`parts.${part}`, '不认识的零件，已忽略'); continue; }
    const out: Record<string, string> = {};
    for (const [prop, value] of entries(decls)) {
      if (!(PART_PROPERTIES as readonly string[]).includes(prop)) { warn(`parts.${part}.${prop}`, '这条样式不开放，已忽略'); continue; }
      // 粗细、行内的 0 这类写成数字也认
      const text = typeof value === 'number' ? String(value) : value, why = checkPartValue(prop, text);
      if (why) warn(`parts.${part}.${prop}`, `${why}，已忽略`);
      else out[prop] = (text as string).trim();
    }
    // 去掉看不清的那一条再量一次：底色和字色可能要各去掉一个
    for (let bad = faint(part, out), i = 0; bad && i < 3; bad = faint(part, out), i++) { warn(`parts.${part}.${bad.prop}`, bad.why); delete out[bad.prop]; }
    if (Object.keys(out).length) parts[part] = out;
  }

  // ── 文案 ──
  const copyRaw = objOf(raw.copy, 'copy');
  let count = 0;
  const readCopy = (key: 'terms' | 'messages' | 'source', check: (k: string, v: string) => string | null): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [k, v] of entries(objOf(copyRaw[key], `copy.${key}`))) {
      const path = `copy.${key}.${k.slice(0, 40)}`;
      if (++count > LIMITS.copyEntries) { warn('copy', `文案太多，只收前 ${LIMITS.copyEntries} 条`); break; }
      if (typeof v !== 'string' || !v.trim()) { warn(path, '要写成文字，已忽略'); continue; }
      const s = cleanText(v);
      if (s.length > LIMITS.copyText) { warn(path, `太长（最多 ${LIMITS.copyText} 字），已忽略`); continue; }
      const why = check(k, s);
      if (why) { warn(path, `${why}，已忽略`); continue; }
      out[k] = s;
    }
    return out;
  };
  /** 占位符要一个不少：少了就会把数量、名字这些真信息弄没 */
  const samePlaceholders = (a: string, b: string): string | null => {
    const x = placeholdersOf(a), y = placeholdersOf(b);
    return x.join() === y.join() ? null : `占位符要和原文一致（${x.map((n) => `{${n}}`).join(' ') || '原文没有占位符'}）`;
  };
  /** 两个字的按钮换成一整段：撑坏版面，也可能是想夹带别的话（有些句子会写进给 AI 的上下文） */
  const tooLong = (a: string, b: string): string | null => {
    const max = Math.max(40, a.length * 5);
    return b.length > max ? `比原文长太多（这一句最多 ${max} 字）` : null;
  };
  const terms = readCopy('terms', (k, v) => (!Object.prototype.hasOwnProperty.call(TERMS, k) ? '不认识的品牌词' : v.length > 24 ? '品牌词最多 24 字' : null));
  const messages = readCopy('messages', (k, v) => {
    if (!opts.messages) return null;
    const base = Object.prototype.hasOwnProperty.call(opts.messages, k) ? opts.messages[k] : undefined;
    return base === undefined ? '不认识的文案 id' : samePlaceholders(base, v) ?? tooLong(base, v);
  });
  const source = readCopy('source', (k, v) => samePlaceholders(k, v) ?? tooLong(k, v));

  // ── 素材 ──
  const assetsRaw = objOf(raw.assets, 'assets');
  const readAssets = (key: 'images' | 'fonts' | 'sounds', slots: readonly string[], mimes: string[], max: number): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [slot, v] of entries(objOf(assetsRaw[key], `assets.${key}`))) {
      const path = `assets.${key}.${slot}`;
      if (!slots.includes(slot)) { warn(path, '不认识的素材位，已忽略'); continue; }
      // App 自带的两款字，点名就用
      if (key === 'fonts' && typeof v === 'string' && Object.keys(OWN_FONTS).includes(v)) { out[slot] = v; continue; }
      // 同一款字几个位都用：写一次，别的位写那个位的名字
      if (key === 'fonts' && typeof v === 'string' && slots.includes(v)) {
        const from = (assetsRaw.fonts as Obj)[v];
        if (v !== slot && typeof from === 'string' && !slots.includes(from)) out[slot] = v; else warn(path, '指向的那个字体位没有字体，已忽略');
        continue;
      }
      // 内置包的素材随安装包走，允许站内路径
      if (opts.builtin && typeof v === 'string' && /^\/[a-z0-9/_.-]+$/i.test(v)) { out[slot] = v; continue; }
      const why = checkAsset(v, mimes, max);
      if (why) err(path, why); else out[slot] = v as string;
    }
    return out;
  };
  const assets: ThemePack['assets'] = {
    images: readAssets('images', IMAGE_SLOTS, IMAGE_MIME, LIMITS.image),
    fonts: readAssets('fonts', FONT_SLOTS, FONT_MIME, LIMITS.font),
    sounds: readAssets('sounds', SOUND_SLOTS, SOUND_MIME, LIMITS.sound),
  };

  // ── 做法 ──
  let making: PackMaking | undefined;
  if (raw.making !== undefined) {
    const m = objOf(raw.making, 'making');
    const said = (Array.isArray(m.said) ? m.said : []).filter((x): x is string => typeof x === 'string').map((x) => cleanText(x).trim().slice(0, LIMITS.makingText)).filter(Boolean).slice(0, LIMITS.makingSaid);
    const from = typeof m.from === 'string' ? cleanText(m.from).trim().slice(0, 80) : '';
    if (said.length || from) making = { ...(from ? { from } : {}), said };
  }

  // ── 用法 ──
  const flow = readFlow(raw.flow, (path, why) => warn(path ? `flow.${path}` : 'flow', FLOW_SAY[why]));
  for (const x of flow.home ?? []) if (x.startsWith('card.') && !flow.cards?.some((c) => c.id === x.slice(5))) warn('flow.home', `没有 ${x} 这张卡，那一格会空着`);

  // ── 一整套说法 ──
  const voice: PackVoice = {};
  if (raw.voice !== undefined) {
    const v = objOf(raw.voice, 'voice');
    const word = (x: unknown, path: string, max: number): string | undefined => {
      if (x === undefined) return undefined;
      const s = typeof x === 'string' ? cleanText(x).trim() : '';
      if (!s) { warn(path, '要写成文字，已忽略'); return undefined; }
      if (Array.from(s).length > max) { warn(path, `太长（最多 ${max} 字），已忽略`); return undefined; }
      return s;
    };
    const attributes: NonNullable<PackVoice['attributes']> = {}, levels: NonNullable<PackVoice['levels']> = {}, achievements: NonNullable<PackVoice['achievements']> = {};
    for (const [k, x] of entries(objOf(v.attributes, 'voice.attributes'))) {
      const id2 = VOICE_ATTRS.find((a) => a === k), s = id2 && word(x, `voice.attributes.${k}`, VOICE_LIMITS.attribute);
      if (!id2) warn(`voice.attributes.${k}`, `只有 ${VOICE_ATTRS.join('、')}，已忽略`); else if (s) attributes[id2] = s;
    }
    for (const [k, x] of entries(objOf(v.levels, 'voice.levels'))) {
      const id2 = VOICE_ATTRS.find((a) => a === k), at = `voice.levels.${k}`;
      if (!id2 || !Array.isArray(x)) { warn(at, '不认识或格式不对，已忽略'); continue; }
      const list = x.slice(0, VOICE_LIMITS.levels).map((y, i) => word(y, `${at}[${i}]`, VOICE_LIMITS.level) ?? '');
      // 中间缺一级：后面的就对不上号了，从那里截断
      const cut = list.indexOf('');
      const good = cut < 0 ? list : list.slice(0, cut);
      if (good.length) levels[id2] = good;
    }
    for (const [k, x] of entries(objOf(v.achievements, 'voice.achievements'))) {
      const at = `voice.achievements.${k.slice(0, 40)}`;
      if (opts.achievements && !opts.achievements.includes(k)) { warn(at, '没有这个成就，已忽略'); continue; }
      const o = objOf(x, at), title = word(o.title, `${at}.title`, VOICE_LIMITS.achievementTitle), body = word(o.text, `${at}.text`, VOICE_LIMITS.achievementText);
      if (title || body) achievements[k] = { ...(title ? { title } : {}), ...(body ? { text: body } : {}) };
    }
    if (Object.keys(attributes).length) voice.attributes = attributes;
    if (Object.keys(levels).length) voice.levels = levels;
    if (Object.keys(achievements).length) voice.achievements = achievements;
    if (v.persona !== undefined) {
      const o = objOf(v.persona, 'voice.persona'), who = word(o.name, 'voice.persona.name', VOICE_LIMITS.personaName), body = word(o.text, 'voice.persona.text', VOICE_LIMITS.personaText);
      const hello = (Array.isArray(o.hello) ? o.hello : []).slice(0, VOICE_LIMITS.hello).flatMap((y, i) => word(y, `voice.persona.hello[${i}]`, VOICE_LIMITS.helloText) ?? []);
      if (who && body) voice.persona = { name: who, text: body, ...(hello.length ? { hello } : {}) };
      else warn('voice.persona', '名字和设定都要写，已忽略');
    }
    for (const k of Object.keys(v)) if (!['attributes', 'levels', 'achievements', 'persona'].includes(k)) warn(`voice.${k.slice(0, 40)}`, '不认识的字段，已忽略');
  }

  const KNOWN = ['$schema', 'format', 'id', 'name', 'version', 'author', 'license', 'description', 'homepage', 'extends', 'colors', 'palette', 'domains', 'shape', 'type', 'layout', 'parts', 'copy', 'assets', 'making', 'flow', 'voice'];
  for (const k of Object.keys(raw)) if (!KNOWN.includes(k)) warn(k.slice(0, 40), '不认识的字段，已忽略');

  if (errors.length) return { pack: null, errors, warnings };
  return {
    errors, warnings,
    pack: {
      format: 1, id, name, version, author, license, description, homepage, extends: ext,
      colors,
      palette: hexMap(raw.palette, 'palette', Object.keys(PALETTE_FAMILIES) as (keyof typeof PALETTE_FAMILIES)[]),
      domains: hexMap(raw.domains, 'domains', DOMAINS),
      shape: { radius: num(shapeRaw, 'radius', 'shape', 0, 28, 12), shadow, ...(shapeRaw.pill === 'square' ? { pill: 'square' as const } : {}) },
      type: {
        displayWeight: Math.round(num(typeRaw, 'displayWeight', 'type', 400, 900, 900) / 100) * 100,
        displayItalic: typeRaw.displayItalic === true,
        displayTracking: num(typeRaw, 'displayTracking', 'type', -0.06, 0.12, 0),
        displayScale: num(typeRaw, 'displayScale', 'type', 0.8, 1.35, 1),
        ...(typeRaw.noFakeBold === true ? { noFakeBold: true } : {}),
      },
      layout, parts,
      copy: { terms, messages, source }, assets,
      ...(making ? { making } : {}),
      ...(Object.keys(flow).length ? { flow } : {}),
      ...(Object.keys(voice).length ? { voice } : {}),
    },
  };
};

/** 从文件文字读：大小、JSON、字段一路查下来 @copy */
export const parsePack = (textBody: string, opts: { messages?: Record<string, string>; achievements?: readonly string[] } = {}): PackReport => {
  if (textBody.length > LIMITS.total) return { pack: null, errors: [{ path: '', message: `文件太大（上限 ${LIMITS.total / 1048576} MB）` }], warnings: [] };
  let raw: unknown;
  try { raw = JSON.parse(textBody.replace(/^\uFEFF/, '')); }
  catch { return { pack: null, errors: [{ path: '', message: '不是合法的 JSON 文件' }], warnings: [] }; }
  return validatePack(raw, opts);
};
