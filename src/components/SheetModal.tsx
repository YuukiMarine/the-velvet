import { AnimatePresence, motion } from 'motion/react';
import type { Target } from 'motion/react';
import { ReactNode, RefObject, useId, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { springSoft } from '@/utils/motion';
import { useBackHandler } from '@/utils/useBackHandler';
import { useModalA11y } from '@/utils/useModalA11y';
import { useKeyboardInset } from '@/utils/useKeyboardInset';
import { useUiChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import { useOverlayPresence } from '@/ui/overlayPause';
import { P4Flower, P4Sparkle } from '@/ui/p4Kit';
import { sheetTopClip } from '@/components/p3r/kit';
import { P5CollageTitle } from '@/components/p5r/kit';

/* P5 纸卡轮廓（p5-modal-03 稿）—— 四条都是干净斜直线，不是撕纸皱边：
   上边一条斜线（左低右高）/ 右边向内斜 / 下边微斜；
   外黑壳与内纸面四边内缩量各不相同 = 不等宽黑框（依旧反板正，但边是直的）。 */
const P5_SHEET_OUTER = 'polygon(0 32px, 100% 0, calc(100% - 20px) 100%, 0 calc(100% - 6px))';
const P5_SHEET_INNER = 'polygon(5px 40px, calc(100% - 7px) 8px, calc(100% - 26px) calc(100% - 2px), 3px calc(100% - 12px))';
const P5_CARD_OUTER = 'polygon(0 24px, 100% 0, calc(100% - 17px) 100%, 7px calc(100% - 14px))';
const P5_CARD_INNER = 'polygon(5px 32px, calc(100% - 7px) 7px, calc(100% - 23px) calc(100% - 4px), 11px calc(100% - 19px))';

/**
 * SheetModal —— 标准弹窗 / 抽屉基座（UI_AUDIT_V2.5.md §5）。
 * bottom=底部抽屉（Activities 抽屉、Todos 编辑菜单），center=居中卡片（表单/裁剪类）。
 *
 * 约束：
 *   - createPortal 到 body：根治"父级 transform 创建 containing block 吃掉 fixed"
 *     （审计 §3.6——全仓此前仅 ImageCropDialog 做对了）。
 *   - AnimatePresence 在组件内部包条件渲染，exit 才真正播放（审计 B14 根治模式）。
 *   - busy=true 锁死 backdrop / ESC / Android back 三条关闭通道（提交中防误关）。
 *   - z 用 zClass.modal（50）：上面可叠 ConfirmDialog（60）做二段确认。
 *
 * 形状记忆生长 v1（UI_DESIGN_BOLD_V2.5.md §4.3）：originRef 在场时，打开瞬间测一次
 * 触发器矩形，面板从"触发器中心、scale 0.2"长到位，关闭逆向缩回原位——transform 近似。
 * 后续升级为 clip-path 顶点插值（UI_DESIGN_BOLD §6：触发器多边形 → 面板形状的 FLIP
 * morph，顶点 ≤8，首开采样 <45fps 永久降级 scale+fade），本组件 prop 契约保持不变。
 */

export interface SheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** bottom=底部抽屉（默认），center=居中卡片 */
  position?: 'bottom' | 'center';
  title?: string;
  children: ReactNode;
  /** sticky 底部槽：放主操作按钮，内容滚动时恒在视口内 */
  footer?: ReactNode;
  /** 触发器引用：在场时面板从该元素"长出来"，关闭缩回；缺失回退默认动画 */
  originRef?: RefObject<HTMLElement | null>;
  /** 提交中锁：禁用 backdrop / ESC / Android back 关闭 */
  busy?: boolean;
  maxHeightClass?: string;
  /** 顶部 handle 条，仅 bottom 生效 */
  showHandle?: boolean;
  closeOnBackdrop?: boolean;
  /**
   * 强制暗色语境：在 portal 根加 `dark` 类，让面板按 dark: 变体渲染。
   * 用于把弹窗嵌进一个与全局明暗无关的暗色场景（如 thief 频道的 P5 暗房）——
   * 局部 `<div className="dark">` 无法染到 portal 出去的子树，必须由基座自己加。
   */
  forceDark?: boolean;
  /**
   * 重度背景模糊（opt-in）：仪式性弹窗（回归面板等）用 backdrop-blur-md 把身后
   * 页面整体虚化。默认关——存量弹窗保持原遮罩（p5 纯黑幕 / 其余 blur-sm）。
   */
  backdropBlur?: boolean;
  /** 标题右边的一小块（分段切换之类，第 38 批 s）：标题收小一号让位，黄皮右上那块天空贴纸不画 */
  titleSide?: ReactNode;
  /**
   * 贴着面板底边、左右通栏的一块（记账的数字键盘，第 38 批 s）：在 footer 下面，不带内边距也不带分隔线。
   * 底部安全区由它自己留（它的底色要一直铺到屏幕底边）。
   */
  dock?: ReactNode;
  /** 左右内边距 24 → 16：一行要排七个类别的表单用（内容排得满，黄皮右上那块天空贴纸也不画） */
  tight?: boolean;
  /**
   * 弹窗里还有一层（列表 → 某一条）时给它（第 38 批 dd）：标题左边出一个返回箭头，ESC / 安卓返回键也先走它；
   * 点背后空白照旧是整个关掉。
   */
  onBack?: () => void;
}

/** 标题左边那个返回箭头：各皮肤用自己的小块（蓝斜块 / 奶油圆片 / 黑剪纸） */
const BackButton = ({ skin, onClick }: { skin: 'p3' | 'p4' | 'p5' | null; onClick: () => void }) => (
  <button
    type="button" onClick={onClick} aria-label="返回" data-testid="sheet-back"
    className={`grid h-9 w-9 shrink-0 place-items-center transition-transform active:scale-90 ${
      skin === 'p4' ? 'rounded-full bg-[#fff6d0] text-[#131313] dark:bg-[#45307f] dark:text-[#f3ecff]' : skin === 'p5' ? 'bg-[#050505] text-[#f0e9df]' : skin === 'p3' ? '' : 'rounded-full bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
    style={skin === 'p3' ? { background: 'var(--p3r-chip, #e6eff6)', color: 'var(--p3r-blue, #1b57ff)', clipPath: 'polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)' }
      : skin === 'p5' ? { clipPath: 'polygon(3px 0, 100% 3px, calc(100% - 3px) 100%, 0 calc(100% - 3px))' } : undefined}
  >
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap={skin === 'p4' || !skin ? 'round' : 'square'} strokeLinejoin={skin === 'p4' || !skin ? 'round' : 'miter'} aria-hidden><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>
  </button>
);

export const SheetModal = ({
  isOpen,
  onClose,
  position = 'bottom',
  title,
  children,
  footer,
  originRef,
  busy = false,
  maxHeightClass = 'max-h-[90vh]',
  showHandle = true,
  closeOnBackdrop = true,
  forceDark = false,
  backdropBlur = false,
  titleSide,
  dock,
  tight = false,
  onBack,
}: SheetModalProps) => {
  // ESC / 安卓返回键：有上一层就先回上一层，没有才是关掉
  const leave = onBack ?? onClose;
  const titleId = useId();
  // 弹层开着 → 背景动画暂停（遮罩的模糊只算一次，见 ui/overlayPause）
  useOverlayPresence(isOpen);
  const containerRef = useModalA11y(isOpen, leave, { closeOnEscape: !busy });

  /**
   * iOS 键盘留下的文档偏移（第 22 批 · 用户反馈「点空白处退出后，再点 + 面板不在原位」）：
   * 页面都在 #root 里滚、html/body 本身 overflow:hidden，文档层的 scrollY 应恒为 0。可 WKWebView 的键盘
   * 弹起时会把**整个文档**滚上去让输入框露出来；点遮罩关闭，键盘收了、这段滚动量却留着 → 下次 fixed 抽屉按
   * 偏掉的视口定位，看起来往上跑了。关闭时先让输入框失焦（键盘开始收），隔一拍、再隔一拍把文档滚回 0。
   * **打开时不能归零**：autoFocus 的输入框一挂载 WebKit 就把文档滚上去让它露出键盘，这时再归零会把抽屉
   * 又压回键盘底下（模拟器实测）——首次打开本来就靠这一下滚动才看得见输入框。
   */
  /**
   * 键盘避让（第 22 批，细节见 useKeyboardInset）：按键盘高度给遮罩容器加一段底部留白，抽屉贴着键盘顶边，正文超出就内部滚。
   * 遮罩本身仍铺满整屏——第一版把容器整个缩到键盘上方，容器外面没有遮罩，输入法那条半透明工具条就把底下的
   * 日历透出来了（用户看截图发现）。桌面浏览器 visualViewport 不变，等于没这段；键盘收起 inset 归零也回到整屏。
   */
  const kb = useKeyboardInset(isOpen);

  useEffect(() => {
    const resetDocScroll = () => {
      if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
      if (document.documentElement.scrollTop) document.documentElement.scrollTop = 0;
      if (document.body.scrollTop) document.body.scrollTop = 0;
    };
    if (isOpen) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && containerRef.current?.contains(active)) active.blur();
    const t1 = window.setTimeout(resetDocScroll, 80);
    const t2 = window.setTimeout(resetDocScroll, 420);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [isOpen, containerRef]);
  useBackHandler(isOpen, () => {
    if (!busy) leave();
  });

  // 打开瞬间测一次触发器矩形（渲染期只读 DOM，幂等，StrictMode 双调安全）。
  // 偏移存 ref 而非 state：整个打开周期不变，exit 用同一偏移缩回原位。
  const originOffset = useRef<{ x: number; y: number } | null>(null);
  const wasOpen = useRef(false);
  if (isOpen && !wasOpen.current) {
    const el = originRef?.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      // 面板最终中心的近似锚点：center=视口中心；bottom 抽屉高度未知，
      // 按"占据底部约半屏"近似取视口 75% 高度处——v1 只求方向正确，clip-path 版会精确化
      const anchorX = window.innerWidth / 2;
      const anchorY = position === 'center' ? window.innerHeight / 2 : window.innerHeight * 0.75;
      originOffset.current = {
        x: rect.left + rect.width / 2 - anchorX,
        y: rect.top + rect.height / 2 - anchorY,
      };
    } else {
      originOffset.current = null;
    }
  }
  wasOpen.current = isOpen;

  const grow = originOffset.current;
  const panelMotion: { initial: Target; animate: Target; exit: Target } = grow
    ? {
        initial: { x: grow.x, y: grow.y, scale: 0.2, opacity: 0.6 },
        animate: { x: 0, y: 0, scale: 1, opacity: 1 },
        exit: { x: grow.x, y: grow.y, scale: 0.2, opacity: 0 },
      }
    : position === 'bottom'
      ? { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }
      : {
          initial: { opacity: 0, scale: 0.95, x: -12, y: 12 },
          animate: { opacity: 1, scale: 1, x: 0, y: 0 },
          exit: { opacity: 0, scale: 0.95, x: -12, y: 12 },
        };

  const isBottom = position === 'bottom';
  const channel = useUiChannel();
  // forceDark（thief 暗房等场景）下强制回落中性皮肤，避免明亮主题皮肤染进暗色语境
  const isP4 = channel === 'p4' && !forceDark;
  // P3R（蓝频道，p3-modal 设计稿）：浅水面 sheet + 青色斜片把手 + 大黑斜体标题
  const p3 = channel === 'p3' && !forceDark;
  // P5R（红频道，p5-modal 稿）：撕纸顶缘黑衬纸卡 + 星章把手 + 红角贴
  const p5 = channel === 'p5' && !forceDark;
  const padX = tight ? 'px-4' : 'px-6';
  /** 标题旁边还有东西（右边一小块 / 左边返回箭头）：排成一行，标题收小一号 */
  const row = !!titleSide || !!onBack;
  // 有通栏底块时安全区归它留，面板自己不再留（否则键盘底下会露出一条纸色）
  const safeBottom = dock ? '' : 'pb-[var(--app-safe-bottom)]';

  const heading = title && (p5 ? (
    /* P5：标题走勒索信剪报瓷砖（逐字异色穿插 + 微旋转错位）——
       设计稿所有表单顶部的统一制式，不再是平排大字 */
    <h2 id={titleId} className={row ? 'min-w-0' : 'relative z-10 shrink-0 pl-4 pr-12'} style={{ marginTop: row ? -8 : -22, marginBottom: 6 }}>
      <span className="sr-only">{title}</span>
      <P5CollageTitle text={title} size={row ? 28 : 40} star={!row} />
    </h2>
  ) : (
    <h2
      id={titleId}
      // 黄皮顶上骑着一枚硬币：标题整行落到硬币下面，长标题才不会钻进去（第 38 批 cc：有天空贴纸的也一样，六个字以上就碰着了）
      className={`${row ? 'min-w-0 whitespace-nowrap' : `shrink-0 ${padX} ${isP4 ? 'pt-8' : 'pt-4'}`} ${
        isP4
          ? `${row || tight ? '' : 'pr-32'} text-[26px] font-black leading-tight text-[#131313]`
          : p3
            ? 'text-[26px] font-black italic tracking-tight'
            : 'text-lg font-bold text-gray-800 dark:text-white'
      }`}
      style={isP4 ? { fontFamily: 'var(--p4-display-font, serif)' } : p3 ? { color: 'var(--p3r-ink, #0a1230)', fontFamily: '"Noto Sans SC Black", "Velvet Sans SC", sans-serif' } : undefined}
    >
      {title}
      {p3 && <span aria-hidden className="ml-1.5 inline-block h-[10px] w-[13px]" style={{ background: 'var(--p3r-blue, #1b57ff)', clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />}
    </h2>
  ));

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`fixed inset-0 ${zClass.modal} flex ${
            backdropBlur
              ? p5 ? 'bg-black/60 backdrop-blur-md' : 'bg-black/45 backdrop-blur-md'
              // 透明度只有 5 的倍数才有现成的类，别的档位要写方括号：原来的 /72 没生成，红皮肤的弹窗背后一直没压暗（第 38 批 cc）
              : p5 ? 'bg-black/[0.72]' : 'bg-black/55 backdrop-blur-sm'
          } ${forceDark ? 'dark' : ''} ${
            isBottom ? 'items-end justify-center' : 'items-center justify-center'
          }`}
          onClick={() => {
            if (closeOnBackdrop && !busy) onClose();
          }}
          style={kb ? { top: kb.top, paddingBottom: kb.inset } : undefined}
        >

          <motion.div
            ref={containerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            {...panelMotion}
            transition={springSoft}
            onClick={(e) => e.stopPropagation()}
            className={`flex w-full flex-col ${maxHeightClass} ${
              isP4
                ? `relative bg-[color:var(--p4-sheet,var(--ui-bg))] ${
                    isBottom ? `mx-2 mb-2 rounded-[28px] ${safeBottom}` : 'mx-4 max-w-md rounded-[28px]'
                  }`
                : p5
                  ? `p5-reskin relative ${isBottom ? safeBottom : 'mx-4 max-w-md'}`
                : p3
                  ? `p3r-sheet shadow-2xl ${isBottom ? safeBottom : 'mx-4 max-w-md'}`
                  : `bg-white shadow-2xl dark:bg-gray-900 ${
                      isBottom ? `rounded-t-3xl ${safeBottom}` : 'mx-4 max-w-md rounded-2xl'
                    }`
            }`}
            style={{
              ...(isP4
                ? { border: '5px solid var(--p4-sheet-border, #fff6d0)', boxShadow: '0 10px 0 rgba(19, 19, 19, 0.28)' }
                : p5
                  ? { background: 'transparent' }
                : p3
                  ? {
                      background: 'var(--p3r-sheet-grad, linear-gradient(178deg, #fbfdff 0%, #f0f8fc 60%, #e6f3fa 100%))',
                      clipPath: isBottom ? sheetTopClip : 'polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%)',
                    }
                  : {}),
              // 键盘在的时候面板不能比可见区域高；底部抽屉贴着键盘，Home 条的安全区留白这时没意义，去掉（第 22 批）
              ...(kb ? { maxHeight: kb.height - (isBottom ? 0 : 24), ...(isBottom ? { paddingBottom: 0 } : {}) } : {}),
            }}
          >
            {/* P5 壳层（红衬 / 黑壳 / 纸面）：全部走负层绝对定位——
                不在面板本体上上 clip-path，标题瓷砖才能骑到上边框之外。 */}
            {p5 && (
              <>
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: 'translate(-8px, 8px)', background: '#c00008', zIndex: -1, clipPath: isBottom ? P5_SHEET_OUTER : P5_CARD_OUTER }}
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{ background: '#050505', zIndex: -1, clipPath: isBottom ? P5_SHEET_OUTER : P5_CARD_OUTER }}
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{ background: '#f0e9df', zIndex: -1, clipPath: isBottom ? P5_SHEET_INNER : P5_CARD_INNER }}
                />
              </>
            )}
            {/* p4-redraw modal v3：贴纸装饰 —— 顶部橙硬币、角落蓝/黄星闪、右上天空花瓣块 */}
            {isP4 && (
              <>
                <div
                  aria-hidden
                  className="pointer-events-none absolute -top-8 left-1/2 -ml-8 h-16 w-16 rounded-full border-4 border-[#fff6d0]"
                  style={{ background: 'radial-gradient(circle at 50% 40%, #ffcf3f 0 42%, var(--p4-orange, #f9a11b) 43% 100%)' }}
                >
                  <P4Sparkle size={22} color="#ffffff" className="absolute left-1/2 top-1/2 -ml-3 -mt-3" />
                </div>
                {!row && !tight && <div
                  aria-hidden
                  className="pointer-events-none absolute right-4 top-3 h-14 w-24 overflow-hidden rounded-2xl opacity-95"
                  style={{ background: 'linear-gradient(200deg, var(--p4-sky-deep, #2196e0) 0%, var(--p4-sky, #8fd0f4) 60%, #e8f6ff 100%)' }}
                >
                  <div className="absolute left-3 top-7 h-4 w-14 rounded-full bg-white/95" style={{ filter: 'blur(1px)' }} />
                  <div className="absolute left-9 top-4 h-3 w-10 rounded-full bg-white/80" style={{ filter: 'blur(1.5px)' }} />
                  <P4Flower size={40} color="var(--ui-bg)" className="absolute -right-2 top-2" />
                </div>}
                <P4Sparkle size={22} color="var(--ui-accent)" className="pointer-events-none absolute -left-2.5 top-16" />
                <P4Sparkle size={24} color="var(--ui-accent)" className="pointer-events-none absolute -bottom-2 -right-1.5" />
                <P4Sparkle size={16} color="var(--p4-orange, #f9a11b)" className="pointer-events-none absolute -bottom-2.5 left-8" />
              </>
            )}
            {isBottom && showHandle && !isP4 && (
              p5 ? (
                <div aria-hidden className="relative mx-auto mt-2.5 flex h-[15px] w-[68px] shrink-0 items-center justify-center" style={{ background: '#050505', clipPath: 'polygon(6% 45%, 20% 0, 100% 20%, 88% 100%, 0 90%)' }}>
                  <span className="h-[3px] w-8" style={{ background: '#f0e9df' }} />
                </div>
              ) : p3 ? (
                <div aria-hidden className="relative mx-auto mt-5 flex h-[18px] w-[86px] shrink-0 items-center justify-center" style={{ background: 'var(--p3r-cyan, #35d1e8)', clipPath: 'polygon(0 55%, 18% 0, 100% 30%, 82% 100%)' }}>
                  <span className="h-[3px] w-8 bg-white" />
                </div>
              ) : (
              <div aria-hidden className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-gray-300 dark:bg-gray-600" />
              )
            )}
            {heading && (row ? (
              <div className={`relative z-10 flex shrink-0 items-center justify-between gap-3 pb-1.5 ${padX} ${isP4 ? 'pt-8' : p5 ? '' : 'pt-3'}`}>
                {onBack ? <div className="flex min-w-0 items-center gap-2.5"><BackButton skin={isP4 ? 'p4' : p5 ? 'p5' : p3 ? 'p3' : null} onClick={onBack} />{heading}</div> : heading}
                {titleSide}
              </div>
            ) : heading)}
            <div data-sheet-body className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${padX} ${heading && row ? (tight ? 'pb-3 pt-1.5' : 'pb-4 pt-2.5') : tight ? 'pb-3 pt-3' : 'py-4'} ${p5 ? 'relative' : ''}`}>
              {children}
            </div>
            {footer && (
              <div className={`shrink-0 ${padX} py-3 ${isP4 || p5 ? '' : 'border-t border-gray-100 dark:border-gray-800'} ${p5 ? 'relative' : ''}`}>
                {footer}
              </div>
            )}
            {dock && <div className="relative shrink-0">{dock}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
