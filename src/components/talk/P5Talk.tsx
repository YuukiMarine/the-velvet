/**
 * 红频道的聊天件：手绘头像框、尖角气泡、串起整段对话的黑折线，外加三个频道共用的「甩上来」入场。
 * 助手窗口和谏言共用一份。轮廓照用户手绘的 tx.svg / dhk.svg 转译，改形状前先对照原稿。
 */
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { BubbleMark, type MarkChannel } from '@/components/p5r/kit';

/* ── 头像框（照用户手绘 tx.svg 转译）────────────────────────
   原稿是两条带洞的路径：外黑环 + 内白环，两圈各自是歪的四边形。
   这里把三圈轮廓（黑外 / 白中 / 照面）归一化为百分比多边形，
   三层同框叠放，露出来的就是两道宽窄不一的不规则环。bbox 103.12×91.56。 */
const P5_AV_BLACK = 'polygon(0 0, 84.9% 7.3%, 100% 88.3%, 26.7% 100%)';
const P5_AV_WHITE = 'polygon(11.6% 7.3%, 81.9% 11.7%, 92.7% 83%, 30.6% 91.8%)';
const P5_AV_FACE = 'polygon(16.1% 10.3%, 80.6% 14.3%, 88.7% 79.9%, 32.3% 89.2%)';

/** P5 头像壳：黑外环 → 白环 → 照面（内容居中） */
export const P5Avatar = ({ size = 38, children }: { size?: number; children: React.ReactNode }) => (
  <span
    className="relative mt-0.5 flex shrink-0 items-center justify-center"
    style={{ width: size, height: size * (91.56 / 103.12) }}
  >
    <span aria-hidden className="absolute inset-0" style={{ background: '#050505', clipPath: P5_AV_BLACK }} />
    <span aria-hidden className="absolute inset-0" style={{ background: 'var(--p5-paper, #f0e9df)', clipPath: P5_AV_WHITE }} />
    <span aria-hidden className="absolute inset-0" style={{ background: '#050505', clipPath: P5_AV_FACE }} />
    {/* 内容层满框：上传照片靠 absolute inset-0 铺满，剪影仍居中 */}
    <span className="relative flex h-full w-full items-center justify-center overflow-hidden text-[color:var(--p5-red,#c00008)]" style={{ clipPath: P5_AV_FACE }}>{children}</span>
  </span>
);

/* ── 对话框（照用户手绘 dhk.svg 转译）──────────────────────
   原稿：白多边形（描边）+ 黑多边形（面），左缘一个尖刺尾。bbox 241.16×61.17。
   缩放口径：X 用 px（尾巴与右缘斜刀口尺寸恒定，气泡变宽不会把尾巴拉长），
   Y 用 %（随行数等比）—— 这样样式比例在任意尺寸下都立得住。 */
/* 缩放口径（修正版）：Y 不再用 %——百分比会让白描边的厚度随气泡变高而等比变粗
   （用户上报：气泡高时白边过大），长文时更会把尾巴拉成巨刺。
   改成三种锚定：顶边离顶 px / 底边离底 px / 尾巴锚在垂直中心 ±px。
   于是描边厚度与尾巴尺寸在任意宽高下恒定，只有身体面积在长。 */
const BUB_EDGE_L = 'polygon(0 calc(50% + 6.1px), 22.8px calc(50% - 14.4px), 24px calc(50% - 7.8px), 30.5px calc(50% - 11.4px), 39.3px 2.5px, 100% 0, calc(100% - 36.8px) 100%, 13.3px calc(100% - 9.3px), 23.7px calc(50% + 7.6px), 15.3px calc(50% + 11.6px), 12.8px calc(50% + 4.9px))';
const BUB_FACE_L = 'polygon(6.2px calc(50% + 2.4px), 20px calc(50% - 8.9px), 22.7px calc(50% - 3.3px), 32.8px calc(50% - 6.9px), 40.8px 9px, calc(100% - 18.3px) 4.2px, calc(100% - 38px) calc(100% - 6.2px), 20.7px calc(100% - 14.8px), 27px calc(50% + 5.4px), 17.3px calc(50% + 8.8px), 15.3px 50%)';
/* 右尾版 = 水平镜像（x → 100% - x） */
const BUB_EDGE_R = 'polygon(100% calc(50% + 6.1px), calc(100% - 22.8px) calc(50% - 14.4px), calc(100% - 24px) calc(50% - 7.8px), calc(100% - 30.5px) calc(50% - 11.4px), calc(100% - 39.3px) 2.5px, 0 0, 36.8px 100%, calc(100% - 13.3px) calc(100% - 9.3px), calc(100% - 23.7px) calc(50% + 7.6px), calc(100% - 15.3px) calc(50% + 11.6px), calc(100% - 12.8px) calc(50% + 4.9px))';
const BUB_FACE_R = 'polygon(calc(100% - 6.2px) calc(50% + 2.4px), calc(100% - 20px) calc(50% - 8.9px), calc(100% - 22.7px) calc(50% - 3.3px), calc(100% - 32.8px) calc(50% - 6.9px), calc(100% - 40.8px) 9px, 18.3px 4.2px, 38px calc(100% - 6.2px), calc(100% - 20.7px) calc(100% - 14.8px), calc(100% - 27px) calc(50% + 5.4px), calc(100% - 17.3px) calc(50% + 8.8px), calc(100% - 15.3px) 50%)';

