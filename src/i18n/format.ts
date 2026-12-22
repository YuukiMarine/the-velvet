/**
 * 文案格式：`{name}` 填值，`{n, plural, one{# record} other{# records}}` 按数量选词，`{@app.name}` 引用品牌词。
 * 只实现用得到的这一小块 ICU 语法，不引库。
 */
export type CopyParams = Record<string, string | number>;

const pluralRules = new Map<string, Intl.PluralRules>();
const pluralOf = (locale: string, n: number): string => {
  let r = pluralRules.get(locale);
  if (!r) { r = new Intl.PluralRules(locale); pluralRules.set(locale, r); }
  return r.select(n);
};

/** 从 open 处的 { 找到配对的 }，找不到返回 -1 */
const closeOf = (s: string, open: number): number => {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
};

export const formatCopy = (
  template: string,
  params: CopyParams = {},
  opts: { locale?: string; term?: (id: string) => string | undefined } = {},
): string => {
  let out = '';
  for (let i = 0; i < template.length; i++) {
    if (template[i] !== '{') { out += template[i]; continue; }
    const end = closeOf(template, i);
    if (end < 0) return out + template.slice(i);
    const body = template.slice(i + 1, end);
    i = end;
    if (body.startsWith('@')) { out += opts.term?.(body.slice(1)) ?? `{${body}}`; continue; }
    const comma = body.indexOf(',');
    if (comma < 0) { const v = params[body.trim()]; out += v === undefined ? `{${body}}` : String(v); continue; }
    const n = Number(params[body.slice(0, comma).trim()]);
    const rest = body.slice(comma + 1).trim();
    if (!rest.startsWith('plural')) { out += `{${body}}`; continue; }
    const cases = new Map<string, string>();
    for (let j = rest.indexOf(',') + 1; j < rest.length; j++) {
      const open = rest.indexOf('{', j);
      if (open < 0) break;
      const close = closeOf(rest, open);
      if (close < 0) break;
      cases.set(rest.slice(j, open).trim(), rest.slice(open + 1, close));
      j = close;
    }
    const picked = cases.get(`=${n}`) ?? cases.get(pluralOf(opts.locale ?? 'zh-CN', n)) ?? cases.get('other') ?? '';
    out += formatCopy(picked.replace(/#/g, String(n)), params, opts);
  }
  return out;
};

/** 模板里要填的占位符名字，去重排好序（品牌词引用不算；plural 只算它数的那个量） */
export const placeholdersOf = (template: string): string[] => {
  const found = new Set<string>();
  for (let i = 0; i < template.length; i++) {
    if (template[i] !== '{') continue;
    const end = closeOf(template, i);
    if (end < 0) break;
    const body = template.slice(i + 1, end);
    if (!body.startsWith('@')) found.add(body.split(',')[0].trim());
    i = end;
  }
  return [...found].sort();
};
