/**
 * 第一次打开：标题 → 名字 → 五项属性 → 馆长的赐福 → 来客卡 + 快速上手 → 建档进房间。
 * 回来的人走「我已经是客人了」：登录云端，或者导入备份。
 *
 * 第 39 批 k 整个重做（用户口径：照 P3R 的界面来）。样子在 welcome/ 里，这里只管走到哪一步、填了什么、建档和导入。
 * 步骤比以前少：选预设和改名字并成一步；「你好」那页并进最后一步；
 * 赐福挪到上手清单前面——三样要填的连着填完，最后一页想看就看、不看直接进。
 */
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import type { AttributeId, AttributeNames } from '@/types';
import { isNative } from '@/utils/native';
import { useBoldness } from '@/utils/boldness';
import { useBackHandler } from '@/utils/useBackHandler';
import { copyTable, copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { Mark } from '@/ui/Mark';
import { LoginModal } from '@/components/auth/LoginModal';
import { afterLogin } from '@/components/sync/run';
import { inAppName, inBrowserTab, installWay, isSeparateStorageApp, nudgeable, startsEmpty, useInstall } from '@/utils/installPrompt';
import { isIOSDevice } from '@/utils/platform';
import { InstallSteps } from '@/components/install/InstallSteps';
import { installSteps, installTitle, placeOf, welcomeInstallCopy } from '@/components/install/installGuide';
import { P3Highlight, TitlePeriod, TitleTri, slantClip } from '@/components/p3r/kit';
import { SEA, SeaStage, TITLE_FONT, type Scene } from '@/components/welcome/sea';
import { ATTR_IDS, BackButton, Cap, GuestCard, Paper, PickRow, SeaButton, StepHud, StepTitle, TalkBox, Tri } from '@/components/welcome/parts';
import { GUIDE_TOPICS } from '@/components/welcome/guide';
import { PentaHero } from '@/components/welcome/hero';

// ── 填什么 ────────────────────────────────────────────────────────────

const PRESETS: Array<{ label: string; desc: string; names: AttributeNames }> = [
  { label: '学习成长', desc: '适合注重知识积累与综合成长的你', names: copyTable({ knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' }) },
  { label: '冒险勇士', desc: '适合喜欢挑战与行动导向的你', names: copyTable({ knowledge: '智慧', guts: '勇气', dexterity: '敏捷', kindness: '仁慈', charm: '威望' }) },
];
const CUSTOM = { label: '自定义', desc: '自由设定五项属性的名称' };
const CUSTOM_INDEX = PRESETS.length;
const EMPTY_NAMES: AttributeNames = { knowledge: '', guts: '', dexterity: '', kindness: '', charm: '' };
/** 这套名字现在的说法（主题包 / 语言能换）：填进五格的、拿来比对的都是它 */
const presetNames = (i: number) => ATTR_IDS.reduce((all, id) => ({ ...all, [id]: copyText(PRESETS[i].names[id]) }), { ...EMPTY_NAMES });

/** 空着的时候提示这一格大概放什么 */
const ATTR_HINTS: Record<AttributeId, string> = {
  knowledge: '如：知识、智慧、学识…',
  guts: '如：胆量、勇气、意志…',
  dexterity: '如：灵巧、敏捷、技艺…',
  kindness: '如：温柔、仁慈、共情…',
  charm: '如：魅力、威望、气质…',
};

const sameNames = (a: AttributeNames, b: AttributeNames) => ATTR_IDS.every((id) => a[id].trim() === b[id]);

// ── 走到哪 ────────────────────────────────────────────────────────────

type Step = Scene;

/** 要填的四步，右上角数的就是这个 */
const FLOW: Step[] = ['name', 'attrs', 'blessing', 'guide'];
const HUD_WORD: Partial<Record<Step, string>> = { name: 'Name', attrs: 'Status', blessing: 'Blessing', guide: 'Guest' };
/** 越大越靠后：决定换页时从哪边进来 */
const DEPTH: Record<Step, number> = { title: 0, restore: 1, install: 1, name: 1, attrs: 2, blessing: 3, guide: 4 };
const BACK: Record<Step, Step> = { title: 'title', restore: 'title', install: 'title', name: 'title', attrs: 'name', blessing: 'attrs', guide: 'blessing' };

/** 蓝皮那几个零件认 --p3r-* 变量；这里钉死，免得跟着系统夜间变色 */
const KIT_VARS = {
  '--p3r-blue': SEA.blue,
  '--p3r-cyan': SEA.cyan,
  '--p3r-magenta': SEA.magenta,
  '--p3r-ink': SEA.ink,
  // 滚动区上下两头的淡出（见 Frame）
  '--wl-fade': 'linear-gradient(180deg, transparent 0, #000 14px, #000 calc(100% - 14px), transparent 100%)',
} as CSSProperties;

const SLIDE = {
  enter: (d: number) => ({ opacity: 0, x: 34 * d, skewX: -3 * d }),
  center: { opacity: 1, x: 0, skewX: 0, transition: { type: 'spring' as const, stiffness: 420, damping: 36 } },
  exit: (d: number) => ({ opacity: 0, x: -26 * d, transition: { duration: 0.12 } }),
};
const FADE = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
};

// ── 版面 ──────────────────────────────────────────────────────────────

/**
 * 要填的那几步：上面能滚，按钮钉在底下。
 * 手机占满一屏，标题跟着内容一起滚。
 * 够宽（1024 起，左边放得下来客卡）就跟着内容高，最高到一屏；标题不动，只滚它下面那块——
 * 清单点开变长了，标题和底下的按钮都还在原地。
 * 768–1023（竖着的平板、横着的手机）还是手机那种一栏，只是居中。
 *
 * 能滚的那块上下两头各淡出 14px（--wl-fade 挂在根上），滚到一半的东西不会被一刀切掉；
 * 所以它自己上下都留了 16px 的空，停在头尾时什么也不会被淡掉。
 * 宽屏那圈 -mx-3 / px-3 是留给纸板错开的蓝底的，不留会被滚动区裁掉。
 */
const Frame = ({ title, sub, children, footer, fitChars }: { title: ReactNode; sub?: ReactNode; children: ReactNode; footer: ReactNode; fitChars?: number }) => (
  <div className="flex h-full flex-col wide-lg:h-auto wide-lg:min-h-0">
    <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-4 [-webkit-mask-image:var(--wl-fade)] [mask-image:var(--wl-fade)] wide-lg:flex wide-lg:flex-col wide-lg:overflow-visible wide-lg:p-0 wide-lg:[-webkit-mask-image:none] wide-lg:[mask-image:none]">
      <StepTitle title={title} sub={sub} fitChars={fitChars} className="mb-6 wide-lg:mb-2 wide-lg:shrink-0" />
      <div className="wide-lg:-mx-3 wide-lg:min-h-0 wide-lg:flex-1 wide-lg:overflow-y-auto wide-lg:px-3 wide-lg:py-4 wide-lg:[-webkit-mask-image:var(--wl-fade)] wide-lg:[mask-image:var(--wl-fade)]">
        {children}
      </div>
    </div>
    <div className="shrink-0 px-6 pb-5 pt-3 wide-lg:px-0 wide-lg:pb-0">{footer}</div>
  </div>
);

/** 单独一页（接回记录、添加到主屏幕） */
const Sheet = ({ children, way }: { children: ReactNode; way?: string }) => (
  <div className="h-full overflow-y-auto [-webkit-mask-image:var(--wl-fade)] [mask-image:var(--wl-fade)]">
    <div className="mx-auto w-full max-w-[460px] px-6 pb-8 pt-4 wide:max-w-[520px] wide:pt-[5vh]" data-install-sheet={way}>{children}</div>
  </div>
);

/** 标题页的两条指令 */
const Command = ({ primary, label, sub, cap, onClick, testId, anim, delay }: {
  primary?: boolean; label: string; sub?: string; cap: string; onClick: () => void; testId: string; anim: boolean; delay: number;
}) => (
  <motion.button
    type="button"
    onClick={onClick}
    data-testid={testId}
    className="relative mb-3 flex h-[68px] w-full items-center gap-3 pl-7 pr-6 text-left focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_3px_#35d1e8]"
    style={{ color: primary ? SEA.ink : '#fff' }}
    initial={anim ? { opacity: 0, x: 44, skewX: -6 } : false}
    animate={{ opacity: 1, x: 0, skewX: 0 }}
    transition={{ type: 'spring', stiffness: 380, damping: 30, delay }}
    whileTap={anim ? { scale: 0.985 } : undefined}
  >
    <span aria-hidden className="absolute inset-0 overflow-hidden" style={{ background: primary ? '#fff' : SEA.glass, clipPath: slantClip(14) }}>
      {primary
        ? <><span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: SEA.magenta }} /><P3Highlight className="absolute inset-0 h-full w-full" color="rgba(27,87,255,0.12)" /></>
        : <span className="absolute inset-y-0 left-0 w-[6px]" style={{ background: SEA.cyan }} />}
    </span>
    <span className="relative min-w-0 flex-1">
      <span className="block text-[20px] font-black leading-tight">{label}</span>
      {sub && <span className="mt-0.5 block truncate text-[12.5px] font-bold" style={{ color: primary ? SEA.inkSoft : SEA.dim }}>{sub}</span>}
    </span>
    <Cap className="relative max-[345px]:hidden" color={primary ? SEA.blue : SEA.faint}>{cap}</Cap>
    <Tri className="relative" color={primary ? SEA.blue : SEA.cyan} />
  </motion.button>
);

/** 标题页上的一条提醒：左边两行字，右边一个动作（第 39 批 g） */
const Tip = ({ title, body, action, onClick, testId }: { title?: string; body: string; action: string; onClick: () => void; testId: string }) => (
  <button
    type="button"
    onClick={onClick}
    data-testid={testId}
    className="mb-3 flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_3px_#35d1e8]"
    style={{ background: 'rgba(53,209,232,0.13)', boxShadow: 'inset 0 0 0 1.5px rgba(53,209,232,0.6)' }}
  >
    <span className="min-w-0 flex-1">
      {title && <span className="block text-[14px] font-black leading-snug text-white">{title}</span>}
      {/* 没有标题的那条（浏览器里打开）：正文自己当主句，字放大一档 */}
      <span className={title ? 'mt-0.5 block text-[12px] font-medium leading-snug' : 'block text-[13px] font-bold leading-snug text-white'} style={title ? { color: SEA.dim } : undefined}>{body}</span>
    </span>
    <span className="shrink-0 px-3 text-[12px] font-black leading-[26px]" style={{ background: SEA.cyan, color: SEA.ink, clipPath: slantClip(6) }}>{action}</span>
  </button>
);

const NextButton = ({ label = '下一步', disabled, onClick, testId = 'welcome-next' }: { label?: ReactNode; disabled?: boolean; onClick: () => void; testId?: string }) => (
  <div className="flex justify-end">
    <SeaButton onClick={onClick} disabled={disabled} testId={testId} className="w-full wide-lg:w-auto wide-lg:min-w-[200px]">
      {label}
      <Tri color={SEA.blue} />
    </SeaButton>
  </div>
);

// ── 本体 ──────────────────────────────────────────────────────────────

/** 建了档就整个卸掉：「清空数据」以后再回到这里，一切从头，不会还停在上次那一步 */
export const WelcomeModal = () => (useAppStore(s => s.user) ? null : <Welcome />);

const Welcome = () => {
  const { createUser, importData } = useAppStore(useShallow(s => ({ createUser: s.createUser, importData: s.importData })));
  const cloudEnabled = useCloudStore(s => s.cloudEnabled);
  const anim = useBoldness();

  const [step, setStep] = useState<Step>('title');
  /** 换页时从哪边进来：1 往后、-1 往回；刚打开是 0（原地淡入，里面的标题和指令再各自进场） */
  const [dir, setDir] = useState(0);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [name, setName] = useState('');
  const [attrNames, setAttrNames] = useState<AttributeNames>(() => presetNames(0));
  /** 自己起到一半又去看预设：回来还在 */
  const customDraft = useRef<AttributeNames>({ ...EMPTY_NAMES });
  const attrInputs = useRef<Array<HTMLInputElement | null>>([]);
  const [blessingAttr, setBlessingAttr] = useState<AttributeId | null>(null);
  const [openTopic, setOpenTopic] = useState<number | null>(null);
  const topicEls = useRef<Array<HTMLDivElement | null>>([]);
  /** 建档失败时的可见反馈：以前 createUser 一抛错就是"按钮点了没反应"，用户完全没法自救 */
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [importJson, setImportJson] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 第 39 批 g：iPhone 上从主屏幕打开的是另一份存储。还在浏览器里的，建档之前先劝他加过去；
  // 已经从主屏幕打开的，告诉他之前的记录从哪接回来
  const canPrompt = useInstall(s => s.canPrompt);
  const install = useMemo(() => {
    if (!inBrowserTab()) return null;
    const way = installWay(canPrompt);
    return startsEmpty(way) && nudgeable(way) ? { way, app: inAppName() } : null;
  }, [canPrompt]);
  const carry = useMemo(() => isSeparateStorageApp(), []);

  /** 提示条件中途变了（比如浏览器这才给出安装按钮）：步骤页没东西可放，退回标题 */
  const scene: Step = step === 'install' && !install ? 'title' : step;
  const go = (next: Step) => {
    setDir(DEPTH[next] >= DEPTH[scene] ? 1 : -1);
    setStep(next);
  };
  const back = () => {
    if (scene === 'restore') {
      setImportJson('');
      setImportError(null);
    }
    go(BACK[scene]);
  };
  // 手机的返回键 = 左上角那个「返回」；标题页上不接，照旧是退出
  useBackHandler(scene !== 'title' && !submitting && !importLoading, back);

  const presetIndex = PRESETS.findIndex((_, i) => sameNames(attrNames, presetNames(i)));
  const activePreset = presetIndex === -1 ? CUSTOM_INDEX : presetIndex;
  const pickPreset = (index: number) => {
    if (index === activePreset) return;
    if (activePreset === CUSTOM_INDEX) customDraft.current = { ...attrNames };
    if (index === CUSTOM_INDEX) {
      setAttrNames({ ...customDraft.current });
      // 等输入框换成空的再把光标放进第一格
      window.setTimeout(() => attrInputs.current[0]?.focus(), 0);
    } else {
      setAttrNames(presetNames(index));
    }
  };

  /** 点开一条：等它展开完，整条不在眼前就滚过去（最底下那几条点开是在屏幕外的） */
  const toggleTopic = (i: number) => {
    const opening = openTopic !== i;
    setOpenTopic(opening ? i : null);
    if (opening) window.setTimeout(() => topicEls.current[i]?.scrollIntoView({ block: 'nearest', behavior: anim ? 'smooth' : 'auto' }), 260);
  };

  const canName = name.trim().length > 0;
  const canAttrs = ATTR_IDS.every(id => attrNames[id].trim().length > 0);

  const handleSubmit = async () => {
    if (!canName || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const names = ATTR_IDS.reduce((acc, id) => ({ ...acc, [id]: attrNames[id].trim() }), { ...EMPTY_NAMES });
      await createUser(name.trim(), names, blessingAttr ?? undefined);
      // 成功即 user 落库 → 本组件整体卸载，不需要复位 submitting
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : '建档失败，请重试');
      setSubmitting(false);
    }
  };

  const handleFileSelect = (file: File) => {
    if (!file.name.endsWith('.json') && file.type !== 'application/json') {
      setImportError('请选择 JSON 格式的备份文件');
      return;
    }
    setImportError(null);
    const reader = new FileReader();
    reader.onload = e => {
      const text = e.target?.result as string;
      if (text) setImportJson(text);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleImport = async () => {
    if (!importJson.trim()) return;
    setImportLoading(true);
    setImportError(null);
    try {
      await importData(importJson);
      // 成功后 store 里有了 user → 本组件卸载
    } catch (error) {
      setImportError(error instanceof Error ? error.message : '导入失败，请检查备份文件格式');
      setImportLoading(false);
    }
  };

  const variants = anim ? SLIDE : FADE;
  const inFlow = FLOW.includes(scene);
  const flowIndex = FLOW.indexOf(scene);
  const reached = { attrs: flowIndex >= 1, blessing: flowIndex >= 2 };

  // ── 标题 ──
  const titleScreen = (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[460px] flex-col px-6 pb-6 wide:max-w-[520px] wide-lg:max-w-[1000px] wide-lg:flex-row wide-lg:items-center wide-lg:gap-16 wide-lg:px-10">
        <div className="pt-[9vh] wide-lg:flex-1 wide-lg:pt-0">
          <h1
            className="relative inline-block whitespace-nowrap font-black italic leading-none tracking-tight text-white"
            style={{ isolation: 'isolate', fontFamily: TITLE_FONT, fontSize: 'clamp(44px, 14.6vw, 76px)' }}
          >
            <motion.span
              className="inline-block"
              initial={anim ? { clipPath: 'inset(-12% 104% -12% -4%)', x: -14 } : false}
              animate={{ clipPath: 'inset(-12% -8% -12% -4%)', x: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 0.9, 0.3, 1], delay: 0.15 }}
            >
              靛蓝色房间
            </motion.span>
            <TitleTri wobble delay={0.4} style={{ left: '-5%', right: '-2%', top: '16%', bottom: '18%', transform: 'rotate(-4deg)' }} />
            <TitlePeriod className="ml-2" />
          </h1>
          <motion.div
            initial={anim ? { opacity: 0, y: 10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.45 }}
          >
            <p className="mt-6 text-[18px] font-black text-white">欢迎来到你的成长空间</p>
            <p className="mt-1.5 text-[14px] font-medium leading-relaxed" style={{ color: SEA.dim }}>在这里，每一次行动都将化作灵魂成长的印记。</p>
          </motion.div>
        </div>

        {/* 中间空着的那块放五边形；有提醒条要显示、或者屏幕太矮，就不放了 */}
        <div className="relative min-h-[28px] flex-1 wide-lg:hidden">
          {!install && !carry && (
            <PentaHero anim={anim} className="absolute left-1/2 top-1/2 h-[calc(100%-24px)] max-h-[250px] -translate-x-1/2 -translate-y-1/2 [@media(max-height:700px)]:hidden" />
          )}
        </div>

        <div className="wide-lg:w-[400px] wide-lg:shrink-0">
          <PentaHero anim={anim} className="mx-auto mb-8 hidden h-[250px] w-auto wide-lg:block [@media(max-height:620px)]:!hidden" />
          {install && <Tip {...welcomeInstallCopy(install.way, install.app)} onClick={() => go('install')} testId="welcome-install" />}
          {carry && (
            <Tip
              title="之前在浏览器里用过？"
              body={copyFill('{0}上的是单独一份，记录要搬过来。', placeOf(installWay(false)))}
              action="搬过来"
              onClick={() => go('restore')}
              testId="welcome-carry"
            />
          )}
          {/* 「开始设定 →」的箭头就是右边那个三角 */}
          <Command primary label="开始设定" cap="New" onClick={() => go('name')} testId="welcome-start" anim={anim} delay={0.55} />
          <Command label="我已经是客人了" cap="Continue" onClick={() => go('restore')} testId="welcome-return" anim={anim} delay={0.63} />
        </div>
      </div>
    </div>
  );

  // ── 接回记录 ──
  const restoreScreen = (
    <Sheet>
      {cloudEnabled && (
        <>
          <button
            type="button"
            onClick={() => setShowLoginModal(true)}
            data-testid="welcome-login"
            className="relative flex h-[68px] w-full items-center gap-3 pl-7 pr-6 text-left focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_3px_#35d1e8]"
            style={{ color: SEA.ink }}
          >
            <span aria-hidden className="absolute inset-0" style={{ background: '#fff', clipPath: slantClip(14) }}>
              <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: SEA.magenta }} />
            </span>
            <span className="relative min-w-0 flex-1">
              <span className="block text-[19px] font-black leading-tight">登录云端同步</span>
              <span className="mt-0.5 block truncate text-[12.5px] font-bold" style={{ color: SEA.inkSoft }}>邮箱验证码登录，自动拉取你的所有数据</span>
            </span>
            <Tri className="relative" color={SEA.blue} />
          </button>
          <div className="my-6 flex items-center gap-3" aria-hidden>
            <span className="h-px flex-1" style={{ background: SEA.line }} />
            <Cap color={SEA.faint}>Or</Cap>
            <span className="h-px flex-1" style={{ background: SEA.line }} />
          </div>
        </>
      )}

      <h2 className="text-[19px] font-black text-white">从本地备份导入</h2>
      <p className="mb-4 mt-1 text-[13px] font-medium" style={{ color: SEA.dim }}>粘贴备份内容或选择备份文件</p>

      <Paper>
        <textarea
          data-plain
          rows={4}
          placeholder={'粘贴备份 JSON 文本\n（以 {"user":... 开头）'}
          value={importJson}
          onChange={e => {
            setImportJson(e.target.value);
            setImportError(null);
          }}
          className="block w-full resize-none bg-transparent px-6 py-4 font-mono text-[12px] leading-relaxed outline-none placeholder:text-[#9aa8ba]"
          style={{ color: SEA.ink, caretColor: SEA.blue }}
        />
      </Paper>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) handleFileSelect(f);
          e.target.value = '';
        }}
      />
      <div
        className="mt-5"
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleFileSelect(f);
        }}
      >
        <SeaButton tone="line" onClick={() => fileInputRef.current?.click()} className="w-full !text-[15px]">
          {importJson ? '文件已加载' : isNative() ? '从文件管理器选择备份文件' : <>选择备份文件<span className="hidden font-bold wide:inline" style={{ color: SEA.faint }}>或拖拽至此</span></>}
        </SeaButton>
      </div>

      {importError && <p role="alert" className="mt-3 text-[13px] font-bold" style={{ color: '#ff9ab8' }}>{importError}</p>}

      <SeaButton onClick={handleImport} disabled={!importJson.trim() || importLoading} className="mt-3 w-full" testId="welcome-import">
        {importLoading ? '正在导入…' : '确认导入'}
      </SeaButton>
      <p className="mt-3 text-center text-[12px] font-medium" style={{ color: SEA.faint }}>导入会覆盖当前所有数据</p>
    </Sheet>
  );

  // ── 先加到主屏幕（第 39 批 g）──
  const installScreen = install && (
    <Sheet way={install.way}>
      <StepTitle
        title={installTitle(install.way)}
        sub={install.way === 'inapp' ? '打开以后在那边建档，这一页就不用管了。' : `加好以后从${placeOf(install.way)}打开，在那边建档，这一页就不用管了。`}
      />
      <div className="px-5 py-5" style={{ background: SEA.glass, boxShadow: `inset 0 0 0 1px ${SEA.line}` }}>
        <InstallSteps tone="welcome" steps={installSteps({ way: install.way, ios: isIOSDevice(), app: install.app, hasArchive: false, loggedIn: false, localOnly: [] })} />
      </div>
    </Sheet>
  );

  // ── 要填的四步 ──
  const flowStep = scene === 'name' ? (
    <Frame title="你叫什么名字？" fitChars={7} sub="你在这里的称呼，随时能改" footer={<NextButton disabled={!canName} onClick={() => go('attrs')} />}>
      <Paper>
        <label className="block px-8 pb-6 pt-4">
          <Cap color={SEA.blue}>Name</Cap>
          <input
            data-plain
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && canName && go('attrs')}
            placeholder="输入你的昵称"
            enterKeyHint="next"
            autoFocus
            className="mt-2 block w-full border-b-[3px] border-[#0a1230] bg-transparent pb-1.5 text-[26px] font-black leading-tight outline-none placeholder:font-bold placeholder:text-[#a9b6c6] focus:border-[#1b57ff]"
            style={{ color: SEA.ink, caretColor: SEA.blue }}
          />
        </label>
      </Paper>
    </Frame>
  ) : scene === 'attrs' ? (
    <Frame
      title="选择你的成长风格"
      fitChars={8}
      sub="这将预设你的五项属性名称，之后也可以在设置中修改"
      footer={<NextButton disabled={!canAttrs} onClick={() => go('blessing')} />}
    >
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="现成的叫法">
        {[...PRESETS, CUSTOM].map((p, i) => {
          const on = i === activePreset;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={on}
              onClick={() => pickPreset(i)}
              className="relative h-10 px-4 text-[14px] font-black focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_3px_#35d1e8]"
              style={{ clipPath: slantClip(8), background: on ? '#fff' : SEA.glass, color: on ? SEA.ink : SEA.cyanPale }}
            >
              {on && <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: SEA.magenta }} />}
              {p.label}
            </button>
          );
        })}
      </div>
      {/* 选中那套的说明；选的是现成的，再带一句「可以改」 */}
      <p className="mb-4 text-[12.5px] font-medium leading-relaxed" style={{ color: SEA.dim }} aria-live="polite">
        <span className="block font-bold" style={{ color: SEA.cyanPale }}>{activePreset === CUSTOM_INDEX ? CUSTOM.desc : PRESETS[activePreset].desc}</span>
        {activePreset !== CUSTOM_INDEX && <span className="block">以下是基于预设的属性名，可以自由修改。初始化后也可随时在设置中调整。</span>}
      </p>
      <Paper>
        <ol className="px-8 pb-3 pt-2">
          {ATTR_IDS.map((id, i) => (
            <li key={id} className="flex h-[48px] items-center gap-3 border-b last:border-b-0" style={{ borderColor: '#dbe6ee' }}>
              <span aria-hidden className="w-[26px] shrink-0 text-[17px] font-black italic leading-none" style={{ fontFamily: TITLE_FONT, color: SEA.blue }}>{String(i + 1).padStart(2, '0')}</span>
              <input
                data-plain
                ref={el => { attrInputs.current[i] = el; }}
                type="text"
                value={attrNames[id]}
                onChange={e => setAttrNames(prev => ({ ...prev, [id]: e.target.value }))}
                onKeyDown={e => {
                  if (e.key !== 'Enter') return;
                  const next = attrInputs.current[i + 1];
                  if (next) next.focus();
                  else e.currentTarget.blur();
                }}
                placeholder={ATTR_HINTS[id]}
                aria-label={`第 ${i + 1} 项属性叫什么`}
                enterKeyHint={i < ATTR_IDS.length - 1 ? 'next' : 'done'}
                className="min-w-0 flex-1 bg-transparent text-[18px] font-black outline-none placeholder:text-[14px] placeholder:font-medium placeholder:text-[#a9b6c6]"
                style={{ color: SEA.ink, caretColor: SEA.blue }}
              />
            </li>
          ))}
        </ol>
      </Paper>
      <p className="mt-5 text-balance text-[12.5px] font-medium" style={{ color: canAttrs ? SEA.dim : '#ff9ab8' }}>
        {canAttrs ? '之后在设置里还能改，技能和成就里的属性名跟着变。' : '填写你的五项属性名称'}
      </p>
    </Frame>
  ) : scene === 'blessing' ? (
    <Frame title="馆长的赐福" footer={<NextButton label={<>接受赐福，开始旅程 <Mark inline name="butterfly" /></>} disabled={!blessingAttr} onClick={() => go('guide')} />}>
      <TalkBox who={copyText('馆长')} cap={copyText('Curator')}>
        客人，欢迎来到靛蓝色房间。踏入此处说明你并非等闲之辈，按规矩，第一次来的人可以挑一项属性，以后它每次加点都多 1 点。
      </TalkBox>
      <div className="mt-6" role="radiogroup" aria-label="挑一项属性">
        {ATTR_IDS.map((id, i) => {
          const on = blessingAttr === id;
          return (
            <PickRow
              key={id}
              index={i + 1}
              label={attrNames[id].trim()}
              selected={on}
              role="radio"
              onClick={() => setBlessingAttr(id)}
              testId={`welcome-bless-${id}`}
              meta={on ? <span className="px-2 text-[12px] font-black leading-[22px] text-white" style={{ background: SEA.ink, clipPath: slantClip(5) }}>每次 额外+1</span> : null}
            />
          );
        })}
      </div>
    </Frame>
  ) : (
    <Frame
      title={`你好，${name.trim()}`}
      sub="你的五项属性已就绪"
      footer={(
        <>
          {submitError && (
            <div role="alert" className="mb-3 px-4 py-3 text-[12.5px] font-medium leading-relaxed text-white" style={{ background: 'rgba(240,65,127,0.2)', boxShadow: 'inset 0 0 0 1.5px rgba(240,65,127,0.7)' }}>
              <span className="font-black">建档没能完成：</span>
              <span className="break-all">{submitError}</span>
            </div>
          )}
          <NextButton label={submitting ? '正在建档…' : submitError ? '再试一次' : <>开始旅程 <Mark inline name="butterfly" /></>} disabled={submitting} onClick={handleSubmit} testId="welcome-enter" />
        </>
      )}
    >
      <div className="mb-7 pr-2 wide-lg:hidden">
        <GuestCard name={name} attrNames={attrNames} blessing={blessingAttr} layout="chips" reached={reached} />
      </div>
      <div className="mb-2">
        <h2 className="text-[20px] font-black italic leading-none text-white" style={{ fontFamily: TITLE_FONT }}>快速上手</h2>
        <p className="mt-1.5 break-words text-[12.5px] font-bold leading-snug" style={{ color: SEA.cyan }}>{name.trim()}，七件事，看完就能开始</p>
      </div>
      <div>
        {GUIDE_TOPICS.map((t, i) => {
          const on = openTopic === i;
          return (
            <div key={t.title} ref={el => { topicEls.current[i] = el; }}>
              <PickRow
                index={i + 1}
                label={copyText(t.title)}
                cap={t.en}
                selected={on}
                ariaExpanded={on}
                onClick={() => toggleTopic(i)}
                testId={`welcome-topic-${i + 1}`}
                meta={<>{t.brief && <span className="truncate">{copyText(t.brief)}</span>}<Tri dir={on ? 'down' : 'right'} size={8} color={on ? SEA.blue : SEA.cyan} /></>}
              />
              <AnimatePresence initial={false}>
                {on && (
                  <motion.div
                    className="overflow-hidden"
                    initial={anim ? { height: 0, opacity: 0 } : false}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={anim ? { height: 0, opacity: 0 } : { opacity: 0, transition: { duration: 0 } }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                  >
                    <ul className="px-4 py-3" style={{ background: SEA.glass }}>
                      {t.points.map(p => (
                        <li key={p} className="flex gap-2.5 py-[5px] text-[14px] font-medium leading-relaxed text-white">
                          <span aria-hidden className="mt-[8px] h-[7px] w-[9px] shrink-0" style={{ background: SEA.cyan, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
                          <span>{copyText(p)}</span>
                        </li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </Frame>
  );

  const screenKey = inFlow ? 'flow' : scene;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden text-white" style={{ background: SEA.abyss, ...KIT_VARS }} data-welcome-step={scene}>
      <SeaStage scene={scene} anim={anim} />

      <div className="relative z-10 flex h-full flex-col pb-[var(--app-safe-bottom)] pt-[var(--app-safe-top)]">
        <div className="flex h-[52px] shrink-0 items-center justify-between pl-6 wide:pl-10">
          {scene === 'title' ? <Cap>The Velvet</Cap> : <BackButton onClick={back} />}
          {inFlow && <StepHud n={flowIndex + 1} total={FLOW.length} word={HUD_WORD[scene] ?? ''} />}
        </div>

        <div className="min-h-0 flex-1">
          {/* 这一层不能写 initial={false}：那样第一次打开时里面所有东西的进场都会被一起关掉 */}
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div key={screenKey} className="h-full" custom={dir} variants={variants} initial="enter" animate="center" exit="exit">
              {scene === 'title' ? titleScreen : scene === 'restore' ? restoreScreen : scene === 'install' ? installScreen : (
                <div className="h-full">
                  <div className="mx-auto flex h-full w-full max-w-[460px] wide:max-w-[520px] wide-lg:max-w-[1000px] wide-lg:items-center wide-lg:gap-16 wide-lg:px-10 wide-lg:py-6">
                    <aside className="hidden w-[340px] shrink-0 wide-lg:block [@media(max-height:560px)]:!hidden">
                      <GuestCard name={name} attrNames={attrNames} blessing={blessingAttr} layout="rows" reached={reached} />
                    </aside>
                    <div className="h-full min-w-0 flex-1 wide-lg:flex wide-lg:h-auto wide-lg:max-h-full wide-lg:flex-col">
                      <AnimatePresence mode="wait" custom={dir} initial={false}>
                        <motion.div key={scene} className="h-full wide-lg:flex wide-lg:h-auto wide-lg:min-h-0 wide-lg:flex-col" custom={dir} variants={variants} initial="enter" animate="center" exit="exit">
                          {flowStep}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* 云端登录弹窗 —— 「我已经是客人了」那一页的入口 */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        origin="welcome"
        onSuccess={afterLogin}
      />
    </div>
  );
};
