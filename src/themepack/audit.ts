/**
 * 现在屏幕上的字看不看得清：在真的页面里量一遍。
 *
 * 两处用：电脑上的 `npm run theme:look`（手里有整张截图，底色按像素量，见 scripts/themeLook.ts），
 * 手机里试穿时（没有截图，底色只认纯色；压在渐变、图、伪元素上的说不准，跳过不报）。
 * 只看用户真的看得见、又要读的字（加上按键里的单色图标）：装饰大字（aria-hidden）、按不动的灰按钮、盖在别的层底下的都不算。
 */
import { contrast, toHex } from './color';
import type { RGB } from './color';

export interface TextSpot {
  text: string;
  /** 在哪：最近几层的标签和类名，同一处两次量出来的写法一样，拿来比「换包之前就这样」 */
  where: string;
  x: number; y: number; w: number; h: number;
  ink: RGB;
  /** 整串祖先的不透明度乘起来 */
  alpha: number;
  size: number;
  large: boolean;
  /** 照着网页结构找到的底色；压在图、渐变上的找不准，给 null */
  back: RGB | null;
  /** 字后面垫的那圈影子 / 描边的颜色（有就按它和底色里清楚的那个算） */
  halo: RGB | null;
}
export type FlawKind = 'faint' | 'cut' | 'out';
export interface Flaw { kind: FlawKind; text: string; where: string; /** faint：量出来几比一 */ ratio?: number; need?: number; ink?: string; back?: string }

const RGB = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/;
const read = (css: string): { c: RGB; a: number } | null => {
  const m = RGB.exec(css);
  if (!m) return null;
  return { c: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]) };
};
const over = (top: RGB, a: number, under: RGB): RGB => [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)) as RGB;

const nameOf = (el: Element): string => {
  const cls = typeof el.className === 'string' ? el.className.split(/\s+/).filter((c) => c && !/[[\]:/.]/.test(c)).slice(0, 2).join('.') : '';
  return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
};
const pathOf = (el: Element): string => {
  const out: string[] = [];
  for (let e: Element | null = el; e && e !== document.body && out.length < 4; e = e.parentElement) out.unshift(nameOf(e));
  return out.join(' > ');
};

/** 这一层自己铺没铺东西：纯色给颜色，铺了图或渐变给 'art'，什么都没铺给 null */
const fillOf = (el: Element, pseudo?: '::before' | '::after'): { c: RGB; a: number } | 'art' | null => {
  const s = getComputedStyle(el, pseudo);
  if (pseudo && (s.content === 'none' || s.content === 'normal' || s.position === 'static')) return null;
  if (s.backgroundImage !== 'none' || (pseudo && s.maskImage && s.maskImage !== 'none')) return 'art';
  const bg = read(s.backgroundColor);
  // 伪元素垫的板子多半是斜的、只垫一截，按像素才说得准
  return bg && bg.a > 0.02 ? (pseudo ? 'art' : bg) : null;
};
/** 从字往下一层层看，直到一层不透明的 */
const backOf = (el: Element, x: number, y: number): RGB | null => {
  const stack = document.elementsFromPoint(x, y), from = stack.findIndex((e) => e === el || el.contains(e) || e.contains(el));
  if (from < 0) return null;
  const veils: Array<{ c: RGB; a: number }> = [];
  for (const e of stack.slice(from)) {
    if (/^(img|canvas|video|svg|path|image)$/i.test(e.tagName)) return null;
    for (const p of ['::after', '::before'] as const) if (fillOf(e, p)) return null;
    const f = fillOf(e);
    if (f === 'art') return null;
    if (!f) continue;
    if (f.a < 0.98) { veils.push(f); continue; }
    return veils.reduceRight((under, v) => over(v.c, v.a, under), f.c);
  }
  return null;
};

const haloOf = (s: CSSStyleDeclaration): RGB | null => {
  const stroke = parseFloat(s.webkitTextStrokeWidth || '0') > 0.6 ? read(s.webkitTextStrokeColor) : null;
  if (stroke && stroke.a > 0.5) return stroke.c;
  const shade = s.textShadow && s.textShadow !== 'none' ? read(s.textShadow) : null;
  return shade && shade.a > 0.45 ? shade.c : null;
};

const shown = (el: Element): { alpha: number } | null => {
  let alpha = 1;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden' || (e as HTMLElement).inert) return null;
    alpha *= Number(s.opacity);
    if (alpha < 0.12) return null;
  }
  return { alpha };
};
const scrolls = (el: Element): boolean => {
  for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if ((o === 'auto' || o === 'scroll') && e.scrollWidth > e.clientWidth + 1) return true; }
  return false;
};
/** 位置是给「要点的、当标题的」字留的：换了长词放不下，才算毛病。用户自己写的长标题本来就该省略 */
const LABEL = '[role="tab"],[data-vt="nav-item"],[data-vt="title"],button,h1,h2';

