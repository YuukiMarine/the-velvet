/**
 * 主题包拍照：把包装进真的 App，填上示例数据，每一页拍一张，顺便量一遍字看不看得清。给 Agent（和懒得一页页点的人）看的。
 *
 *   npm run theme:look -- 我的包                      文件夹，或打好的 .velvet-theme.json
 *   npm run theme:look -- 我的包 --only home,menu     只拍这几页（名字见下面 STOPS）
 *   npm run theme:look -- 我的包 --day                 只拍白天（--night 只拍夜里）
 *   npm run theme:look -- 我的包 --size 360x640        换一种屏幕，默认 390x844
 *   npm run theme:look -- 我的包 --out 文件夹          默认放在 theme-look/<包的 id>/
 *   npm run theme:look -- 我的包 --url http://localhost:5173/   改一点看一眼的时候用：npm run dev 开着别关，省掉每次十几秒的编译
 *
 * 先看 all*.jpg（拼在一起的小图），再看有问题那几页的大图。report.json 里是每一处的字、颜色、对比度、在哪。
 * 同样的页不装包也量一遍：App 本来就这样的不算在包头上，只在最后提一句有几处。
 *
 * 要用到 Playwright（只装在本机，不写进 package.json）：npm i --no-save playwright && npx playwright install chromium
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { EXTENDS } from '../src/themepack/contract';
import { validatePack } from '../src/themepack/validate';
import { zhCN } from '../src/i18n/zh-CN';
import { readPackFolder } from './packFolder';
import type { Flaw } from '../src/themepack/audit';
import type { ThemePack } from '../src/themepack/contract';

// Playwright 不在依赖里，这里只写用到的那几样
interface Spot { click: (o?: object) => Promise<void>; first: () => Spot; count: () => Promise<number> }
interface Page {
  goto: (url: string, o?: object) => Promise<unknown>; evaluate: <T>(fn: string) => Promise<T>; waitForTimeout: (ms: number) => Promise<void>; waitForSelector: (s: string, o?: object) => Promise<unknown>;
  screenshot: (o: object) => Promise<Buffer>; locator: (s: string) => Spot; keyboard: { press: (k: string) => Promise<void> }; on: (e: string, fn: (x: Error) => void) => void; setContent: (html: string) => Promise<void>; setViewportSize: (s: object) => Promise<void>;
  route: (m: (u: URL) => boolean, fn: (r: { abort: () => Promise<void> }) => void) => Promise<void>; addInitScript: (s: string) => Promise<void>;
}
interface Browser { newContext: (o: object) => Promise<{ newPage: () => Promise<Page>; close: () => Promise<void> }>; close: () => Promise<void> }

const args = process.argv.slice(2).filter((a) => a !== '--');
const flag = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const has = (name: string): boolean => args.includes(name);
const fail = (...lines: string[]): never => { console.error(lines.map((l) => `✗ ${l}`).join('\n')); process.exit(1); };
const src = args.find((a, i) => !a.startsWith('--') && !['--only', '--size', '--out', '--url'].includes(args[i - 1]));
if (!src) { console.log('用法：npm run theme:look -- <文件夹或 .velvet-theme.json> [--only home,menu] [--day | --night] [--size 390x844] [--out 文件夹] [--url 开着的开发服务器]'); process.exit(1); }

/** 一页怎么走到、叫什么。act 在页面里跑，S = store */
interface Stop { id: string; name: string; page?: string; act?: string; tap?: string; hold?: string; wait?: number; /** 演完自己就收的：到点就拍，不等它停 */ now?: boolean }
const STOPS: Stop[] = [
  { id: 'home', name: '首页', page: 'dashboard' },
  { id: 'home-low', name: '首页往下', page: 'dashboard', act: `[...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.getBoundingClientRect().width > innerWidth * 0.8).forEach((e) => e.scrollTo(0, 700)); scrollTo(0, 700)` },
  { id: 'records', name: '记录', page: 'activities' },
  { id: 'todos', name: '任务', page: 'todos' },
  { id: 'dialog', name: '添加任务的弹窗', page: 'todos', tap: '[data-coach="add"] button', wait: 900 },
  { id: 'bonds', name: '羁绊', page: 'cooperation' },
  { id: 'menu', name: '菜单', page: 'menu' },
  { id: 'wheel', name: '按住中间键的转盘', page: 'dashboard', hold: '[data-coach="nav-center"]' },
  // 直接打开：有的包把中间那个键换成了别的用处
  { id: 'assistant', name: '助手', page: 'dashboard', act: `const { useNavigatorStore: N } = await load('/src/store/navigator.ts'); N.getState().open()`, wait: 1400 },
  { id: 'stats', name: '统计', page: 'statistics' },
  { id: 'awards', name: '成就', page: 'achievements' },
  { id: 'tarot', name: '占卜', page: 'astrology' },
  { id: 'ledger', name: '记账', page: 'ledger' },
  { id: 'trial', name: '试炼', page: 'trial' },
  { id: 'battle', name: '战场', page: 'battle', wait: 1500 },
  { id: 'settings', name: '设置', page: 'settings' },
  { id: 'level', name: '升级', page: 'dashboard', act: `S.setState({ levelUpNotification: { id: 'guts', displayName: '胆量', level: 4 } })`, wait: 1300, now: true },
];
const only = flag('--only')?.split(',').map((s) => s.trim());
const unknown = only?.filter((s) => !STOPS.some((x) => x.id === s)) ?? [];
if (unknown.length) fail(`没有这几页：${unknown.join('、')}`, `能拍的：${STOPS.map((s) => `${s.id}（${s.name}）`).join('、')}`);
const stops = STOPS.filter((s) => !only || only.includes(s.id));
const [width, height] = (flag('--size') ?? '390x844').split('x').map(Number);
if (!(width >= 280 && height >= 400)) fail('--size 写成 390x844 这样');
type Mode = 'day' | 'night';
/** 拍到的：每页有什么毛病、存成了哪张 */
type Taken = Record<Mode, Array<{ flaws: Flaw[]; file: string }>>;
const modes: Mode[] = has('--day') ? ['day'] : has('--night') ? ['night'] : ['day', 'night'];

