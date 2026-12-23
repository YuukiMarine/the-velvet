/**
 * FateDrawSheet — 抽签仪式（TASKS_MERGE_PRD §4.2，决策短路的转世）。
 *
 * 纯单抽（D1）：闸门（来源开关+池数）→ 洗牌（卡背抖动 + 弹幕环境层）→ 翻面揭示
 * → 去完成 / 再想想（零惩罚，但该条目当日沉底）。bold 降级直出揭示相。
 * 三层：舞台（打开就铺满，洗牌和翻面都在上面演）→ 闸门那张标准抽屉 → 弹幕（要飘在抽屉的遮罩上面，云端的才长按得到）。
 * 四频道舞台：p5=剪报占卜台（黑红+纸牌硬影）/ p4=深夜演播厅（紫黑+黄管）/
 * p3=深海水面（藏青+青斜）/ neutral=靛蓝虚空。舞台自带暗色，明暗模式免疫。
 * 弹幕环境层 = 官方种子池 + 云端已过审（listApprovedDanmaku，离线静默回退）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { useBoldness } from '@/utils/boldness';
import { useUiChannel } from '@/ui/useUiChannel';
import { triggerSuccessFeedback, triggerLevelFeedback } from '@/utils/feedback';
import { TERMINAL_DANMAKU_SEEDS } from '@/constants/terminalDanmaku';
import { fillDanmaku, listApprovedDanmaku, type DanmakuItem } from '@/services/danmaku';
import { DanmakuLayer } from '@/components/danmaku/DanmakuLayer';
import { SheetModal } from '@/components/SheetModal';
import { useDialogBase } from '@/ui/dialog/base';
import { AltButton, Chips, SheetActions } from '@/ui/dialog/parts';
import { copyText } from '@/i18n/core';
import { cloudEnabled } from '@/services/pocketbase';
import { zClass } from '@/utils/zIndex';
import type { FateCandidate } from '@/types';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Phase = 'gate' | 'spin' | 'reveal';

const KIND_META: Record<FateCandidate['kind'], { tag: string; hint: string }> = {
  todo: { tag: '今日待办', hint: '可能性的辉光折射出了新的方向' },
  wish: { tag: '愿望纸片', hint: '接住就转正成今天的任务，纸片功成身退' },
  history: { tag: '旧日回响', hint: '你做过的事，再做一次不需要勇气' },
  quest: { tag: '今日委托', hint: '委托板今天给的新鲜事，接住就进今日任务' },
};

/** 旧事的来由（第 17 批）：「这两个月做过 4 次，上次是 9 天前」——「再做一次」才读得通 */
const historyReason = (c: FateCandidate): string | null =>
  c.kind === 'history' && c.historyDays && c.lastDaysAgo !== undefined
    ? `这两个月做过 ${c.historyDays} 次，上次是 ${c.lastDaysAgo} 天前，再做一次不需要勇气`
    : null;

const SOURCES: Array<{ value: FateCandidate['kind']; label: string }> = [
  { value: 'todo', label: '今日待办' }, { value: 'wish', label: '愿望' }, { value: 'history', label: '旧事' }, { value: 'quest', label: '委托' },
];

/** 频道舞台皮：舞台恒暗（仪式层通用语言），差分在纸/管/水的材质上 */
interface StageSkin {
  stage: string;
  /** 舞台纹理层（半调/扫描线/水点），可空 */
  texture?: { backgroundImage: string; backgroundSize?: string; opacity: number };
  cardBack: { className: string; style: React.CSSProperties; glyph: string };
  reveal: { panel: string; panelStyle?: React.CSSProperties; tag: string; tagStyle?: React.CSSProperties; title: string; titleFont?: string; hint: string; sub: string };
  /** 牌下面那排标准按钮：红 / 黄的「取消」本来是黑的，在黑舞台上看不见，换成纸色 */
  foot?: string;
  danmaku: string;
}

