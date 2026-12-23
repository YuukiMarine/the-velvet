/**
 * 手写的整屏层要登记。
 *
 * 弹窗自己铺一层 fixed inset-0，十有八九会漏掉返回键、焦点、键盘避让里的某一样，样子也和别处对不上。
 * 所以：弹窗一律用 SheetModal / ConfirmDialog；真的是整屏演出或底图，在下面登记一行。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const HOW = [
  '弹窗不要自己铺整屏：表单、列表、详情用 SheetModal，一句话加两三个选项用 ConfirmDialog（为什么、怎么写见 src/ui/dialog/base.ts）。',
  '真的是整屏演出：接 useDialogBase、写 role="dialog"，登记到 tests/unit/overlayGuard.test.ts 的 SHOWS；',
  '只是底图 / 装饰：登记到 LAYERS，写一句为什么可以不接。',
].join('\n');

/** ① 整屏演出：画面各画各的，行为都一样。数字是文件里一共几处整屏层（演出里的底纹、闪白也算） */
const SHOWS: Record<string, number> = {
  'components/ImageLightbox.tsx': 1,
  'components/annual/YearRecapStage.tsx': 1,
  'components/astrology/FateGlimpse.tsx': 3,
  'components/battle/AwakeningOverlay.tsx': 1,
  'components/battle/BattleModal.tsx': 1,
  'components/battle/FinalBossFinale.tsx': 3,
  'components/battle/FinalBossRevealModal.tsx': 1,
  'components/battle/InfiltrationOverlay.tsx': 2,
  'components/battle/LootReveal.tsx': 1,
  'components/battle/PersonaCreateModal.tsx': 3,
  'components/battle/ShadowWarningOverlay.tsx': 1,
  'components/battle/StratumRevealModal.tsx': 1,
  'components/battle/TowerScreen.tsx': 1,
  'components/battle/VictoryModal.tsx': 1,
  'components/bigdeal/BigDealClearCutIn.tsx': 1,
  'components/callingCard/CallingCardCutIn.tsx': 1,
  'components/cheer/Cheer.tsx': 1,
  'components/cheer/Victory.tsx': 1,
  'components/codex/FlipCardView.tsx': 1,
  'components/fate/FateDrawSheet.tsx': 2,
  'components/navigator/ChatImageViewer.tsx': 1,
  'components/org/OrgOnboardingSheet.tsx': 1,
  'components/return/ReturnPanel.tsx': 1,
};

/** ② 纯画面、底层件：[几处, 为什么可以不接] */
const LAYERS: Record<string, [number, string]> = {
  'App.tsx': [2, '用户的背景图和主题包的底图，垫在页面底下，点不到'],
  'components/BackgroundAnimation.tsx': [1, '背景动画，点不到'],
  'components/RadialQuickNav.tsx': [1, '长按底栏才有的快捷轮盘，手指一松就收，不是停在那里等人操作的窗'],
  'components/SheetModal.tsx': [1, '标准件自己'],
  'components/SplashScreen.tsx': [3, '开屏：底下还没有页面，放完自己走'],
  'components/battle/BattleArena.tsx': [1, '战场页的底色，点不到'],
  'components/battle/TowerModals.tsx': [1, '通关时扩开的光环，点不到；弹窗本身是 SheetModal'],
  'components/cheer/Finish.tsx': [1, '总攻击的收尾画面，点不到，一秒多自己走'],
  'components/cheer/Shout.tsx': [1, '战斗里的短喊话，点不到；BATTLE FINISH 那层点一下就收，返回键归底下的战斗画面'],
  'components/cooperation/ConfidantInteractionModal.tsx': [1, '飞出弹窗的音符，点不到；弹窗本身是 SheetModal'],
  'components/ledger/ui/Pop.tsx': [1, '记账抽屉里再升一层的选择面板，自己接了焦点和返回键'],
  'components/navigator/NavigatorWindow.tsx': [2, '助手的聊天窗，自己接了焦点和返回键；另一处是人格菜单背后接点击的透明底'],
  'components/p3r/kit.tsx': [1, '蓝频道页面的水面底'],
  'components/p5r/kit.tsx': [2, '红频道页面的底色和压暗，点不到'],
  'components/splash/VelvetRoomSplash.tsx': [1, '开屏：底下还没有页面，点一下就跳过'],
  'components/transition/HeavyTransition.tsx': [3, '转场幕布，几百毫秒自己拉开'],
  'components/transition/curtains.tsx': [1, '转场幕布，几百毫秒自己拉开'],
  'ui/p4Kit.tsx': [1, '黄频道的舞台装饰，点不到'],
};

/** 重画中：先不管。画完把文件挪到上面两张表里，这里删掉 */
const REDRAWING = [
  'components/WelcomeModal.tsx',
  'pages/p3/DashboardP3.tsx',
  'pages/p5/DashboardP5.tsx',
];

/** 层级写死成 z-[数字] 的：只有「和自己画面里的东西比高低」才说得过去。其余用 utils/zIndex.ts 的 zClass */
const OWN_Z: Record<string, string> = {
  'components/battle/FinalBossFinale.tsx': '演出里的闪白，只压自己的画面',
};

interface Layer { line: number; tokens: string[] }

/** 一段表达式里所有写死的字：'a'、`a ${b} c`、cond ? 'a' : 'b' 都算 */
const textOf = (node: ts.Node): string => {
  if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) return ` ${node.text} `;
  let out = '';
  node.forEachChild((c) => { out += textOf(c); });
  return out;
};

