/**
 * 显形仪式的台子：区层显形和顶阙的伪神显形共用，放在 SheetModal（stage="rite" / "final"）里。
 * 上面一块是塔里的画，当中站着还没成形的影子——先只看得见眼睛，每答一句多露出一截；
 * 底下是它说的话（对白框）和让人选的几句（选择窗），都是三作里原有的两种窗。
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Scene } from '@/components/battle/arena/Scene';
import { Foe } from '@/components/battle/stage/Foe';
import { LiveStreamPreview } from '@/components/battle/StreamPreview';
import { TalkBox } from '@/components/talk/Talk';
import type { DialogOption } from '@/ui/dialog/choice';
import { Choices } from '@/ui/dialog/confirmViews';
import { FormError } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { REVEAL_EXIT_AFTER_MS } from '@/utils/revealJobs';
import '@/components/battle/arena/lobby.css';
import './rite.css';

/** 它还没有名字 */
export const NOBODY = '？？？';

/** 三档影子（Foe.tsx）眼睛各在哪儿：画在它外面，黑成一团的时候也亮着 */
const EYES = [
  'M106 116c5-7 13-6 17 0-4 7-13 7-17 0ZM137 112c5-7 14-7 18-1-4 8-14 8-18 1Z',
  'M110 62c5-6 12-5 16 0-4 7-12 7-16 0ZM134 62c4-6 12-6 16 0-4 7-12 7-16 0Z',
  'M99 106c8-8 18-7 24 1-6 10-18 9-24-1ZM137 107c6-8 16-9 24-1-6 10-18 11-24 1Z',
];
const Unknown = ({ level, seen, busy }: { level: number; seen: number; busy?: boolean }) => (
  <span className="ri-foe" data-seen={seen} data-busy={busy || undefined}>
    <Foe level={level} />
    <svg viewBox="-24 -14 308 280" className="ri-eyes"><g className="fo-body"><path d={EYES[level <= 2 ? 0 : level <= 4 ? 1 : 2]} /></g></svg>
  </span>
);

export interface RiteViewProps {
  level: number;
  /** 影子露出了多少，0（只有眼睛）到 3 */
  seen: number;
  /** 正在成形：一直不稳 */
  busy?: boolean;
  /** 地名条：第几区层、这一层叫什么 */
  place: ReactNode; name: ReactNode;
  /** 右上角它的牌子：血量、攻击 */
  facts?: ReactNode[];
  /** 问到第几句 / 一共几句 */
  step?: [now: number, all: number];
  /** 顶阙：整块画镀成金的 */
  gold?: boolean;
}
export const RiteView = ({ level, seen, busy, place, name, facts = [], step, gold = false }: RiteViewProps) => {
  const skin = useUiChannel();
  return (
    <div className={`ri-view ly ly${skin === 'neutral' ? '0' : skin[1]}`}>
      <div className={`ri-pic ${gold ? 'ri-gold' : ''}`}>
        <Scene skin={skin} climbed={level / 5} />
        <i className="ri-fog" />
        <Unknown level={level} seen={seen} busy={busy} />
        {facts.length > 0 && <div className="ly-goal"><p><i aria-hidden /><b>{NOBODY}</b></p><div>{facts.map((x, i) => <span key={i}>{x}</span>)}</div></div>}
        <p className="ly-plate"><span><small>{place}</small><b>{name}</b></span></p>
        {step && <p className="ri-pips" role="img" aria-label={`第 ${step[0]} 句，共 ${step[1]} 句`}>{Array.from({ length: step[1] }, (_, i) => <i key={i} data-on={i < step[0] || undefined} />)}</p>}
      </div>
    </div>
  );
};

/** 它在说话 */
export const RiteTalk = ({ name = NOBODY, children }: { name?: string; children: ReactNode }) => <TalkBox side="them" name={name} last fresh>{children}</TalkBox>;
export const RiteHint = ({ children, testId }: { children: ReactNode; testId?: string }) => <p className="ri-hint" data-testid={testId}>{children}</p>;

/** 生成跑了多久。头 30 秒退不出去，过了才露出「转到后台」 */
export const useRiteClock = (startedAt: number | undefined, running: boolean) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running, startedAt]);
  const s = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  return { canLeave: running && s * 1000 >= REVEAL_EXIT_AFTER_MS, clock: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
};

/** 生成中：它一边想一边嘟囔。出口的位置一开始就留好，30 秒后只淡进来——有「冒出来」的动作会让人以为提前显形了 */
export const RiteThinking = ({ line, text, note, canLeave, options }: { line: string; text: string; note: ReactNode; canLeave: boolean; options: DialogOption[] }) => (
  <>
    <TalkBox side="them" name={NOBODY} last live label={line}><div className="ri-line"><p>{line}</p><LiveStreamPreview text={text} /></div></TalkBox>
    <div className="ri-exit" data-on={canLeave || undefined} aria-hidden={!canLeave}>
      <RiteHint>{note}</RiteHint>
      <Choices options={options.map((o) => ({ ...o, disabled: !canLeave }))} />
    </div>
  </>
);

/** 没成：说一半断了，或者整个出错。原因和「这一步用的是哪个模型」照实写 */
export const RiteTrouble = ({ cut, error, hint, model, options }: { /** 说到一半断的，能接着说 */ cut: boolean; error?: string; hint?: ReactNode; model?: ReactNode; options: DialogOption[] }) => (
  <>
    <RiteTalk>{cut ? <>等等……我还没说完。</> : <>……听不清。再靠近一点。</>}</RiteTalk>
    {error && <FormError>{error}</FormError>}
    {error && hint && <RiteHint>{hint}</RiteHint>}
    {error && model && <RiteHint testId="reveal-model">{model}</RiteHint>}
    <Choices options={options} />
  </>
);