const SKINS: Record<'p5' | 'p4' | 'p3' | 'neutral', StageSkin> = {
  // 红 · 剪报占卜台：黑红舞台 + 纸牌黑描边硬影 + 红章
  p5: {
    stage: 'radial-gradient(circle at 50% 16%, #2b070b 0%, #17040a 52%, #060203 100%)',
    texture: { backgroundImage: 'radial-gradient(circle, rgba(230,0,18,0.18) 1.2px, transparent 1.7px)', backgroundSize: '9px 9px', opacity: 0.5 },
    cardBack: {
      className: 'border-[3px] border-[#050505]',
      style: { background: 'var(--p5-paper, #f0e9df)', boxShadow: '5px 6px 0 rgba(0,0,0,0.55)' },
      glyph: 'text-[color:rgba(var(--p5-red-rgb,192,0,8),0.7)]',
    },
    reveal: {
      panel: 'border-[3px] border-[#050505] bg-[color:var(--p5-paper,#f0e9df)] px-5 pb-6 pt-5',
      panelStyle: { boxShadow: '9px 10px 0 rgba(0,0,0,0.55)', clipPath: 'polygon(0 1.5%, 100% 0, 99% 100%, 1% 98.5%)' },
      tag: 'inline-block border-2 border-[#050505] bg-[color:var(--p5-red,#c00008)] px-2.5 py-1 text-xs font-black tracking-wide text-white',
      tagStyle: { transform: 'rotate(-2.5deg)' },
      title: 'mt-3 break-words text-xl font-black italic leading-snug text-[#131313]',
      titleFont: '"Noto Sans SC Black", "Velvet Sans SC", sans-serif',
      hint: 'mt-2.5 text-xs font-bold leading-relaxed text-[#131313]/60',
      sub: 'mt-1 text-xs font-bold text-[color:var(--p5-red,#c00008)]',
    },
    foot: '[--fb-back:var(--p5-paper, #f0e9df)] [--fb-back-ink:#050505]',
    danmaku: 'text-xs font-bold text-[color:rgba(var(--p5-paper-rgb,240,233,223),0.25)]',
  },
  // 黄 · 深夜演播厅：紫黑舞台 + 黑管黄边卡背 + 黄纸揭示
  p4: {
    stage: 'radial-gradient(circle at 50% 14%, #241542 0%, #150b2c 55%, #08040f 100%)',
    texture: { backgroundImage: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 4px)', opacity: 0.8 },
    cardBack: {
      className: 'rounded-[14px] border-[3px] border-[color:var(--p4-sun,#ffe100)]',
      style: { background: '#131313', boxShadow: '0 8px 0 rgba(0,0,0,0.5)' },
      glyph: 'text-[color:rgba(var(--p4-sun-rgb,255,225,0),0.6)]',
    },
    reveal: {
      panel: 'p4-onlight rounded-[20px] border-[3px] border-[#131313] bg-[color:var(--p4-paper,#fff7b0)] px-5 pb-6 pt-5',
      panelStyle: { boxShadow: '0 7px 0 #ff9a00' },
      tag: 'inline-block rounded-full border-2 border-[#131313] bg-[#131313] px-2.5 py-1 text-xs font-black tracking-wide text-[color:var(--p4-sun,#ffe100)]',
      title: 'mt-3 break-words text-xl font-black leading-snug text-[#131313]',
      titleFont: 'var(--p4-display-font, Georgia, serif)',
      hint: 'mt-2.5 text-xs font-bold leading-relaxed text-[#131313]/60',
      sub: 'mt-1 text-xs font-bold text-[#131313]/60',
    },
    foot: '[--fb-back:#fffef2] [--fb-back-ink:#1b1812]',
    danmaku: 'text-xs font-medium text-white/25',
  },
  // 蓝 · 深海水面：藏青舞台 + 青斜卡背 + 白斜揭示板
  p3: {
    stage: 'radial-gradient(circle at 50% 16%, #16294a 0%, #0d1b36 55%, #060d1d 100%)',
    texture: { backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.22) 1px, transparent 1.5px)', backgroundSize: '14px 14px', opacity: 0.25 },
    cardBack: {
      className: 'border border-[color:rgba(var(--p3r-cyan-rgb,53,209,232),0.5)]',
      style: { background: 'linear-gradient(165deg, rgba(var(--p3r-blue-rgb,27,87,255),0.4), rgba(13,29,60,0.9))', boxShadow: '0 10px 24px rgba(0,0,0,0.45)', clipPath: 'polygon(6% 0, 100% 2%, 94% 100%, 0 98%)' },
      glyph: 'text-[color:rgba(var(--p3r-cyan-rgb,53,209,232),0.6)]',
    },
    reveal: {
      panel: 'bg-white px-5 pb-6 pt-5',
      panelStyle: { clipPath: 'polygon(0 3.5%, 100% 0, 98.5% 100%, 1% 100%)', boxShadow: '0 24px 60px rgba(0,0,0,0.5)' },
      tag: 'inline-block bg-[color:var(--p3r-solid,#1b57ff)] px-2.5 py-1 text-xs font-black tracking-wide text-white [clip-path:polygon(6px_0,100%_0,calc(100%_-_6px)_100%,0_100%)]',
      title: 'mt-3 break-words text-xl font-black leading-snug text-[color:var(--p3r-ink,#0a1230)]',
      hint: 'mt-2.5 text-xs font-bold leading-relaxed text-[color:var(--p3r-ink-soft,#3d4a66)]',
      sub: 'mt-1 text-xs font-bold text-[color:var(--p3r-blue,#1b57ff)]',
    },
    danmaku: 'text-xs font-medium text-white/25',
  },
  // 中性 / 自定义：靛蓝虚空（自暗，明暗模式免疫）
  neutral: {
    stage: 'radial-gradient(circle at 50% 18%, rgba(36,28,80,0.97) 0%, rgba(14,10,34,0.98) 55%, rgba(4,3,12,0.99) 100%)',
    cardBack: {
      className: 'rounded-xl border border-white/20',
      style: { background: 'linear-gradient(160deg, rgba(120,110,255,0.35), rgba(40,32,110,0.7))', boxShadow: '0 10px 24px rgba(0,0,0,0.4)' },
      glyph: 'text-white/35',
    },
    reveal: {
      panel: 'rounded-2xl bg-white px-5 pb-6 pt-5',
      panelStyle: { boxShadow: '0 24px 60px rgba(0,0,0,0.5)' },
      tag: 'inline-block rounded-full bg-primary/10 px-2.5 py-1 text-xs font-black tracking-wide text-primary',
      title: 'mt-3 break-words text-xl font-black leading-snug text-gray-900',
      hint: 'mt-2.5 text-xs leading-relaxed text-gray-500',
      sub: 'mt-1 text-xs text-gray-500',
    },
    danmaku: 'text-xs font-medium text-white/25',
  },
};