/** 一个图标是什么颜色：只认单色的，彩色的画各处深浅不一，说不准 */
const inkOfIcon = (svg: SVGElement): { c: RGB; a: number } | null => {
  let one: { c: RGB; a: number } | null = null;
  for (const e of svg.querySelectorAll('path,circle,rect,ellipse,line,polyline,polygon,use')) {
    if (e.closest('defs,clipPath,mask,symbol')) continue;
    const s = getComputedStyle(e);
    for (const v of [s.fill, s.stroke]) {
      const c = v === 'none' ? null : read(v);
      if (!c || c.a < 0.12) continue;
      if (one && toHex(one.c) !== toHex(c.c)) return null;
      one ??= c;
    }
  }
  return one;
};

/** 屏幕上能读到的每一行字，和不用看颜色就知道的毛病（放不下、戳出屏幕）。skip = 用户自己的字（示例数据），只量颜色 */
export const readPage = (skip: (text: string) => boolean = () => false): { spots: TextSpot[]; flaws: Flaw[] } => {
  const spots: TextSpot[] = [], flaws: Flaw[] = [], W = window.innerWidth, H = window.innerHeight;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), box = document.createRange(), told = new Set<string>();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim(), el = n.parentElement;
    if (!text || !el || el.closest('[aria-hidden="true"],.sr-only,script,style,noscript,:disabled,[aria-disabled="true"]')) continue;
    const s = getComputedStyle(el), ink = read(s.webkitTextFillColor || s.color) ?? read(s.color);
    // 透明的字：拿底图当字色的那种大字，量不了
    if (!ink || ink.a < 0.12) continue;
    box.selectNodeContents(n);
    const r = [...box.getClientRects()].find((q) => q.width > 3 && q.height > 5 && q.bottom > 0 && q.top < H && q.right > 0 && q.left < W);
    if (!r) continue;
    const seen = shown(el);
    if (!seen) continue;
    const x = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(H - 1, Math.max(0, r.top + r.height / 2)), hit = document.elementFromPoint(x, y);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) continue;
    const size = parseFloat(s.fontSize), where = pathOf(el), key = `${where}|${text}`;
    if (told.has(key)) continue;
    told.add(key);
    spots.push({
      text: text.slice(0, 40), where, x: r.left, y: r.top, w: r.width, h: r.height, ink: ink.c, alpha: ink.a * seen.alpha,
      size, large: size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700), back: backOf(el, x, y), halo: haloOf(s),
    });
    if (skip(text)) continue;
    const label = el.closest<HTMLElement>(LABEL);
    if (label && s.whiteSpace.startsWith('nowrap') && /hidden|clip/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2) flaws.push({ kind: 'cut', text: text.slice(0, 40), where });
    else if ((r.right > W + 2 || r.left < -2) && !scrolls(el)) flaws.push({ kind: 'out', text: text.slice(0, 40), where });
  }
  // 按键里的图标：和大字一样要 3:1
  for (const svg of document.querySelectorAll<SVGElement>('button svg, a svg, [role="menuitem"] svg, [role="tab"] svg')) {
    const r = svg.getBoundingClientRect(), key = svg.closest<HTMLElement>('button,a,[role="menuitem"],[role="tab"]')!;
    if (r.width < 11 || r.width > 52 || r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W || svg.parentElement?.closest('svg') || key.closest('[aria-hidden="true"],:disabled,[aria-disabled="true"]')) continue;
    const ink = inkOfIcon(svg), seen = ink && shown(svg), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (!ink || !seen || x < 0 || y < 0 || x >= W || y >= H) continue;
    const hit = document.elementFromPoint(x, y);
    // 转盘那种整块不接点击的，点到的是它后面的遮罩；别的情况点不到就是被盖住了
    if (hit && !key.contains(hit) && !hit.contains(key) && getComputedStyle(key).pointerEvents !== 'none') continue;
    const where = pathOf(svg), name = (key.getAttribute('aria-label') ?? key.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 16), id = `${where}|图标|${name}`;
    if (told.has(id)) continue;
    told.add(id);
    spots.push({ text: `图标：${name || '没写名字'}`, where, x: r.left, y: r.top, w: r.width, h: r.height, ink: ink.c, alpha: ink.a * seen.alpha, size: r.width, large: true, back: backOf(svg, x, y), halo: null });
  }
  return { spots, flaws };
};

/** 大字 3、小字 4.5（通行的标准）；低于三分之二就是真的难认 */
export const needOf = (spot: Pick<TextSpot, 'large'>): number => (spot.large ? 3 : 4.5);
/** 一行字和它的底色分不分得清；看得清就给 null。back 不给 = 用结构里找到的那个 */
export const judge = (spot: TextSpot, back: RGB | null = spot.back): Flaw | null => {
  if (!back) return null;
  const ink = over(spot.ink, Math.min(1, spot.alpha), back), need = needOf(spot);
  const ratio = Math.max(contrast(toHex(ink), toHex(back)), spot.halo ? contrast(toHex(ink), toHex(spot.halo)) * 0.8 : 0);
  return ratio >= need * 0.67 ? null : { kind: 'faint', text: spot.text, where: spot.where, ratio: Math.round(ratio * 10) / 10, need, ink: toHex(ink), back: toHex(back) };
};
/** 手机里试穿时用：不拍照，只报说得准的 */
export const auditPage = (skip?: (text: string) => boolean): Flaw[] => {
  const { spots, flaws } = readPage(skip);
  return [...spots.map((s) => judge(s)).filter((f): f is Flaw => !!f), ...flaws];
};