// ── 读包、校验 ──
const readPack = (path: string): ThemePack => {
  if (!existsSync(path)) fail(`没有 ${path}`);
  let raw: unknown;
  if (statSync(path).isDirectory()) { const f = readPackFolder(path); if (f.errors.length) fail(...f.errors); raw = f.raw; }
  else try { raw = JSON.parse(readFileSync(path, 'utf8')); } catch { fail(`${path} 不是合法的 JSON`); }
  // 看照片不管是不是内置的：官方的示例也能拍
  const report = validatePack(raw, { messages: zhCN, builtin: true });
  for (const w of report.warnings) console.log(`! ${w.path ? `${w.path}：` : ''}${w.message}`);
  if (!report.pack) fail('装不上：', ...report.errors.map((e) => `${e.path ? `${e.path}：` : ''}${e.message}`));
  return report.pack!;
};
const pack = readPack(src!), out = flag('--out') ?? join('theme-look', pack.id);

const findPlaywright = (): { launch: (o?: object) => Promise<Browser> } => {
  const need = createRequire(import.meta.url);
  for (const name of ['playwright', 'playwright-core', '@playwright/test']) try { return (need(name) as { chromium: { launch: () => Promise<Browser> } }).chromium; } catch { /* 换下一个名字 */ }
  return fail('拍照要用 Playwright，先装一次（不会写进 package.json）：', 'npm i --no-save playwright', 'npx playwright install chromium');
};

/** 不装包的那一份只和 App 自己有关：源码没动过就不重拍，省一半时间。不在 git 里、或者改过源码，就老实重拍 */
const PLAIN_DIR = 'node_modules/.vite-look';
const plainKey = (): string | null => {
  try {
    const git = (cmd: string): string => execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return git('status --porcelain -- src scripts/look scripts/themeLook.ts index.html') ? null : join(PLAIN_DIR, `plain-${git('rev-parse --short HEAD')}-${pack.extends}-${modes.join('')}-${width}x${height}-${stops.map((s) => s.id).join('.')}.json`);
  } catch { return null; }
};

