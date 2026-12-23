import { useEffect, useState, useRef, useMemo, useImperativeHandle, forwardRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { zClass } from '@/utils/zIndex';
import { useDialogBase } from '@/ui/dialog/base';
import { ModalPortal } from '@/components/ModalPortal';
import { StreamPreview, type StreamPreviewHandle } from './StreamPreview';

/**
 * Persona 觉醒全屏动画 —— 覆盖在 PersonaCreateModal 之上，防止 AI 生成期间误触背景关闭
 * 6 句文案逐句出现（自动 + 点击可加速）
 * 背景为缓慢上升的发光粒子
 * 通过 forwardRef 暴露 setStreamText，父组件可直接命令式更新底部流式预览——避免 prop 变化引起全 overlay 重渲染
 */

export interface AwakeningOverlayHandle {
  setStreamText: (t: string) => void;
}

const LINES = [
  '吾即是汝，汝即是吾。',
  '挣脱虚伪的牢笼吧。',
  '那囚禁灵魂的谎言，已无需再忍。',
  '此刻，燃起逆鳞的火焰——',
  '取回你真实的面具，',
  '以此咆哮，宣告世界的败北。',
];

const AUTO_ADVANCE_MS = 2800;

/** 从底部升起的发光粒子
 *  修复点：
 *   1. 所有 random 值在 useMemo 中一次性计算（包括 yTop），避免每次父 re-render 时
 *      animate 的 keyframe 值发生变化，导致 framer-motion 重启动画造成"闪屏重渲染"观感
 *   2. intensified 不再参与每个粒子的 animate/transition；改由上层一个独立的金色覆盖层
 *      平滑淡入来呈现最后一句的"强化"感，粒子本身保持稳态
 */
function RisingParticles() {
  const particles = useMemo(() => {
    return Array.from({ length: 32 }, (_, i) => {
      const tinted = i % 5 === 0; // 1/5 粒子偏金色，和最后一句呼应
      return {
        id: i,
        leftPct: Math.random() * 100,
        size: 2 + Math.random() * 4,
        duration: 5 + Math.random() * 5,
        delay: -Math.random() * 8, // 负 delay 让初次渲染就分散分布
        drift: (Math.random() - 0.5) * 80,
        yTop: 110 + Math.random() * 10,  // 稳定：决定每个粒子升到何处
        maxOpacity: 0.35 + Math.random() * 0.45,
        color: tinted ? '#fde68a' : '#c4b5fd',
        glow: tinted ? 'rgba(251,191,36,0.65)' : 'rgb(var(--color-battle-bright-rgb) / 0.65)',
      };
    });
  }, []);

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {particles.map(p => (
        <motion.div
          key={p.id}
          className="absolute rounded-full"
          style={{
            left: `${p.leftPct}%`,
            bottom: -20,
            width: p.size,
            height: p.size,
            background: p.color,
            boxShadow: `0 0 ${p.size * 2.5}px ${p.glow}, 0 0 ${p.size * 5}px ${p.glow}`,
          }}
          animate={{
            y: ['0vh', `-${p.yTop}vh`],
            x: [0, p.drift],
            opacity: [0, p.maxOpacity, p.maxOpacity, 0],
            scale: [0.6, 1, 0.9, 0.4],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'easeOut',
          }}
        />
      ))}
    </div>
  );
}

interface Props {
  isOpen: boolean;
}

export const AwakeningOverlay = forwardRef<AwakeningOverlayHandle, Props>(({ isOpen }, ref) => {
  const previewRef = useRef<StreamPreviewHandle>(null);
  // 最近一次流式全文的缓冲：StreamPreview 还没挂上来时先存这儿，
  // 它一挂载就把这段补播出去（否则开头那几段 chunk 会被静默丢掉）
  const bufRef = useRef('');
  useImperativeHandle(ref, () => ({
    setStreamText: (t: string) => {
      bufRef.current = t;
      previewRef.current?.setText(t);
    },
  }), []);
  return <AwakeningOverlayInner isOpen={isOpen} previewRef={previewRef} bufRef={bufRef} />;
});

AwakeningOverlay.displayName = 'AwakeningOverlay';