/** 找出铺满整屏的层。按语法树找，不搜文字：注释里提到的不算，拆成几段拼的也认得 */
const layersIn = (code: string): Layer[] => {
  const file = ts.createSourceFile('x.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: Layer[] = [];
  const add = (node: ts.Node): boolean => {
    const tokens = textOf(node).split(/\s+/).filter(Boolean);
    const hit = tokens.includes('fixed') && tokens.includes('inset-0');
    if (hit) out.push({ line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, tokens });
    return hit;
  };
  const visit = (node: ts.Node) => {
    // 一个 className 算一处；没写在 className 里的（先存成常量再用）按整句字算
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'className' && node.initializer && add(node.initializer)) return;
    if ((ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) && add(node)) return;
    node.forEachChild(visit);
  };
  visit(file);
  return out;
};

/** 有没有真的调用 useDialogBase、写了 role="dialog"（或 alertdialog，写在条件里的也算） */
const wiringOf = (code: string) => {
  const file = ts.createSourceFile('x.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let base = false, role = false;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === 'useDialogBase') base = true;
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'role' && node.initializer && /\b(alert)?dialog\b/.test(textOf(node.initializer))) role = true;
    node.forEachChild(visit);
  };
  visit(file);
  return { base, role };
};

const files = (dir: string): string[] =>
  readdirSync(dir).sort().flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });

const read = (file: string) => readFileSync(join('src', file), 'utf8');
const found = new Map(files('src').flatMap((p): [string, Layer[]][] => {
  const code = readFileSync(p, 'utf8');
  const layers = code.includes('inset-0') ? layersIn(code) : [];
  return layers.length ? [[p.replace(/\\/g, '/').replace(/^src\//, ''), layers]] : [];
}));
const redrawing = (file: string) => REDRAWING.some((r) => (r.endsWith('/') ? file.startsWith(r) : file === r));
const lines = (layers: Layer[]) => layers.map((l) => l.line).join('、');

describe('整屏层', () => {
  it('都登记过', () => {
    const strangers = [...found].filter(([f]) => !(f in SHOWS) && !(f in LAYERS) && !redrawing(f)).map(([f, l]) => `src/${f} 第 ${lines(l)} 行`);
    expect(strangers, `有没登记的整屏层（fixed inset-0）。\n${HOW}`).toEqual([]);
  });

  it('登记的处数对得上：已经在名单里的文件，也不能再悄悄多铺一层', () => {
    const wrong = [...Object.entries(SHOWS), ...Object.entries(LAYERS).map(([f, [n]]): [string, number] => [f, n])].flatMap(([f, n]) => {
      const now = found.get(f) ?? [];
      return now.length === n ? [] : [`src/${f} 登记 ${n} 处，现在 ${now.length} 处${now.length ? `（第 ${lines(now)} 行）` : ''}`];
    });
    expect(wrong, `多出来的如果是弹窗就换掉；不是弹窗、或者变少了，改名单里的数字（没有了就删掉那一行）。\n${HOW}`).toEqual([]);
  });

  it('一个文件只登记在一张表里', () => {
    expect(Object.keys(SHOWS).filter((f) => f in LAYERS)).toEqual([]);
  });

  it('整屏演出都接了底子：返回键、ESC、焦点归 useDialogBase，读屏靠 role', () => {
    const bare = Object.keys(SHOWS).filter((f) => found.has(f)).flatMap((f) => {
      const { base, role } = wiringOf(read(f));
      return base && role ? [] : [`src/${f} 缺 ${[!base && 'useDialogBase', !role && 'role="dialog"'].filter(Boolean).join(' 和 ')}`];
    });
    expect(bare, 'const { ref } = useDialogBase(open, onClose)，ref 挂在最外层，写法见 src/ui/dialog/base.ts').toEqual([]);
  });

  it('层级用 zClass，不写死 z-[数字]', () => {
    const hard = [...found].filter(([f]) => !(f in OWN_Z) && !redrawing(f)).flatMap(([f, layers]) => layers
      .flatMap((l) => l.tokens.filter((t) => /^!?z-\[\d+\]!?$/.test(t)).map((t) => `src/${f} 第 ${l.line} 行 ${t}`)));
    expect(hard, '整屏层谁压谁只看 src/utils/zIndex.ts 这一张表：className={`fixed inset-0 ${zClass.modal} …`}').toEqual([]);
  });
});

describe('扫描本身', () => {
  const count = (jsx: string) => layersIn(jsx).length;

  it('各种写法都认得', () => {
    expect(count('<div className="fixed inset-0 bg-black/50" />')).toBe(1);
    expect(count('<div className={`fixed inset-0 ${zClass.modal} flex`} />')).toBe(1);
    expect(count('<div className="flex inset-0 z-50 fixed" />')).toBe(1);
    expect(count("<div className={clsx('fixed', open && 'inset-0')} />")).toBe(1);
    expect(count("<svg className={`${full ? 'fixed' : 'absolute'} inset-0`} />")).toBe(1);
    expect(count("const shell = 'fixed inset-0'; const a = <div className={shell} />;")).toBe(1);
    expect(count('<div className="fixed inset-0"><i className="fixed inset-0" /></div>')).toBe(2);
  });

  it('不冤枉人', () => {
    expect(count('// 底是 fixed inset-0\n<div className="absolute inset-0" />')).toBe(0);
    expect(count('<div>{/* fixed inset-0 */}</div>')).toBe(0);
    expect(count('<div className="fixed bottom-0"><i className="absolute inset-0" /></div>')).toBe(0);
    expect(count('<div className="fixed inset-x-0 top-0" />')).toBe(0);
  });

  it('只提到、没真接的不算接了', () => {
    expect(wiringOf("import { useDialogBase } from '@/ui/dialog/base'; <div role=\"menu\" />")).toEqual({ base: false, role: false });
    expect(wiringOf('const { ref } = useDialogBase(open, onClose); <div role={on ? "dialog" : undefined} />')).toEqual({ base: true, role: true });
  });
});