interface Shot { id: string; name: string; mode: Mode; file: string; flaws: Flaw[]; old: number }

const main = async (): Promise<void> => {
  const chromium = findPlaywright(), t0 = Date.now();
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // 和平时开着的开发服务器分开：各用各的端口和缓存，互不打扰
  const open = flag('--url'), server = open ? null : await createServer({ server: { port: 5260, strictPort: false, hmr: false, open: false }, cacheDir: 'node_modules/.vite-look', logLevel: 'error', clearScreen: false });
  await server?.listen();
  const url = open ?? server!.resolvedUrls!.local[0], browser = await chromium.launch();
  const packText = JSON.stringify(pack), errors = new Set<string>();

  /** 一条龙：开一个干净的浏览器，填数据、装包、走完这几页。own 为假 = 不装包，量「本来就这样」的那一份 */
  const tour = async (own: boolean, part: Stop[]): Promise<Taken> => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block' });
    const page = await ctx.newPage(), paper = await ctx.newPage();
    await page.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => { void r.abort(); });
    await page.addInitScript(`performance.setResourceTimingBufferSize(9999); try { localStorage.setItem('sl-perf-sampled-v2', '1'); } catch {}
      // 开着的开发服务器改过文件以后，模块地址带着时间戳；照固定地址取会取到另一份，和页面用的不是同一个
      window.load = (path) => import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => new URL(n).pathname === path) ?? path);`);
    if (own) page.on('pageerror', (e) => { errors.add(String(e.message).slice(0, 160)); });
    const run = <T>(body: string): Promise<T> => page.evaluate<T>(`(async () => { const { useAppStore: S } = await load('/src/store/index.ts'); ${body} })()`);
    const ready = async (): Promise<void> => { await page.waitForSelector('[data-vt="nav"]', { state: 'attached', timeout: 60000 }); await page.waitForTimeout(1200); };
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector('#root > *', { state: 'attached', timeout: 90000 });
    await page.waitForTimeout(1500);
    const words = await run<string[]>(`const { fillDemo } = await import('/scripts/look/demo.ts'); const words = await fillDemo(); await S.getState().setTheme('${EXTENDS[pack.extends]}'); return words;`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await ready();
    if (own) {
      await run(`const { applyPack } = await load('/src/themepack/runtime.ts'); await applyPack(${packText});`);
      await page.waitForTimeout(900);
    }
    const seen: Taken = { day: [], night: [] };
    for (const mode of modes) {
      await run(`await S.getState().updateSettings({ darkMode: ${mode === 'night'} });`);
      for (const stop of part) {
        await run(`S.setState({ levelUpNotification: null }); if (S.getState().currentPage !== '${stop.page}') S.getState().setCurrentPage('${stop.page}');`);
        await page.waitForTimeout(300);
        if (stop.act) await run(stop.act);
        if (stop.tap) await page.locator(stop.tap).first().click({ timeout: 4000 }).catch(() => { console.log(`! ${stop.name}：没点到，可能是包把它改没了（${stop.tap}）`); });
        if (stop.hold) await run(`const e = document.querySelector('${stop.hold}'), q = e.getBoundingClientRect(), at = { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: q.left + q.width / 2, clientY: q.top + q.height / 2 }; e.dispatchEvent(new PointerEvent('pointerdown', at));`);
        await page.waitForTimeout(stop.wait ?? 250);
        // 有始有终的动画都播完、字也不再动了才按快门，最多等四秒（一直在转的装饰不等）
        if (!stop.now) await page.evaluate(`import('/src/themepack/audit.ts').then(async (m) => {
          const busy = () => document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity));
          const look = () => m.readPage().spots.map((s) => [s.text, Math.round(s.x), Math.round(s.y), s.alpha.toFixed(2)].join()).join('|');
          for (let i = 0, same = 0, was = ''; i < 16 && same < 2; i++) { const now = look(); same = now === was && !busy() ? same + 1 : 0; was = now; await new Promise((r) => setTimeout(r, 250)); }
        })`);
        const png = await page.screenshot({ type: 'png' });
        const { flaws, jpeg } = await measure(page, paper, png, words);
        const file = own ? `${stop.id}${mode === 'night' ? '-night' : ''}.jpg` : '';
        if (own) writeFileSync(join(out, file), Buffer.from(jpeg, 'base64'));
        seen[mode].push({ flaws, file });
        // 在取消区松手；「精简」那种是点外面才关
        if (stop.hold) await run(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: 4, clientY: innerHeight - 4 })); await new Promise((r) => setTimeout(r, 80)); document.querySelector('[data-radial] > div')?.click();`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(stop.tap || stop.hold || stop.act ? 600 : 50);
      }
    }
    await ctx.close();
    return seen;
  };

  // 分成两段一起拍；再多就抢起 CPU 来，反而慢，还会拍到淡入到一半的
  const parts: Stop[][] = [], cut = stops.length > 8 ? Math.ceil(stops.length / 2) : stops.length;
  for (let i = 0; i < stops.length; i += cut) parts.push(stops.slice(i, i + cut));
  const runs: Taken[] = [], plains: Taken[] = [], jobs: Array<() => Promise<void>> = parts.map((part, k) => async () => { runs[k] = await tour(true, part); });
  const saved = plainKey(), kept = saved && existsSync(saved) ? JSON.parse(readFileSync(saved, 'utf8')) as Taken : null;
  if (kept) plains.push(kept); else parts.forEach((part, k) => jobs.push(async () => { plains[k] = await tour(false, part); }));
  // 先空走一趟：开发服务器第一次要现编译，几个一起等反而更慢
  const warm = await browser.newContext({ serviceWorkers: 'block' }), first = await warm.newPage();
  await first.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await first.waitForSelector('#root > *', { state: 'attached', timeout: 90000 });
  await warm.close();
  await Promise.all(Array.from({ length: cpus().length > 3 ? 2 : 1 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job(); }));
  const all = (list: Taken[], mode: Mode) => list.flatMap((x) => x[mode]);
  if (saved && !kept) { mkdirSync(PLAIN_DIR, { recursive: true }); writeFileSync(saved, JSON.stringify({ day: all(plains, 'day'), night: all(plains, 'night') })); }
  const shots: Shot[] = [];
  modes.forEach((mode) => {
    const plain = all(plains, mode);
    all(runs, mode).forEach(({ flaws, file }, k) => {
      const stop = stops[k], was = new Set((plain[k]?.flaws ?? []).map((f) => `${f.kind}|${f.where}`)), fresh = flaws.filter((f) => !was.has(`${f.kind}|${f.where}`));
      shots.push({ id: stop.id, name: stop.name, mode, file, flaws: fresh, old: flaws.length - fresh.length });
    });
  });
  const sheets = await contact(browser, shots);
  await browser.close();
  await server?.close();
  writeFileSync(join(out, 'report.json'), JSON.stringify({ pack: { id: pack.id, name: pack.name, version: pack.version, extends: pack.extends }, size: `${width}x${height}`, errors: [...errors], shots }, null, 1));
  tell(shots, sheets, [...errors], Date.now() - t0);
};

/** 在照片上量：字落在哪，那一小块里最多的颜色就是底色。渐变、图、斜切的板子都量得准 */
const measure = async (page: Page, paper: Page, png: Buffer, words: string[]): Promise<{ flaws: Flaw[]; jpeg: string }> => {
  const { spots, flaws } = await page.evaluate<{ spots: Array<{ x: number; y: number; w: number; h: number; ink: number[] }>; flaws: Flaw[] }>(`import('/src/themepack/audit.ts').then((m) => { const own = ${JSON.stringify(words)}; return m.readPage((t) => own.some((w) => t.includes(w) || w.includes(t))); })`);
  const { backs, jpeg } = await paper.evaluate<{ backs: Array<number[] | null>; jpeg: string }>(`(async () => {
    const img = new Image(); img.src = 'data:image/png;base64,${png.toString('base64')}'; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const jpeg = c.toDataURL('image/jpeg', 0.84).split(',')[1];
    const backs = ${JSON.stringify(spots.map((s) => [s.x, s.y, s.w, s.h, ...s.ink].map((n) => Math.round(n))))}.map(([x, y, w, h, ...ink]) => {
      const k = img.width / ${width}, l = Math.max(0, Math.round((x - 2) * k)), t = Math.max(0, Math.round((y - 1) * k)), W = Math.min(img.width - l, Math.round((w + 4) * k)), H = Math.min(img.height - t, Math.round((h + 2) * k));
      if (W < 4 || H < 4) return null;
      const d = g.getImageData(l, t, W, H).data, bins = new Map(); let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (Math.abs(d[i] - ink[0]) + Math.abs(d[i + 1] - ink[1]) + Math.abs(d[i + 2] - ink[2]) < 66) continue;
        n++; const b = (d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4), o = bins.get(b) ?? [0, 0, 0, 0]; o[0]++; o[1] += d[i]; o[2] += d[i + 1]; o[3] += d[i + 2]; bins.set(b, o);
      }
      // 整块都是字的颜色：字和底一模一样，什么都看不见
      if (n < (d.length / 4) * 0.04) return ink;
      const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
      return [top[1] / top[0], top[2] / top[0], top[3] / top[0]];
    });
    return { backs, jpeg };
  })()`);
  const faint = await page.evaluate<Flaw[]>(`import('/src/themepack/audit.ts').then((m) => ${JSON.stringify(spots)}.map((s, i) => m.judge(s, ${JSON.stringify(backs)}[i])).filter(Boolean))`);
  return { flaws: [...faint, ...flaws], jpeg };
};

/** 小图拼一张：八页一张，一眼看完 */
const contact = async (browser: Browser, shots: Shot[]): Promise<string[]> => {
  const files: string[] = [], ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }), page = await ctx.newPage();
  for (const mode of modes) {
    const list = shots.filter((s) => s.mode === mode);
    for (let i = 0; i < list.length; i += 8) {
      const part = list.slice(i, i + 8), name = `all${mode === 'night' ? '-night' : ''}${list.length > 8 ? `-${i / 8 + 1}` : ''}.jpg`;
      await page.setContent(`<style>body{margin:0;padding:12px;background:#8a8f98;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;font:700 18px sans-serif;color:#fff}img{display:block;width:100%;border-radius:6px}</style>${part.map((s) => `<div>${s.id} ${s.name}${s.flaws.length ? `　△${s.flaws.length}` : ''}<img src="data:image/jpeg;base64,${readFileSync(join(out, s.file)).toString('base64')}"></div>`).join('')}`);
      await page.waitForTimeout(250);
      writeFileSync(join(out, name), await page.screenshot({ type: 'jpeg', quality: 82, fullPage: true }));
      files.push(name);
    }
  }
  await ctx.close();
  return files;
};

