/**
 * SheetModal —— 标准弹窗 / 抽屉（UI_AUDIT_V2.5.md §5）。表单、列表、详情都用它；一句话加两三个选项用 ConfirmDialog。
 * bottom=底部抽屉，center=居中卡片。画法按频道换（ui/dialog/sheetSkins.tsx），表单控件的皮在 ui/forms.css。
 *
 * 约束：
 *   - createPortal 到 body：根治"父级 transform 创建 containing block 吃掉 fixed"
 *     （审计 §3.6——全仓此前仅 ImageCropDialog 做对了）。
 *   - AnimatePresence 在组件内部包条件渲染，exit 才真正播放（审计 B14 根治模式）。
 *   - busy=true 锁死 backdrop / ESC / Android back / 关闭键 / 下拉（提交中防误关）。
 *   - z 用 zClass.modal（50）：上面可叠 ConfirmDialog（60）做二段确认。
 *   - 蓝频道的面板是深蓝色，里面整块走深色语境（.p3-sea + .dark）：内容用 dark: 变体和 --p3r-* 变量就会自己跟上。
 *
 * 形状记忆生长（UI_DESIGN_BOLD_V2.5.md §4.3）：originRef 在场时，打开瞬间测一次触发器矩形，
 * 面板从"触发器中心、scale 0.2"长到位，关闭逆向缩回原位。
 */
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls, useIsPresent, type Target, type TargetAndTransition, type Transition } from 'motion/react';
import { paced, springSoft } from '@/utils/motion';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { ChannelScope } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import type { KeyboardInset } from '@/utils/useKeyboardInset';
import { useDialogBase, useDialogSkin } from '@/ui/dialog/base';
import { usePageDialog } from '@/ui/pageLive';
import { SheetBack, SheetHead } from '@/ui/dialog/sheetSkins';

export interface SheetModalProps {
  isOpen: boolean;
  /** how：点了遮罩或关闭键 / 按了 ESC、返回键 / 往下拖。只有「点了才算数」的弹窗才需要看它 */
  onClose: (how: 'tap' | 'key' | 'drag') => void;
  /** bottom=底部抽屉（默认），center=居中卡片 */
  position?: 'bottom' | 'center';
  title?: string;
  children: ReactNode;
  /** 底部槽：放主操作按钮，内容滚动时恒在视口内 */
  footer?: ReactNode;
  /** 触发器引用：在场时面板从该元素"长出来"，关闭缩回；缺失回退默认动画 */
  originRef?: RefObject<HTMLElement | null>;
  /** 提交中锁：禁用一切关闭方式 */
  busy?: boolean;
  maxHeightClass?: string;
  /** 顶部把手（仅素的那套画；三个频道靠标题条往下拉也能关） */
  showHandle?: boolean;
  closeOnBackdrop?: boolean;
  /**
   * 强制暗色语境：在 portal 根加 `dark` 类，让面板按 dark: 变体渲染，并回落到素的画法。
   * 用于把弹窗嵌进一个与全局明暗无关的暗色场景（如大事件结算屏）——
   * 局部 `<div className="dark">` 无法染到 portal 出去的子树，必须由基座自己加。
   */
  forceDark?: boolean;
  /** 仪式性的弹窗（回归面板、愿望实现）：身后那一屏再暗一档 */
  deepVeil?: boolean;
  /** 身后那一屏就是要看的东西（标题画面上挑频道）：不压暗 */
  seeThrough?: boolean;
  /** 标题右边的一小块（分段切换之类，第 38 批 s）：在场时不画关闭键；两样都要就把 closable 写上 */
  titleSide?: ReactNode;
  /**
   * 贴着面板底边、左右通栏的一块（记账的数字键盘，第 38 批 s）：在 footer 下面，不带内边距也不带分隔线。
   * 底部安全区由它自己留（它的底色要一直铺到屏幕底边）。
   */
  dock?: ReactNode;
  /** 左右内边距 24 → 16：一行要排七个类别的表单用 */
  tight?: boolean;
  /** 右上角的关闭键，默认有标题就画；内容里自己带关闭按钮的传 false */
  closable?: boolean;
  /** 垫在底下的英文大字（蓝、黄），不传用默认的 */
  ghost?: string;
  /** 内容就是一列选项（PickList）：黄的不铺浅色卡片，红的不铺纸面 */
  list?: boolean;
  /**
   * 整屏换个场子：talk = 聊天（黄的卡片换成客厅车厢，红的纸面换成整块红），样子在 components/talk/talk.css；
   * rite / final = 战场的显形仪式（final 是顶阙，镀金），样子在 components/battle/rite/rite.css
   */
  stage?: 'talk' | 'rite' | 'final';
  /**
   * 弹窗里还有一层（列表 → 某一条）时给它（第 38 批 dd）：标题左边出一个返回箭头，ESC / 安卓返回键也先走它；
   * 点背后空白照旧是整个关掉。
   */
  onBack?: () => void;
}