/**
 * BubbleIn —— 气泡首次出现的入场（三频道共用）：
 * 从下方 60° 逆时针转回正位，同时透明度 0→1；旋转轴取气泡尾巴那侧的底角，
 * 所以看上去是“从头像那头甩上来”。缓动非线性（过冲一点再回收）。D0 直接终态。
 */
/** 角标落位（气泡右上角）：逐频道微调以贴合各自的轮廓 */
const MARK_POS: Record<MarkChannel, React.CSSProperties> = {
  p5: { right: 6, top: -10, zIndex: 3 },
  p4: { right: 2, top: -7, zIndex: 3 },
  p3: { right: 4, top: -9, zIndex: 3 },
};

export const BubbleIn = ({ side, mark, markCh, still = false, children }: {
  side: 'cat' | 'user';
  mark?: '!' | '?' | null;
  markCh?: MarkChannel;
  /** 打开时就在的那几条：直接站好，不一起甩 */
  still?: boolean;
  children: React.ReactNode;
}) => {
  const anim = useBoldness() && !still;
  return (
    <motion.div
      // max-w 必须挂在这层：挂在内层时百分比参照的是“内容宽”，会把短气泡挤成一列字。
      // AI 泡外面还有一层（挂「想起了…」小注），86% 挂在那层、这里只占满它——
      // 86% 写在这层时参照的是外层按内容收缩出来的宽度，每泡只剩自己宽度的 86%，「10:00」被折成两行（第 33 批）
      className={`relative min-w-0 ${side === 'cat' ? 'max-w-full' : 'max-w-[86%]'}`}
      style={{ transformOrigin: side === 'cat' ? '0% 100%' : '100% 100%' }}
      initial={anim ? { rotate: 60, opacity: 0 } : false}
      animate={{ rotate: 0, opacity: 1 }}
      transition={{ duration: 0.52, ease: [0.18, 1.3, 0.32, 1] }}
    >
      {/* 角标画在这层：气泡本体带 clip-path，放在内部会被裁成半截 */}
      {mark && (
        <BubbleMark
          mark={mark}
          channel={markCh ?? 'p5'}
          size={23}
          // 逐频道微调：气泡轮廓不同（p5 右缘内斜 / p4 大圆角 / p3 平行四边形），
          // 统一偏移会有的贴着、有的悬空
          style={MARK_POS[markCh ?? 'p5']}
        />
      )}
      {children}
    </motion.div>
  );
};

/** P5 气泡：描边层 + 面层两张多边形叠放，文字避开尾巴与斜刀口 */
export const P5Bubble = ({ side, children }: { side: 'cat' | 'user'; children: React.ReactNode }) => {
  const left = side === 'cat';
  return (
    <div className="relative" style={{ minHeight: 62 }} data-spine-at="">
      <span aria-hidden className="absolute inset-0" style={{ background: left ? 'var(--p5-paper, #f0e9df)' : '#050505', clipPath: left ? BUB_EDGE_L : BUB_EDGE_R }} />
      <span aria-hidden className="absolute inset-0" style={{ background: left ? '#050505' : 'var(--p5-paper, #f0e9df)', clipPath: left ? BUB_FACE_L : BUB_FACE_R }} />
      <div
        // 圆体只有一档字重；它缺的字会落到黑体上，那边要是也给粗体，一句话里就会冒出几个特别黑的字
        className={`relative flex min-h-[62px] items-center whitespace-pre-wrap text-[15.4px] font-medium leading-relaxed ${
          left ? 'pl-[51px] pr-[35px] text-[color:var(--p5-paper,#f0e9df)]' : 'pl-[35px] pr-[51px] text-[#050505]'
        }`}
        // overflowWrap:anywhere：用户粘一千字无空格长串时不会把气泡撞爆
        style={{ paddingTop: 13, paddingBottom: 15, overflowWrap: 'anywhere', wordBreak: 'break-word' }}
      >
        {children}
      </div>
    </div>
  );
};

