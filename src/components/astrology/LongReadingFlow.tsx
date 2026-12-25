/**
 * 中长期占卜：写问题 → （长远打算先长按注入「底色」）→ 六张里选三张 → 依次翻开 → 解读 → 详情。流程在 useLongReading.ts。
 * 桌上从头到尾是同一副牌：表单上先按牌阵摆好空位，开始洗牌就散成六张，选好的三张收回牌阵、一张一张翻开。
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BondPlate, Mask } from '@/components/cooperation/wall/BondStage';
import { LkGroup, LkHint } from '@/components/ledger/ui/parts';
import { TalkDots } from '@/components/talk/Talk';
import { MAJOR_ARCANA, PERIOD_LABELS, periodHasBase, spreadPositionsFor } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { LongReading, LongReadingPeriod } from '@/types';
import { AltButton, Chips, Field, FormError } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic } from '@/utils/feedback';
import { DetailBody, DetailPlate } from './ReadingDetail';
import { NoKey, Prose } from './Reading';
import { CardTable, pose, ROUND_Y, type TableCard } from './Table';
import { ThinkingCircle } from './ThinkingCircle';
import { LONG_CAP, toSeats, useLongReading, type Seat } from './useLongReading';
import { useUnit } from './useUnit';

const PERIODS: LongReadingPeriod[] = ['recent', 'midterm', 'longterm'];
/** 还没发牌：只看得到背面，用哪张都一样 */
const BLANK: Seat = { card: MAJOR_ARCANA[0], orientation: 'upright' }, BLANKS = [BLANK, BLANK, BLANK];
/** 三张一张接一张翻：和 useLongReading 的 TURN_MS 对得上 */
const TURN_STEP = 320;