export const FateDrawSheet = ({ open, onClose }: Props) => {
  const { getFateDrawPool, drawFate, acceptFateDraw, muteFateHistory } = useAppStore(useShallow(s => ({ getFateDrawPool: s.getFateDrawPool, drawFate: s.drawFate, acceptFateDraw: s.acceptFateDraw, muteFateHistory: s.muteFateHistory })));
  const bold = useBoldness();
  const channel = useUiChannel();
  const sk = SKINS[channel === 'p5' || channel === 'p4' || channel === 'p3' ? channel : 'neutral'];
  const [phase, setPhase] = useState<Phase>('gate');
  const [sources, setSources] = useState<Record<FateCandidate['kind'], boolean>>({ todo: true, wish: true, history: true, quest: true });
  const [picked, setPicked] = useState<FateCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState<DanmakuItem[]>([]);
  // 弹幕给内容让道（第 31 批）：弹幕自己一层，里面放一块同样居中、同样高的占位给它绕。
  // 闸门照着弹窗面板量（红的标题贴纸比面板高出一截，上下各多让 24px），洗牌就是牌区那 256px
  const dodgeRef = useRef<HTMLDivElement>(null);
  const [gateH, setGateH] = useState(256);
  const measureGate = useCallback((el: HTMLDivElement | null) => {
    const panel = el?.closest<HTMLElement>('.vs-panel');
    if (panel) setGateH(panel.offsetHeight + 48);
  }, []);

  // 环境弹幕 = 官方种子 + 云端已过审（打开时拉一次；离线/未建集合静默回退种子池）
  useEffect(() => {
    if (open && cloudEnabled) listApprovedDanmaku().then(setApproved).catch(() => {});
  }, [open]);

  // 池子随开关实时过滤；展示与抽取共用同一采样（≤12，诚实原则）
  const pool = useMemo(() => {
    if (!open) return [];
    const full = getFateDrawPool().filter(c => sources[c.kind]);
    if (full.length <= 12) return full;
    const shuffled = [...full];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sources, phase === 'gate']);

  // 同屏 10 条、5 道（第 31 批 · 10-20 拍板；以前 2 条）。道都避开中间的牌区；池子不够就循环着用
  const danmaku = useMemo<DanmakuItem[]>(
    () => fillDanmaku([...TERMINAL_DANMAKU_SEEDS.map(text => ({ id: '', text })), ...approved].sort(() => Math.random() - 0.5), 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, approved],
  );

  const reset = () => {
    setPhase('gate');
    setPicked(null);
    setBusy(false);
  };
  const close = () => {
    if (phase === 'spin') return; // 洗牌 1s 内不可打断，防状态残留
    reset();
    onClose();
  };

  const draw = async () => {
    if (busy || pool.length === 0) return;
    setBusy(true);
    try {
      const c = await drawFate(pool);
      if (!c) return;
      setPicked(c);
      if (bold) {
        setPhase('spin');
        window.setTimeout(() => {
          setPhase('reveal');
          triggerSuccessFeedback();
        }, 1150);
      } else {
        setPhase('reveal');
      }
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    if (!picked || busy) return;
    setBusy(true);
    try {
      await acceptFateDraw(picked);
      triggerLevelFeedback();
      reset();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  /** 「以后别抽这件」（旧事）：拉黑后和「再想想」一样关掉 */
  const mute = async () => {
    if (!picked || busy || picked.kind !== 'history') return;
    setBusy(true);
    try {
      await muteFateHistory(picked);
      reset();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  // 舞台只在洗牌、翻面时算一层弹窗；闸门那会儿归上面的 SheetModal 管
  const onStage = open && phase !== 'gate';
  const { ref: stageRef } = useDialogBase(onStage, close, phase === 'spin' || busy);

  if (typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={stageRef}
              role={onStage ? 'dialog' : undefined}
              aria-modal={onStage || undefined}
              aria-hidden={onStage ? undefined : true}
              aria-label="命运抽签"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`fixed inset-0 ${zClass.modal} flex items-center justify-center px-5 outline-none`}
              style={{ background: sk.stage }}
              onClick={close}
            >
              {/* 舞台材质层（半调 / 扫描线 / 水点） */}
              {sk.texture && (
                <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: sk.texture.backgroundImage, backgroundSize: sk.texture.backgroundSize, opacity: sk.texture.opacity }} />
              )}
              <div className="relative w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
                <AnimatePresence mode="wait">
                  {/* 闸门的内容在弹窗里，这里只留它收走的那一拍：牌等它走完才上来 */}
                  {phase === 'gate' && <motion.div key="gate" exit={{ opacity: 0, y: -10 }} />}

                  {/* ── 洗牌：卡背抖动（bold 门控才会进入此相） ── */}
                  {phase === 'spin' && (
                    <motion.div key="spin" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex h-64 items-center justify-center">
                      <div className="relative h-40 w-28">
                        {[0, 1, 2, 3, 4].map(i => (
                          <motion.div
                            key={i}
                            aria-hidden
                            className={`absolute inset-0 ${sk.cardBack.className}`}
                            style={sk.cardBack.style}
                            animate={{
                              rotate: [i * 4 - 8, -(i * 3) + 6, i * 5 - 10, 0],
                              x: [0, (i % 2 ? 14 : -14), (i % 2 ? -10 : 10), 0],
                              y: [0, -6, 4, 0],
                            }}
                            transition={{ duration: 1.05, ease: 'easeInOut' }}
                          >
                            <span className={`flex h-full items-center justify-center ${sk.cardBack.glyph}`}><Mark name="gleam" size={30} /></span>
                          </motion.div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {/* ── 揭示：翻面 + 去完成/再想想 ── */}
                  {phase === 'reveal' && picked && (
                    <motion.div key="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto max-w-[300px] text-center">
                      <motion.div
                        initial={bold ? { rotateY: 90, scale: 0.9 } : false}
                        animate={{ rotateY: 0, scale: 1 }}
                        transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                        className={`relative w-full overflow-hidden text-left ${sk.reveal.panel}`}
                        style={{ transformPerspective: 700, ...sk.reveal.panelStyle }}
                      >
                        <Mark name="gleam" size={110} className="pointer-events-none absolute -right-5 -top-6 text-black/5" />
                        <span className={sk.reveal.tag} style={sk.reveal.tagStyle}>{KIND_META[picked.kind].tag}</span>
                        <h3 className={sk.reveal.title} style={sk.reveal.titleFont ? { fontFamily: sk.reveal.titleFont } : undefined}>{picked.title}</h3>
                        <p className={sk.reveal.hint} data-testid="fate-hint">{historyReason(picked) ?? KIND_META[picked.kind].hint}</p>
                        <p className={sk.reveal.sub}>完成它会有额外奖励</p>
                      </motion.div>

                      {/* 牌下面是标准按钮。舞台恒暗，蓝和自定义走深色那套皮 */}
                      <div data-form={channel === 'neutral' ? 'plain' : channel} className={`mt-6 ${channel === 'p3' ? 'p3-sea dark' : channel === 'neutral' ? 'dark' : ''}`}>
                        <div className={`vs-foot !p-0 ${sk.foot ?? ''}`}>
                          <SheetActions cancel={copyText('再想想')} onCancel={close} ok={<span>去完成</span>} onOk={() => void accept()} busy={busy} />
                        </div>
                        {picked.kind === 'history' && (
                          <AltButton className="vf-sm mt-3" onClick={() => void mute()} disabled={busy} data-testid="fate-mute">以后别抽这件</AltButton>
                        )}
                      </div>
                      <p className="mt-3 text-xs font-bold text-white/60">关闭会重新抽取其他的可能性</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* ── 闸门：来源开关 + 池数 + 抽 ── */}
      <SheetModal
        isOpen={open && phase === 'gate'}
        onClose={close}
        position="center"
        title="命运抽签"
        ghost="FATE"
        busy={busy}
        footer={<SheetActions cancel={copyText('今天先不抽')} onCancel={close} ok={<span>抽一张</span>} onOk={() => void draw()} disabled={pool.length === 0} busy={busy} />}
      >
        <div ref={measureGate} className="space-y-4 text-center">
          <p className="text-sm font-bold text-gray-700 dark:text-gray-200">不知道做什么好？命运会替你选择</p>
          <Chips
            label="抽签来源"
            items={SOURCES}
            value={SOURCES.filter(s => sources[s.value]).map(s => s.value)}
            onPick={(k) => setSources(prev => ({ ...prev, [k]: !prev[k] }))}
            className="justify-center"
          />
          {/* 卡背扇（静态预览；数量即池数，≤12）。间距跟着屏宽收，最边上那张不能伸出弹窗 */}
          <div className="relative h-32">
            {pool.slice(0, 7).map((c, i, arr) => {
              const off = i - (arr.length - 1) / 2;
              return (
                <div
                  key={c.key}
                  aria-hidden
                  className={`absolute left-1/2 top-2 h-24 w-[68px] ${sk.cardBack.className}`}
                  style={{
                    ...sk.cardBack.style,
                    transform: `translateX(calc(-50% + ${off} * min(6vw, 30px))) rotate(${off * 5}deg)`,
                    transformOrigin: '50% 130%',
                  }}
                >
                  <span className={`flex h-full items-center justify-center ${sk.cardBack.glyph}`}><Mark name="gleam" size={20} /></span>
                </div>
              );
            })}
            {pool.length === 0 && (
              <p className="pt-12 text-sm text-gray-600 dark:text-gray-300">命运的力量正在苏醒…请多记录几条再来</p>
            )}
          </div>
          <p className="min-h-4 text-xs font-bold text-gray-600 dark:text-gray-300">{pool.length > 0 ? `${pool.length} 张候选在池中` : ''}</p>
        </div>
      </SheetModal>

      {/* 弹幕环境层（官方种子 + 云端已过审）。单独一层、排在弹窗后面挂：画在弹窗的遮罩上面，云端的才长按得到；
          整层不接点击，只有云端条目和它长按出来的那层（z-40）接，别处照样点到底下的遮罩 */}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`pointer-events-none fixed inset-0 overflow-hidden ${zClass.modal} [&>.z-40]:pointer-events-auto`}>
              <DanmakuLayer items={danmaku} lineClassName={sk.danmaku} bold={bold && phase !== 'reveal'} lanes={[6, 14, 22, 78, 87]} avoidRef={dodgeRef} durBase={15} durStep={2.4} />
              <div aria-hidden className="absolute inset-0 grid place-items-center"><div ref={dodgeRef} style={{ height: phase === 'gate' ? gateH : 256 }} /></div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
};