/** 离容器内容顶端多远：不看外框，气泡进场时正转着 */
const topIn = (host: HTMLElement, el: HTMLElement): number => {
  let y = 0;
  for (let e: HTMLElement | null = el; e && e !== host; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
  return y;
};

/**
 * P5Spine —— p5-navigator 稿的黑色生长折线脊。
 *
 * 沿消息流从上往下走一条粗黑折线，每条消息在它自己那侧（猫左 / 用户右）
 * 提供一个拐点，于是整条线在左右之间 zigzag。线画在消息列内部的绝对层，
 * 所以会随列表一起滚动；新消息到达时用非线性缓动把 pathLength 从旧值
 * 长到新值（“延伸到对话框处”）。装饰件：aria-hidden + 不吃指针。
 */
export const P5Spine = ({ containerRef, count, phase }: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  count: number;
  phase: string;
}) => {
  const anim = useBoldness();
  const [geo, setGeo] = useState<{ w: number; h: number; d: string }>({ w: 0, h: 0, d: '' });

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const measure = () => {
      const rows = Array.from(host.querySelectorAll<HTMLElement>('[data-spine-side]'));
      const hostBox = host.getBoundingClientRect();
      const w = host.clientWidth;
      // 画布高度必须量「内容」而不是 scrollHeight：本 svg 是 absolute 子元素，
      // 它自己就参与 scrollHeight，一旦拿 scrollHeight 反过来设自己的高度就形成棘轮
      // ——只增不减，滚到底会多出越来越大的一块空白（用户上报"自动留空半个屏幕"）。
      const kids = Array.from(host.children).filter((c) => c.tagName.toLowerCase() !== 'svg');
      const lastKid = kids[kids.length - 1] as HTMLElement | undefined;
      const contentH = lastKid
        ? lastKid.getBoundingClientRect().bottom - hostBox.top + host.scrollTop
        : host.clientHeight;
      const h = Math.max(Math.ceil(contentH), host.clientHeight);
      if (rows.length === 0 || w === 0) {
        setGeo((g) => (g.w === w && g.h === h && g.d === '' ? g : { w, h, d: '' }));
        return;
      }
      const pts: Array<[number, number]> = [];
      rows.forEach((row) => {
        const side = row.dataset.spineSide;
        // 对准气泡的尖角：气泡下面还会挂「想起了几件事」这类便签，按整行取中会偏下去，最后一条还会拖出一截竖线。
        // 用 offsetTop 而不是外框：气泡进场时正转着，外框是歪的
        const at = Array.from(row.querySelectorAll<HTMLElement>('[data-spine-at]')).pop() ?? row;
        const y = topIn(host, at) + at.offsetHeight / 2;
        // 拐点靠到气泡那侧的内侧（留出头像宽度）
        const x = side === 'user' ? w - 26 : 26;
        pts.push([x, y]);
      });
      // 只从顶部接一段进来；末端**不**再往下拖垂直段（用户：停下来那根竖线不要）。
      // 同侧连着多条时，相邻拐点 x 相同，自然就是一段竖向延伸——这是要的。
      // 头一条是对方说的、气泡又很高时，尖角离头像很远：从头像背后接出来，不留一截悬空的黑块
      const first = pts[0], from = rows[0].dataset.spineSide === 'cat' ? Math.min(first[1] - 44, topIn(host, rows[0]) + 34) : first[1] - 44;
      const all: Array<[number, number]> = [[first[0], Math.max(0, from)], ...pts];
      const d = all.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      // 几何没变就不 setState：measure 由 ResizeObserver 驱动，无脑 setState 会
      // 触发「重渲染 → svg 尺寸变 → RO 再触发」的抖动（用户上报的卡顿来源之一）
      setGeo((g) => (g.w === w && g.h === h && g.d === d ? g : { w, h, d }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    // 容器自己的尺寸不随内容变：点开「想起了几件事」、图片载完把某一条撑高，要靠每一条自己来报
    Array.from(host.children).forEach((c) => { if (c.tagName.toLowerCase() !== 'svg') ro.observe(c); });
    const t = window.setTimeout(measure, 260); // 等气泡入场动画落定再量一次
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, [containerRef, count, phase]);

  if (!geo.d) return null;
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute left-0 top-0"
      width={geo.w}
      height={geo.h}
      viewBox={`0 0 ${geo.w} ${geo.h}`}
      style={{ zIndex: 0 }}
    >
      {/* 暗红错位影（与气泡硬影同语言） */}
      <path d={geo.d} fill="none" stroke="#6d0000" strokeWidth={19} strokeLinejoin="miter" strokeLinecap="butt" strokeMiterlimit={12} transform="translate(5 6)" />
      <motion.path
        key={count}
        d={geo.d}
        fill="none"
        stroke="#050505"
        strokeWidth={19}
        strokeLinejoin="miter"
        strokeMiterlimit={12}
        strokeLinecap="butt"
        initial={anim ? { pathLength: 0.82 } : false}
        animate={{ pathLength: 1 }}
        // 非线性：先猛窜再收尾（稿上折线“甩”到位的手感）
        transition={{ duration: 0.92, ease: [0.16, 1.06, 0.3, 1] }}
      />
    </svg>
  );
};
