/**
 * 回归面板 —— 「欢迎回来」（PRD_V2.6 §12；v2.7.1 视觉重做二稿）。
 *
 * 【这个界面最容易做错的地方】
 * 一个 7 天以上没回来的人，大概率是忙崩了、倦了、或者正经历些什么。
 * 在他重新打开 App 的第一秒甩一张**画满空格的日历**给他，等于把他的缺席
 * 可视化成一堵洞——那不是邀请，是成绩单。很多人会当场退出去。
 *
 * 所以第一屏的主 CTA 永远是「我回来了」；补记/概括是它**下方**的次级入口
 * （用户定稿：两个入口收进 footer、置于主按钮之下），点进二级后由同一枚
 * 「我回来了」完成提交。绝大多数回归用户只想安静地回来，默认路径必须最短。
 *
 * 【两档】
 *   · recent（7–14 天）：可选逐日补记，也可以只用一句话概括；
 *   · distant（14 天以上）：只给一句话。半个月前的事逐日回忆就是在编故事。
 *
 * 【收场演出「返场印章 · 三幕」（ReturnOutro，~1.9s，D0 直出）】
 *   幕一·聚气：整屏纱压暗，八条频道色速度线从屏缘急扫向心；
 *   幕二·盖章：星章 2.4× 砸落定格，落地瞬间双冲击环扩散 + 整层震屏 + 星屑爆射；
 *   幕三·铭牌：WELCOME BACK 黑体逐字母弹入、字距呼吸展开，余烬星屑缓慢上浮。
 *   收场层必须 portal 到 body：App 树是 z-10 堆叠上下文，SheetModal 又 portal
 *   在 body（z-50），不出树的话 cutin 层 z 再高也被弹窗整个压住。
 */