const ENTER: Record<UIChannel, { from: Target; to: Transition }> = {
  // 蓝：从左下角斜着切进来，不回弹；黄：圆盘从底下升起来；红：带着角度拍上来，过冲一点
  p3: { from: { x: '-22%', y: '92%' }, to: { duration: 0.28, ease: [0.16, 1, 0.3, 1] } },
  p4: { from: { y: '100%' }, to: { duration: 0.26, ease: [0.2, 0.9, 0.25, 1] } },
  p5: { from: { y: '100%', rotate: 5 }, to: { type: 'spring', damping: 21, stiffness: 340 } },
  neutral: { from: { y: '100%' }, to: springSoft },
};

const Sheet = ({ p, skin, box, kb, grow, titleId }: {
  p: SheetModalProps; skin: UIChannel; box: RefObject<HTMLDivElement | null>; kb: KeyboardInset | null; grow: { x: number; y: number } | null; titleId: string;
}) => {
  const { onClose, position = 'bottom', title, children, footer, busy = false, maxHeightClass = 'max-h-[90vh]', showHandle = true, closeOnBackdrop = true, forceDark = false, deepVeil = false, seeThrough = false, titleSide, onBack, dock, tight = false, closable = !!title && !titleSide, ghost, list = false, stage } = p;
  const here = useIsPresent();
  // 正文一行行滑进来只在打开时播；多步的弹窗换一步，新内容不用再等一遍
  const [fresh, setFresh] = useState(true);
  useEffect(() => { const id = window.setTimeout(() => setFresh(false), 600); return () => window.clearTimeout(id); }, []);
  const bold = useBoldness();
  const drag = useDragControls();
  const bottom = position === 'bottom';
  const move: { initial: Target; animate: Target; exit: TargetAndTransition } = !bold
    // x / y 这些也要写：抽屉正升到一半时动效可能被降档（低端机的帧率守护），不写就停在半路，底部按钮在屏幕外
    ? { initial: { opacity: 0 }, animate: { opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }, exit: { opacity: 0 } }
    : grow
      ? { initial: { x: grow.x, y: grow.y, scale: 0.2, opacity: 0.6 }, animate: { x: 0, y: 0, scale: 1, opacity: 1 }, exit: { x: grow.x, y: grow.y, scale: 0.2, opacity: 0 } }
      : bottom
        ? { initial: ENTER[skin].from, animate: { x: 0, y: 0, rotate: 0 }, exit: { y: '104%', transition: paced({ duration: 0.2, ease: [0.5, 0, 0.9, 0.5] }) } }
        : { initial: { opacity: 0, scale: skin === 'p5' ? 1.3 : 0.92, x: -12, y: 12, rotate: skin === 'p5' ? 5 : 0 }, animate: { opacity: 1, scale: 1, x: 0, y: 0, rotate: 0 }, exit: { opacity: 0, scale: 0.94, x: -12, y: 12, transition: paced({ duration: 0.14 }) } };
  /** 按住标题条往下拉就关（只在底部抽屉；按在按钮、输入框上不算） */
  const pull = (e: PointerEvent) => { if (bottom && !busy && bold && !(e.target as HTMLElement).closest('button, a, input, select, textarea, [role="slider"], [role="switch"]')) drag.start(e); };
  // 有通栏底块时安全区归它留，面板自己不再留（否则键盘底下会露出一条底色）；键盘在的时候 Home 条的留白也没意义
  const safe = bottom && !dock && !kb ? 'pb-[var(--app-safe-bottom)]' : '';

  // 遮罩单独一层淡入淡出：和面板套在一起淡的话，面板滑进来的头两帧是半透明的
  return (
    <div
      className={`vs vs-${skin} vs-${position} ${list ? 'vs-list' : ''} ${stage === 'final' ? 'vs-rite vs-final' : stage ? `vs-${stage}` : ''} fixed inset-0 ${zClass.modal} flex justify-center ${bottom ? 'items-end' : 'items-center'} ${skin === 'p3' ? 'p3-sea dark' : forceDark ? 'dark' : ''}`}
      data-form={skin === 'neutral' ? 'plain' : skin} data-out={here ? undefined : ''} data-still={bold ? undefined : ''} data-fresh={fresh ? '' : undefined} data-tight={tight || undefined}
      onClick={() => { if (closeOnBackdrop && !busy) onClose('tap'); }}
      style={kb ? { top: kb.top, paddingBottom: kb.inset } : undefined}
    >
      <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className={`vs-veil ${deepVeil ? 'vs-veil-deep' : seeThrough ? 'vs-veil-clear' : ''}`} />
      <motion.div
        ref={box as RefObject<HTMLDivElement>} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined}
        {...move} transition={grow || !bottom ? springSoft : bold ? paced(ENTER[skin].to) : { duration: 0.15 }}
        drag={bottom && bold ? 'y' : false} dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.9 }}
        onDragEnd={(_, i) => { if (!busy && (i.offset.y > 110 || i.velocity.y > 650)) onClose('drag'); }}
        onClick={(e) => e.stopPropagation()}
        className={`vs-panel ${maxHeightClass} ${safe} ${skin === 'p5' ? 'p5-reskin' : ''}`}
        // 键盘在的时候面板不能比可见区域高（第 22 批）
        style={kb ? { maxHeight: kb.height - (bottom ? 0 : 24) } : undefined}
      >
        <SheetBack skin={skin} ghost={ghost} title={title} width={bottom ? Math.min(window.innerWidth, 560) : Math.min(window.innerWidth - 32, 448)} sided={!!titleSide} />
        <div className="vs-grip" onPointerDown={pull}>
          {skin === 'neutral' && bottom && showHandle && <div aria-hidden className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-gray-300 dark:bg-gray-600" />}
          <SheetHead skin={skin} title={title} titleId={titleId} side={titleSide} onBack={onBack} onClose={() => onClose('tap')} busy={busy} closable={closable} center={!bottom} />
        </div>
        <div className="vs-body" data-sheet-body>{children}</div>
        {footer && <div className="vs-foot">{footer}</div>}
        {dock && <div className="relative shrink-0">{dock}</div>}
      </motion.div>
    </div>
  );
};