/** 长按注入命运的波纹：按住 1.5 秒注满，松手往回退；键盘按住空格也行。注满抽出底色 */
const Hold = ({ done, onDone }: { done: boolean; onDone: () => void }) => {
  const bold = useBoldness(), u = useUnit(), channel = useUiChannel(), [p, setP] = useState(0);
  const raf = useRef(0), at = useRef(0), fired = useRef(false);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const run = (way: 1 | -1) => {
    cancelAnimationFrame(raf.current);
    if (fired.current) return;
    const ms = way > 0 ? (bold ? 1500 : 500) : 400;
    let last = performance.now();
    const step = (now: number) => {
      at.current = Math.min(1, Math.max(0, at.current + (way * (now - last)) / ms)); last = now;
      setP(Math.round(at.current * 60) / 60);
      if (at.current >= 1) { fired.current = true; triggerLightHaptic(); onDone(); return; }
      if (way > 0 || at.current > 0) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const full = done ? 1 : p;
  return (
    <>
      <div className="ar-ring" data-under=""><span aria-hidden className="ar-waves" style={{ '--p': full } as CSSProperties}><i /><i /><i /></span><ThinkingCircle bare variant={channel === 'p5' ? 'pentagram' : 'hexagram'} progress={full} size={Math.round(250 * u)} color="currentColor" label="命运的波纹" /></div>
      <button
        type="button" className="ar-hold" aria-label="长按注入命运的波纹" disabled={done} onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => { if (e.pointerType !== 'mouse' || e.button === 0) run(1); }} onPointerUp={() => run(-1)} onPointerCancel={() => run(-1)} onPointerLeave={() => run(-1)}
        onKeyDown={(e) => { if (e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); if (!e.repeat) run(1); }} onKeyUp={() => run(-1)} onBlur={() => run(-1)}
      />
    </>
  );
};

export function LongReadingFlow({ initialReading = null, onBack }: { /** 从档案里点开的那条 */ initialReading?: LongReading | null; onBack: () => void }) {
  const f = useLongReading(initialReading, onBack), channel = useUiChannel(), u = useUnit();
  const { phase, reading } = f, done = phase === 'done' && !!reading, open = phase === 'turn' || phase === 'read' || done, waiting = phase === 'read' && !f.text && !f.error;
  if (phase === 'done' && !reading) return null;

  // ── 桌上的牌 ──
  const four = done ? reading!.picked.length > 3 : periodHasBase(f.period), n = four ? 4 : 3, places = spreadPositionsFor(done ? reading!.period : f.period, n).map((x) => copyText(x));
  const cards: TableCard[] = [];
  if (done && f.spread.length !== reading!.picked.length) {
    // 档案里打开的：没有抽牌那一段，牌已经摊开在桌上
    toSeats(reading!.picked).forEach((seat, i, all) => cards.push({ id: `l${i}`, seat, up: true, tag: places[i], pose: pose.spread(channel, i, all.length) }));
  } else {
    const spot = (k: number, scale = 1): Partial<TableCard> & Pick<TableCard, 'pose'> => (waiting ? { pose: pose.round(channel, k, n) } : { pose: pose.spread(channel, k, n, scale), tag: places[k] });
    if (four) cards.push({
      id: 'base', seat: f.base ?? BLANK, up: open,
      ...(open ? spot(0) : phase === 'form' ? spot(0, 0.86) : phase === 'base' ? { pose: pose.pile(f.base ? 6 : 3, f.base ? 0.78 : 0.68), state: f.base ? 'on' : undefined } : { pose: [-40, -210, -10, 0.5], state: 'gone' }),
    });
    (f.seats.length ? f.seats : BLANKS).forEach((seat, i) => {
      const at = f.picked.indexOf(i), k = four ? at + 1 : at;
      const where: Partial<TableCard> & Pick<TableCard, 'pose'> = phase === 'form' ? (i < 3 ? spot(four ? i + 1 : i, 0.86) : { pose: pose.pile(i), state: 'gone' })
        : phase === 'base' ? { pose: pose.pile(i % 3), state: i < 3 ? undefined : 'gone' }
          : phase === 'pick' ? { pose: pose.six(channel, i), state: at >= 0 ? 'on' : undefined, no: at >= 0 ? at + 1 : undefined }
            : at >= 0 ? { ...spot(k), up: true, wait: phase === 'turn' ? k * TURN_STEP : 0 } : { pose: pose.away(channel, i, 6), state: 'gone' };
      cards.push({ id: `c${i}`, seat, ...where });
    });
  }
  const height = phase === 'form' ? (four ? 160 : 188) : phase === 'base' ? 286 : phase === 'pick' ? 296 : waiting ? 266 : phase === 'turn' ? 248 : four ? 192 : 230;
  // 底色那张排在最前面：点到的是第几张要减回去
  const tapped = (i: number) => f.toggle(four ? i - 1 : i);

  return (
    <>
      <div className="ar-top" data-low={phase === 'base' ? 'ring' : ''}>
        <CardTable
          cards={cards} height={height} turn={open ? 2 : phase === 'pick' ? 1 : 0} onTap={phase === 'pick' ? tapped : undefined} label={(i) => copyFill('第 {0} 张牌，背面朝上', four ? i : i + 1)}
          ringY={waiting ? ROUND_Y : 0} ring={waiting && <ThinkingCircle bare variant={channel === 'p5' ? 'pentagram' : 'hexagram'} progress={f.progress} size={Math.round(256 * u)} color="currentColor" label={f.thinking ? '三张牌正在被放在一起推演' : '正在展开牌阵'} />}
        >
          {phase === 'base' && <>{channel === 'p3' && <Mask index={0} />}<Hold done={!!f.base} onDone={f.infuse} /></>}
        </CardTable>
        {phase === 'base' && <BondPlate id={f.base ? 'b1' : 'b0'} word="FATE" title={f.base ? '命运的波纹已注入' : '请您注入命运的波纹'} text={f.base ? <>底色已定，稍后与三张牌一起翻开</> : <>长按牌堆，直到波纹注满</>} />}
        {phase === 'pick' && <BondPlate id="pick" word="ARCANA" title="选出三张" badge={<><small>Draw</small><b>{3 - f.picked.length}</b></>} facts={[<>从六张牌中选出三张</>]} text={<>依次点击 = 依次进入牌阵：{places.slice(four ? 1 : 0).join(' → ')}</>} />}
        {(phase === 'turn' || phase === 'read') && (
          <BondPlate
            id="read" word="READING" title={copyText(PERIOD_LABELS[f.period].label)} badge={waiting ? <><small>解读</small><b>{Math.round(f.progress * 100)}%</b></> : undefined}
            facts={[phase === 'turn' ? <>揭示牌阵…</> : f.error ? <>解读遇到了阻碍</> : !waiting ? <>解读者正在落笔</> : f.thinking ? <>三张牌正在被放在一起推演</> : <>正在展开牌阵</>]}
            text={f.error ? undefined : phase === 'turn' ? <>三张牌依次翻开，等候星象的解读</> : <>离开这页也不会中断，回来接着看。</>}
          />
        )}
        {done && <DetailPlate reading={reading!} />}
      </div>

      <div className="ar-read lk" data-ask={phase === 'form' ? '' : undefined}>
        {phase === 'form' && (
          <>
            {f.kept && (
              <LkGroup name={<>上次的占卜没有生成完</>} note={copyText(PERIOD_LABELS[f.kept.period].label)}>
                <div className="ar-in"><p className="ar-you">{f.kept.question}</p><div className="ar-acts"><AltButton onClick={f.discard}>放弃</AltButton><button type="button" className="bg-primary text-white" onClick={f.resume}>用同一副牌继续</button></div></div>
              </LkGroup>
            )}
            {f.full && <LkHint tone="warn">当前已有 {f.active} 条活跃占卜（上限 {LONG_CAP}）。请先归档或等已有占卜过期（14 天）后再发起新的。</LkHint>}
            {f.noKey && <NoKey>中长期占卜需要 AI 解读，请先在「设置 → AI 服务」中配置 API 密钥。</NoKey>}
            <Field label="你想要询问什么？" hint={`${f.question.length} / 300`}><textarea value={f.question} rows={4} maxLength={300} className="w-full px-3 py-2.5" placeholder="例：我最近对工作的方向感到迷茫，接下来该如何取舍？" onChange={(e) => f.setQuestion(e.target.value.slice(0, 300))} /></Field>
            <Field label="时间周期" group>
              <Chips big cols={3} label="时间周期" value={f.period} onPick={f.setPeriod} items={PERIODS.map((p) => ({ value: p, label: <><b>{copyText(PERIOD_LABELS[p].label)}</b><small>{copyText(PERIOD_LABELS[p].days)}</small></> }))} />
            </Field>
            <button type="button" className="ar-go bg-primary text-white" disabled={!f.question.trim() || f.full || f.noKey} onClick={f.start}>开始洗牌</button>
          </>
        )}
        {phase === 'base' && !f.base && <div className="ar-acts"><AltButton onClick={f.toForm}>返回</AltButton></div>}
        {phase === 'pick' && <div className="ar-acts"><AltButton onClick={f.toForm}>返回</AltButton><button type="button" className="bg-primary text-white" disabled={f.picked.length !== 3} onClick={f.reveal}>揭示（{f.picked.length}/3）</button></div>}
        {(phase === 'turn' || phase === 'read') && <LkGroup name={<>所问</>}><div className="ar-in"><p>{f.question}</p></div></LkGroup>}
        {phase === 'read' && f.text && <LkGroup name={<>解读</>} note={f.busy ? <TalkDots /> : <>写到一半</>}><Prose text={f.text} /></LkGroup>}
        {f.error && (phase === 'read' || phase === 'pick') && <FormError>{f.error}</FormError>}
        {f.error && phase === 'read' && (
          <div className="ar-acts">
            {f.canGoOn && <button type="button" className="bg-primary text-white" onClick={f.goOn}>接着写</button>}
            {f.canKeep && <AltButton data-testid="long-accept" onClick={f.keep}>就用这些</AltButton>}
            <AltButton onClick={f.redo}>返回抽卡重试</AltButton>
          </div>
        )}
        {done && <DetailBody reading={reading!} setReading={f.setReading} opened={!!initialReading} promptUser={f.promptUser} onBack={f.close} />}
      </div>
    </>
  );
}