function AwakeningOverlayInner({ isOpen, previewRef, bufRef }: {
  isOpen: boolean;
  previewRef: React.RefObject<StreamPreviewHandle>;
  bufRef: React.MutableRefObject<string>;
}) {
  const [currentLine, setCurrentLine] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset when opened
  useEffect(() => {
    if (isOpen) setCurrentLine(0);
  }, [isOpen]);

  // Auto-advance lines
  useEffect(() => {
    if (!isOpen) return;
    if (currentLine >= LINES.length) return;
    timerRef.current = setTimeout(() => {
      setCurrentLine(n => n + 1);
    }, AUTO_ADVANCE_MS);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [currentLine, isOpen]);

  const handleAdvance = () => {
    if (currentLine >= LINES.length) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setCurrentLine(n => Math.min(n + 1, LINES.length));
  };

  // 生成完由父级收起，中途不给退：返回键 / ESC 只是吃掉
  const { ref } = useDialogBase(isOpen, () => { /* no-op */ }, true);

  const visibleLines = LINES.slice(0, currentLine);
  const intensified = currentLine >= 4;
  const allRevealed = currentLine >= LINES.length;

  return (
    <ModalPortal>
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={ref} role="dialog" aria-modal="true" aria-label="人格觉醒"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className={`fixed inset-0 ${zClass.confirm} overflow-hidden cursor-pointer select-none outline-none`}
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(24,8,40,0.95) 0%, rgba(0,0,0,0.98) 70%)',
            color: 'rgba(216,195,255,0.9)',
          }}
          onClick={handleAdvance}
        >
          {/* Background radial pulse */}
          <motion.div
            className="absolute inset-0 pointer-events-none"
            animate={{ opacity: [0.3, 0.65, 0.3] }}
            transition={{ duration: 3, repeat: Infinity }}
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgb(var(--color-battle-bright-rgb) / 0.25) 0%, transparent 60%)',
            }}
          />

          {/* 上升粒子 */}
          <RisingParticles />

          {/* intensified 独立覆盖层：最后两句时淡入一层金色辉光，不影响粒子动画 */}
          {intensified && (
            <motion.div
              className="absolute inset-0 pointer-events-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8 }}
              style={{
                background: 'radial-gradient(ellipse at bottom, rgba(251,191,36,0.14) 0%, transparent 55%)',
                mixBlendMode: 'screen',
              }}
            />
          )}

          {/* Text stack */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-8">
            <div
              className="space-y-5 text-center max-w-md"
              style={{
                // 首选内嵌衬线子集：安卓上没有任何中文衬线，不内嵌的话这六句
                // 「吾即是汝…」在真机上一直是黑体（见 index.css 字体段注释）
                fontFamily:
                  '"Velvet Serif SC", "Noto Serif SC", "Songti SC", "Source Han Serif", "STSong", "SimSun", "Times New Roman", serif',
              }}
            >
              <AnimatePresence initial={false}>
                {visibleLines.map((line, i) => {
                  const isLast = i === LINES.length - 1;
                  return (
                    <motion.p
                      key={i}
                      initial={{ opacity: 0, y: 20, filter: 'blur(6px)' }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        filter: 'blur(0px)',
                        textShadow: isLast
                          ? [
                              '0 0 8px rgba(251,191,36,0.3)',
                              '0 0 22px rgba(251,191,36,0.7)',
                              '0 0 10px rgba(251,191,36,0.4)',
                            ]
                          : '0 0 12px rgba(192,132,252,0.4)',
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        duration: 0.9,
                        textShadow: isLast ? { duration: 2.5, repeat: Infinity } : undefined,
                      }}
                      className="text-xl sm:text-2xl tracking-wide leading-loose"
                      style={{
                        color: isLast ? '#fde68a' : '#ede9fe',
                        fontWeight: isLast ? 700 : 500,
                        letterSpacing: '0.12em',
                      }}
                    >
                      {line}
                    </motion.p>
                  );
                })}
              </AnimatePresence>
            </div>

            {/* Tap 提示 */}
            {!allRevealed && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.35 }}
                transition={{ delay: 2 }}
                className="absolute bottom-6 text-[10px] text-purple-200/50 tracking-[0.3em] uppercase"
              >
                tap to continue
              </motion.p>
            )}
          </div>

          {/* AI 流式输出预览（底部居中，无背景，淡入淡出） */}
          <StreamPreview ref={previewRef} initial={() => bufRef.current} />
        </motion.div>
      )}
    </AnimatePresence>
    </ModalPortal>
  );
}