export const SheetModal = (props: SheetModalProps) => {
  const { isOpen: wanted, onClose, onBack, position = 'bottom', originRef, busy = false, forceDark = false } = props;
  const titleId = useId(), isOpen = usePageDialog(wanted);
  const { ref, kb } = useDialogBase(isOpen, () => (onBack ? onBack() : onClose('key')), busy);
  const skin = useDialogSkin(forceDark);

  // 打开瞬间测一次触发器矩形（渲染期只读 DOM，幂等，StrictMode 双调安全）。
  // 偏移存 ref 而非 state：整个打开周期不变，exit 用同一偏移缩回原位。
  const origin = useRef<{ x: number; y: number } | null>(null);
  const was = useRef(false);
  if (isOpen && !was.current) {
    const r = originRef?.current?.getBoundingClientRect();
    // 面板最终中心的近似锚点：center=视口中心；bottom 抽屉高度未知，按"占据底部约半屏"近似取视口 75% 高度处
    origin.current = r ? { x: r.left + r.width / 2 - window.innerWidth / 2, y: r.top + r.height / 2 - window.innerHeight * (position === 'center' ? 0.5 : 0.75) } : null;
  }
  was.current = isOpen;

  return createPortal(
    <ChannelScope.Provider value={skin}>
      <AnimatePresence>
        {isOpen && <Sheet key="sheet" p={props} skin={skin} box={ref} kb={kb} grow={origin.current} titleId={titleId} />}
      </AnimatePresence>
    </ChannelScope.Provider>,
    document.body,
  );
};