import { useMemo, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '@/store';
import type { BackfillEntry, ReturnPayload } from '@/types';
import { SheetModal } from '@/components/SheetModal';
import { BufferedTextInput } from '@/components/ui/BufferedTextInput';
import { ReturnBackfillCalendar } from './ReturnBackfillCalendar';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { useUiChannel } from '@/ui/useUiChannel';
import { Field } from '@/ui/dialog/parts';
import { useDialogBase } from '@/ui/dialog/base';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { P5R, starPts, P5_TITLE_FONT } from '@/components/p5r/kit';
import { P3R } from '@/components/p3r/kit';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

/**
 * 欢迎语（用户定稿的文案红线）：
 *   · 两句，**逐句换行**，句末不带句号；
 *   · **唯一的变量是「离开了多少天」**，第二句是固定的一行话——
 *     不挑属性、不报等级。原先那套「取等级最高的属性」的选法本身就靠不住：
 *     它只比 level 不看 points，平局时又落到 Dexie 主键的**字母序**上
 *     （charm 恒排第一），新用户五维齐平时永远命中同一个名字，
 *     "这是你最拿得出手的一项"的潜台词根本立不住。
 */
type Seg = { t: string; em?: boolean };
function welcomeLines(p: ReturnPayload): Seg[][] {
  return [
    [{ t: copyText('你不在的 ') }, { t: copyFill('{0} 天', p.daysAway), em: true }, { t: copyText(' 里') }],
    [{ t: copyText('流转的岁月并未削减你的勇气') }],
  ];
}

type Mode = 'welcome' | 'calendar' | 'summary';
type Chan = ReturnType<typeof useUiChannel>;

/** 收场时盖上来的那层纱 */
const OUTRO_VEIL: Record<Chan, string> = {
  p5: 'rgba(5,5,5,0.8)',
  p3: 'rgba(9,24,45,0.7)',
  p4: 'rgba(42,30,2,0.66)',
  neutral: 'rgba(15,23,42,0.66)',
};

// ── 收场演出「返场印章 · 三幕」──────────────────────────────────────────────

/** 速度线（幕一）：以中心为原点的放射条，从远处急扫向心。
 *  rotate 必须由外层静态 div 承担——motion 的 x 快捷通道在合成 transform 时
 *  translate 在 rotate 之前（世界坐标平移），叠在同一元素上就不再沿角度走。 */
const Ray = ({ angle, delay, color }: { angle: number; delay: number; color: string }) => (
  <div className="absolute left-1/2 top-1/2" style={{ transform: `rotate(${angle}deg)` }}>
    <motion.div
      initial={{ x: 250, opacity: 0 }}
      animate={{ x: 70, opacity: [0, 0.9, 0] }}
      transition={{ delay, duration: 0.32, ease: 'easeIn' }}
      className="h-[3px] w-[92px] rounded-full"
      style={{ background: `linear-gradient(to left, ${color}, transparent)` }}
    />
  </div>
);

/** 冲击环（幕二落地）：星章身后扩散消散的圆环 */
const ShockRing = ({ delay, to, color }: { delay: number; to: number; color: string }) => (
  <motion.div
    initial={{ scale: 0.45, opacity: 0 }}
    animate={{ scale: to, opacity: [0, 0.75, 0] }}
    transition={{ delay, duration: 0.55, ease: 'easeOut' }}
    className="pointer-events-none absolute h-[170px] w-[170px] rounded-full"
    style={{ border: `3px solid ${color}` }}
  />
);

/** 收场总时长。幕三铭牌落定后必须**留足静止的注视时间**——
 *  初版 1.9s 里字母 1.3s 才落位，只剩 0.6s 就整层撤走，观感是「大字没出现过」。 */
const OUTRO_MS = 2600;

const ReturnOutro = ({ ch, boxRef }: { ch: Chan; boxRef: RefObject<HTMLDivElement> }) => {
  const starFill = ch === 'p5' ? P5R.red : ch === 'p3' ? P3R.blue : ch === 'p4' ? 'var(--p4-orange, #f9a11b)' : 'var(--color-primary)';
  const lineColor = ch === 'p5' ? P5R.red : ch === 'p3' ? P3R.cyan : ch === 'p4' ? 'var(--p4-orange, #f9a11b)' : 'var(--color-primary)';
  const sealInk = ch === 'p4' ? '#131313' : '#ffffff';
  const sparkFill = ch === 'p5' ? 'var(--p5-paper, #f0e9df)' : ch === 'p4' ? '#131313' : '#ffffff';
  // 背景巨字：无衬线黑体、低透明度当装饰层（与 P3 GhostWords 同一语汇）
  const bigTypeFont = '"Noto Sans SC Black", Arial, Helvetica, sans-serif';
  const bigTypeColor = ch === 'p5' ? 'rgba(var(--p5-paper-rgb,240,233,223),0.14)'
    : ch === 'p4' ? 'rgba(19,19,19,0.16)'
    : 'rgba(255,255,255,0.15)';

  // 幕一 8 条速度线；幕二 9 颗爆射星屑；幕三 5 颗余烬（确定性布点，挂载一次）
  const rays = useMemo(() => Array.from({ length: 8 }, (_, i) => ({ angle: i * 45 + 12, delay: 0.02 + (i % 4) * 0.028 })), []);
  const burst = useMemo(
    () => Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      const dist = 125 + (i % 3) * 46;
      return { x: Math.cos(a) * dist, y: Math.sin(a) * dist, size: 10 + (i % 3) * 5, delay: 0.56 + (i % 4) * 0.03 };
    }),
    [],
  );
  const embers = useMemo(
    () => Array.from({ length: 5 }, (_, i) => ({ x: -70 + i * 35 + (i % 2) * 9, size: 7 + (i % 3) * 3, delay: 0.95 + i * 0.1 })),
    [],
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      ref={boxRef} role="dialog" aria-modal="true" aria-label="欢迎回来"
      className={`fixed inset-0 ${zClass.cutin} flex items-center justify-center overflow-hidden outline-none backdrop-blur-md`}
      style={{ background: OUTRO_VEIL[ch] }}
    >
      {/* 背景装饰巨字（用户定稿）：WELCOME 从左推入、BACK 从右推入，
          **压在星章底下的一层**——不是排在星章下方的一行小字。
          两行反向对推，星章正落在它们的交叠处；出界部分由外层 overflow-hidden 裁掉。 */}
      <div
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center overflow-hidden"
        style={{ zIndex: 0 }}
      >
        <motion.span
          initial={{ x: '-115%', opacity: 0 }}
          animate={{ x: '-6%', opacity: 1 }}
          transition={{ delay: 0.06, type: 'spring', stiffness: 120, damping: 20, mass: 0.9 }}
          className="whitespace-nowrap font-black uppercase leading-[0.8] tracking-[-0.02em]"
          style={{ fontSize: 'clamp(64px, 23vw, 190px)', fontFamily: bigTypeFont, color: bigTypeColor }}
        >
          Welcome
        </motion.span>
        <motion.span
          initial={{ x: '115%', opacity: 0 }}
          animate={{ x: '6%', opacity: 1 }}
          transition={{ delay: 0.16, type: 'spring', stiffness: 120, damping: 20, mass: 0.9 }}
          className="whitespace-nowrap font-black uppercase leading-[0.8] tracking-[-0.02em]"
          style={{ fontSize: 'clamp(64px, 23vw, 190px)', fontFamily: bigTypeFont, color: bigTypeColor }}
        >
          Back
        </motion.span>
      </div>

      {/* 震屏容器：星章落地时整层抖两下（幕二冲击） */}
      <motion.div
        animate={{ x: [0, 0, -4, 3, -2, 0] }}
        transition={{ delay: 0.5, duration: 0.3, times: [0, 0.05, 0.3, 0.55, 0.8, 1] }}
        className="relative flex flex-col items-center"
        style={{ zIndex: 1 }}
      >
        {/* 幕一 · 聚气：放射速度线急扫向心 */}
        {rays.map((r, i) => <Ray key={i} angle={r.angle} delay={r.delay} color={lineColor} />)}

        {/* 幕二 · 盖章：星章砸落 + 双冲击环 + 星屑爆射 */}
        <div className="relative flex h-[200px] w-[200px] items-center justify-center">
          <ShockRing delay={0.52} to={2.0} color={lineColor} />
          <ShockRing delay={0.64} to={2.6} color={lineColor} />
          <motion.div
            initial={{ scale: 2.4, rotate: -24, opacity: 0 }}
            animate={{ scale: 1, rotate: -8, opacity: 1 }}
            transition={{ delay: 0.24, type: 'spring', stiffness: 380, damping: 20 }}
            className="relative flex h-full w-full items-center justify-center"
          >
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
              <polygon points={starPts(50, 50, 49)} fill={ch === 'p5' ? '#050505' : 'rgba(0,0,0,0.28)'} transform="translate(2.6 3.2)" />
              <polygon points={starPts(50, 50, 49)} fill={starFill} />
              <polygon points={starPts(50, 50, 49)} fill="none" stroke={ch === 'p5' ? 'var(--p5-paper, #f0e9df)' : 'rgba(255,255,255,0.85)'} strokeWidth="1.8" />
            </svg>
            <motion.span
              initial={{ scale: 1.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.42, type: 'spring', stiffness: 420, damping: 24 }}
              className="relative text-[36px] font-black leading-none tracking-[0.08em]"
              style={{ color: sealInk, fontFamily: ch === 'p5' ? P5_TITLE_FONT : undefined, transform: 'rotate(8deg)' }}
            >
              归来
            </motion.span>
          </motion.div>
          {burst.map((s, i) => (
            <motion.svg
              key={i}
              viewBox="0 0 100 100"
              className="absolute left-1/2 top-1/2"
              style={{ width: s.size, height: s.size, marginLeft: -s.size / 2, marginTop: -s.size / 2 }}
              initial={{ x: 0, y: 0, opacity: 0, scale: 1 }}
              animate={{ x: s.x, y: s.y, opacity: [0, 1, 0], scale: 0.4 }}
              transition={{ duration: 0.72, delay: s.delay, ease: 'easeOut' }}
            >
              <polygon points={starPts(50, 50, 48)} fill={sparkFill} />
            </motion.svg>
          ))}
          {/* 幕三余烬：小星屑缓慢上浮消散 */}
          {embers.map((e, i) => (
            <motion.svg
              key={`e${i}`}
              viewBox="0 0 100 100"
              className="absolute left-1/2 top-1/2"
              style={{ width: e.size, height: e.size, marginLeft: e.x, marginTop: 30 }}
              initial={{ y: 40, opacity: 0, scale: 1 }}
              animate={{ y: -95, opacity: [0, 0.85, 0], scale: 0.5 }}
              transition={{ delay: e.delay, duration: 1.05, ease: 'easeOut' }}
            >
              <polygon points={starPts(50, 50, 48)} fill={sparkFill} />
            </motion.svg>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
};

/** 底部那排的两种按钮（皮由 .vs-foot 按频道给） */
const GO = 'flex-1 rounded-xl bg-primary text-white disabled:opacity-50', QUIET = 'flex-1 rounded-xl bg-gray-100 disabled:opacity-50 dark:bg-gray-800';

export function ReturnPanel({ payload, onClose }: { payload: ReturnPayload | null; onClose: () => void }) {
  const commitReturn = useAppStore(s => s.commitReturn);
  const ch = useUiChannel();
  const anim = useBoldness();
  const [mode, setMode] = useState<Mode>('welcome');
  const [entries, setEntries] = useState<BackfillEntry[]>([]);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [outro, setOutro] = useState(false);
  const [left, setLeft] = useState(false);
  // 收场演出不能中途退出：焦点关在里面，返回键和 ESC 都不做事
  const { ref: outroRef } = useDialogBase(outro, () => {}, true);

  const lines2 = useMemo(() => (payload ? welcomeLines(payload) : []), [payload]);

  /** 外面一收到 onClose 就把整块卸掉，退场没机会播：先在里面关上，播完再告诉它 */
  const leave = () => { setLeft(true); window.setTimeout(onClose, 240); };

  const finish = async () => {
    if (!payload || busy) return;
    setBusy(true);
    try {
      await commitReturn(payload, entries, mode === 'summary' ? summary : undefined);
      triggerSuccessFeedback();
      if (!anim) { leave(); return; }
      // 收场演出：面板保持锁死（busy），三幕播完再真正关闭
      setOutro(true);
      window.setTimeout(() => { setOutro(false); leave(); }, OUTRO_MS);
    } catch {
      setBusy(false); // 只有失败才解锁重试；成功路径面板即将关闭
    }
  };

  return (
    <>
      <SheetModal
        isOpen={!!payload && !left}
        onClose={leave}
        position="center"
        title="欢迎回来"
        ghost="WELCOME"
        busy={busy}
        backdropBlur
        footer={
          <div className="flex gap-3">
            {mode === 'welcome' ? (
              /* 首屏只给两个入口，**不放「我回来了」**（用户定稿）：
                 提交键必须出现在做完选择之后的二级页，否则一次误触就算走完了整个回归。
                 真的什么都不想写，走标题栏的关闭键即可（那条路不落任何记录）。 */
              <>
                <button type="button" onClick={() => setMode('summary')} className={payload?.tier === 'recent' ? QUIET : GO}>用一句话概括</button>
                {payload?.tier === 'recent' && <button type="button" onClick={() => setMode('calendar')} className={GO}>补记这几天</button>}
              </>
            ) : (
              <>
                {mode === 'summary' && <button type="button" onClick={() => { setSummary(''); setMode('welcome'); }} disabled={busy} className={QUIET}>返回</button>}
                <button type="button" onClick={() => void finish()} disabled={busy} aria-busy={busy || undefined} className={GO}>{busy ? '…' : '我回来了'}</button>
              </>
            )}
          </div>
        }
      >
        {payload && (
          <div className="space-y-4 text-gray-800 dark:text-gray-100">
            {/* ── 第一屏：两句欢迎，逐句换行、句末无句号；天数抬成频道强调色大字 ── */}
            <div className="text-[15px] font-bold leading-[1.7]">
              {lines2.map((line, li) => (
                <motion.p
                  key={li}
                  initial={anim ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.38, delay: anim ? li * 0.12 : 0 }}
                  className={li > 0 ? 'mt-1.5' : undefined}
                >
                  {line.map((s, i) =>
                    s.em ? (
                      <motion.em
                        key={i}
                        initial={anim ? { opacity: 0, scale: 1.35 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 22, delay: 0.2 + li * 0.12 + i * 0.05 }}
                        className="mx-0.5 inline-block align-baseline text-[24px] font-black not-italic leading-none tabular-nums"
                        // 强调色借勾选框那支（每个频道都压得住面板）；黄的那支是黑，天数要跳出来，单给一支深橙
                        style={{ color: ch === 'p4' ? '#e8890c' : 'var(--fk-on)' }}
                      >
                        {s.t}
                      </motion.em>
                    ) : (
                      <span key={i}>{s.t}</span>
                    ),
                  )}
                </motion.p>
              ))}
            </div>

            <motion.div
              initial={anim ? { opacity: 0, y: 6 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: anim ? 0.16 : 0 }}
              className="flex flex-wrap gap-x-4 text-xs font-bold"
            >
              <span>上次 · {payload.lastSeenKey}</span>
              <span>第 {payload.returnCount} 次回来</span>
            </motion.div>

            {mode === 'welcome' && (
              <p className="text-sm leading-relaxed">
                {payload.tier === 'recent'
                  ? '想补上这几天也行，不补也行，空着的日子也是日子。'
                  : '隔了有一阵子了。逐日回忆多半不准，不如用一句话说说这段时间。'}
              </p>
            )}

            {mode === 'calendar' && (
              <ReturnBackfillCalendar
                days={payload.backfillDays}
                entries={entries}
                onChange={setEntries}
                onBack={() => { setEntries([]); setMode('welcome'); }}
              />
            )}

            {mode === 'summary' && (
              <Field label="这段时间过得怎么样" hint={`会记在 ${payload.lastSeenKey} 那一天，讲的是那段时间的事，不是今天的。`}>
                <BufferedTextInput
                  value={summary}
                  onCommit={setSummary}
                  debounceMs={150}
                  placeholder="比如：忙完了一个大项目"
                  className="w-full px-3 py-2"
                  aria-label="这段时间的一句话概括"
                />
              </Field>
            )}

            <p className="text-xs leading-relaxed opacity-80">
              补记的条目<b>不加点数</b>，也<b>不会修复连续天数</b>。
              那个数字记的是「没有断过」，补得回来它就不再代表任何东西了。
              回来这件事，本来就该有自己的名字。
            </p>
          </div>
        )}
      </SheetModal>
      {/* 收场演出 portal 到 body（原因见文件头注释） */}
      {createPortal(<AnimatePresence>{outro && <ReturnOutro ch={ch} boxRef={outroRef} />}</AnimatePresence>, document.body)}
    </>
  );
}