const tell = (shots: Shot[], sheets: string[], errors: string[], ms: number): void => {
  const KIND = { faint: '看不清', cut: '放不下，被截断了', out: '戳出屏幕' } as const;
  console.log(`\n${pack.name} ${pack.version}：拍了 ${shots.length} 张，${Math.round(ms / 1000)} 秒`);
  const bad = shots.filter((s) => s.flaws.length);
  for (const s of bad) {
    console.log(`\n${s.name}${s.mode === 'night' ? '（夜）' : ''}  ${join(out, s.file)}`);
    for (const f of s.flaws.slice(0, 8)) console.log(`  △ 「${f.text}」${KIND[f.kind]}${f.kind === 'faint' ? `：字 ${f.ink} 在 ${f.back} 上只有 ${f.ratio}:1，要 ${f.need}:1` : ''}`);
    if (s.flaws.length > 8) console.log(`  …… 还有 ${s.flaws.length - 8} 处，见 report.json`);
  }
  if (!bad.length) console.log('没量出看不清、放不下的字。');
  const old = shots.reduce((n, s) => n + s.old, 0);
  if (old) console.log(`\n另有 ${old} 处不装包也这样，不算包的问题。`);
  for (const e of errors) console.log(`✗ 页面报错：${e}`);
  console.log(`\n先看拼图：${sheets.map((f) => join(out, f)).join('  ')}\n每一页的大图和 report.json 也在 ${out}`);
};

await main().then(() => process.exit(0)).catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
