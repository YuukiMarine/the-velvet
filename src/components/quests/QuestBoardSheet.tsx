/**
 * 委托板（2.7.0.6 第 6 轮 · PRD §11.3）：「今日委托」一张张翻着挑，「本周委托」是一张清单，点哪条，底下那块就写哪条，做完了在那里领。
 *   蓝 —— P3R 伊丽莎白的 REQUEST：细斜的编号、青字青签，选中的是压着粉线的白条，底下一块 Task
 *   黄 —— P4R 的技能表：半枚黑药丸画图标，灰药丸写给多少 SP，选中的是上绿下红的黑胶囊，说明在黑色的 INFO 里
 *   红 —— P5R 右上角的任务提示：一整块黑，『』夹着的白字，选中的是红条黑字；领到盖一枚 MISSION ACCOMPLISHED 那样的圆章
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { SheetModal } from '@/components/SheetModal';
import { CrossIcon } from '@/components/icons';
import { P5AttrGlyph, starPts } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { LocalErrorBoundary } from '@/components/ui/LocalErrorBoundary';
import { copyText, t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId, Quest, QuestTemplateId } from '@/types';
import { AltButton, Entry, FormNote, MiniTag, PartHead, TinyKey } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import type { MarkName } from '@/ui/marks';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { triggerNavFeedback, triggerSuccessFeedback } from '@/utils/feedback';
import { LIFE_QUEST_REROLLS, type LifeQuest } from '@/utils/lifeQuests';
import { QUEST_UNLOCK, questHint, questTitle } from '@/utils/questBoard';
import { useLifeQuests, type LifeStatus } from './useLifeQuests';
import { useQuestBoard, useQuestSeen, type QuestBoardItem } from './useQuestBoard';
import './board.css';

type Names = Record<AttributeId, string>;

const md = (key: string) => `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}`;
/** 带着用户自己起的属性名的那两种不过文案表 */
const titleOf = (q: Quest, names: Names) => (q.params?.attribute ? questTitle(q, names) : copyText(questTitle(q, names)));

const GLYPH: Partial<Record<QuestTemplateId, MarkName>> = {
  bigdeal_steps: 'peak', all_todos_3days: 'check', record_7days: 'calendar', streak_3days: 'flame', tarot_3days: 'cards', pact_once: 'pair', images_2: 'camera',
  summary_1: 'scroll', ledger_3: 'receipt', battle_once: 'swords', important_2: 'star', life_3: 'basket', trial_3: 'hourglass', focus_150: 'clock',
};
const Glyph = ({ q, size }: { q: Quest; size: number }) => (q.params?.attribute ? <P5AttrGlyph id={q.params.attribute} size={size} color="currentColor" /> : <Mark name={GLYPH[q.templateId] ?? 'clip'} size={size} />);

/** 领到的那枚章：盖在说明那块上（用户：点了领取要有个反馈）。fresh = 刚领的，砸下来；早就领了的直接在那儿 */
const Stamp = ({ sp, fresh }: { sp: number; fresh: boolean }) => {
  const channel = useUiChannel(), bold = useBoldness(), id = useId().replace(/:/g, '');
  const word = sp > 0 ? `+${sp}` : copyText('收下了'), got = copyText('已领取');
  return (
    <span className="qb-stamp">
      <motion.span
        role={fresh ? 'status' : undefined} aria-live={fresh ? 'polite' : undefined} data-quest-stamp
        initial={!fresh ? false : bold ? { opacity: 0, scale: 1.9, rotate: -24 } : { opacity: 0 }} animate={{ opacity: 1, scale: 1, rotate: channel === 'p5' ? -4 : -7 }} transition={bold ? { type: 'spring', stiffness: 520, damping: 17 } : { duration: 0.15 }}
      >
        {channel === 'p5' ? (
          <svg viewBox="0 0 220 180" role="img" aria-label={`${word}${sp > 0 ? ' SP' : ''} ${got}`}>
            <defs><path id={id} d="M-94 -40H88L99 39H-83Z" /></defs>
            <g className="qb-seal">
              <circle cx="110" cy="90" r="68" strokeWidth="21" /><circle cx="110" cy="90" r="68" strokeWidth="14" />
              <polygon points={starPts(110, 89, 59)} strokeWidth="9" /><polygon points={starPts(110, 89, 59)} />
              <g transform="translate(110 92) rotate(-15)">
                <use href={`#${id}`} className="qb-band" /><path d="M-101 -40H92M-90 39H103" strokeWidth="8" /><path d="M-101 -40H92M-90 39H103" strokeWidth="4" />
                <text x="-2" y={sp > 0 ? 6 : 4} textAnchor="middle" className="qb-big" style={sp > 0 ? undefined : { fontSize: 34 }}>{word}{sp > 0 && <tspan dx="5" className="qb-unit">SP</tspan>}</text>
                <text x="3" y="31" textAnchor="middle" className="qb-small">{got}</text>
              </g>
              {/* 磨掉的几道：底本来就是黑的，黑线只在红白上露出来 */}
              <path className="qb-worn" d="M40 58 78 44M58 122l34-13M96 26l30-9M140 62l38-15M120 138l46-18M66 88l22-9M148 100l24-9M92 152l24-8M36 98l14-5" />
            </g>
          </svg>
        ) : (
          <><b data-word={sp > 0 ? undefined : ''}>{word}{sp > 0 && <small>SP</small>}</b><i>{got}</i></>
        )}
      </motion.span>
    </span>
  );
};

// ── 本周委托 ─────────────────────────────────────────────────────────

const Row = ({ item, i, on, names, onPick }: { item: QuestBoardItem; i: number; on: boolean; names: Names; onPick: () => void }) => {
  const channel = useUiChannel(), { quest, progress, done, claimed } = item, title = titleOf(quest, names);
  return (
    <li style={{ '--i': i, '--p': claimed ? 1 : progress / Math.max(1, quest.target) } as CSSProperties}>
      <button type="button" className="qb-row" data-s={claimed ? 'got' : done ? 'ready' : 'open'} aria-pressed={on} onClick={onPick}>
        <i aria-hidden className="qb-no">{channel === 'p3' ? i + 1 : channel === 'p5' ? null : claimed ? <Mark name="tick" size={16} /> : <Glyph q={quest} size={17} />}</i>
        <b className="qb-name"><span>{title}</span></b>
        <span className="qb-sp"><b>+{quest.rewardSp}</b><small>SP</small></span>
        <span className="qb-tag"><em>{claimed ? '已领取' : done ? '可领取' : `${progress}/${quest.target}`}</em></span>
        <span aria-hidden className="qb-bar"><i /></span>
      </button>
    </li>
  );
};

const Weekly = ({ items, names, flash, swapUsed, swapNote, onClaim, onSwap }: {
  items: QuestBoardItem[]; names: Names; /** 刚领的那条（格子号）给了多少 SP */ flash: { slot: number; sp: number } | null;
  swapUsed: boolean; swapNote: string; onClaim: (item: QuestBoardItem) => void; onSwap: (id: string) => void;
}) => {
  const channel = useUiChannel(), hasSp = useAppStore((s) => !!s.battleState);
  const [pick, setPick] = useState<number | null>(null);
  // 没点过就停在能领的那条上；领完盖章的工夫还停在原处，章收了自己挪到下一条能领的
  const at = (test: (x: QuestBoardItem) => boolean) => items.findIndex(test);
  const picked = at((x) => x.quest.slot === pick), stay = at((x) => x.quest.slot === flash?.slot), ready = at((x) => x.done && !x.claimed);
  const cur = picked >= 0 ? picked : stay >= 0 ? stay : Math.max(0, ready >= 0 ? ready : at((x) => !x.claimed));
  const item = items[cur], { quest } = item, fresh = flash?.slot === quest.slot;
  const from = quest.autoClaimed ? '上周替你领的' : quest.swapped ? '换来的' : '';
  return (
    <div className="qb-list">
      {channel === 'p3' && <p aria-hidden className="qb-cols"><span>No.</span><span>Quest</span><span>SP</span><span>Status</span></p>}
      <ul className="qb-rows">{items.map((x, i) => <Row key={x.quest.slot} item={x} i={i} on={i === cur} names={names} onPick={() => setPick(x.quest.slot)} />)}</ul>
      <section className="qb-task" data-s={item.claimed ? 'got' : item.done ? 'ready' : 'open'} aria-label={titleOf(quest, names)}>
        <div key={quest.id} className="qb-in">
          <h5 className="qb-h">{channel === 'p5' ? <Ransom text={t('quest.task.p5')} seed="quest-target" /> : t(`quest.task.${channel === 'neutral' ? 'plain' : channel}`)}</h5>
          <p className="qb-say">{copyText(questHint(quest))}{from && <span data-testid={quest.swapped ? 'quest-swapped' : undefined}>（{copyText(from)}）</span>}</p>
        </div>
        {!item.done && !item.claimed && (
          <div className="qb-do">
            {!swapUsed && <AltButton className="vf-sm" data-testid="quest-swap" onClick={() => onSwap(quest.id)}>换一张</AltButton>}
            <small data-testid="quest-swap-note">{swapNote || (swapUsed ? '本周的「换一张」用过了，下周一再来' : '不想做可以换掉，每周一次')}</small>
          </div>
        )}
        {item.done && !item.claimed && (
          <>
            <button type="button" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={() => { setPick(null); onClaim(item); }}>{hasSp ? <>领取 +{quest.rewardSp} SP</> : '领取'}</button>
            {!hasSp && <small className="qb-tip">还没在「逆影战场」召唤过面具，这回领取不加 SP。</small>}
          </>
        )}
        {item.claimed && <Stamp key={`stamp-${quest.id}`} sp={fresh ? flash.sp : hasSp ? quest.rewardSp : 0} fresh={fresh} />}
      </section>
    </div>
  );
};

// ── 今日委托 ─────────────────────────────────────────────────────────

const Slip = ({ q, status, names, index, total, onAdd }: { q: LifeQuest; status: LifeStatus; names: Names; index: number; total: number; onAdd: () => void }) => (
  <article className="qb-slip" data-testid="life-quest" data-n={index % 3}>
    <p className="qb-cap">
      <b>{names[q.attribute] ?? q.attribute} +{q.points}</b>
      {/* 第四张：AI 按最近记录写的（第 17 批） */}
      {q.ai && <span data-testid="life-ai-tag"><MiniTag hot>AI</MiniTag></span>}
      <i>{index + 1}/{total}</i>
    </p>
    <h5 className="qb-title" data-testid="life-quest-title"><span>{q.title}</span></h5>
    <p className="qb-say">{copyText(q.hint)}</p>
    {status === 'new'
      ? <button type="button" onClick={onAdd} className="w-full rounded-xl bg-primary py-3 font-bold text-white">加入今日任务</button>
      : <p className="qb-ok"><Mark name="tick" size={17} />{status === 'done' ? '已完成' : '已加入今日任务'}</p>}
  </article>
);

/**
 * 合成一张（第 14 批用户口径）：左右滑 / 点箭头切换，带滑入滑出动画；底下的点能直接跳，
 * 已加入的那张换成勾。换一批后回到第一张。
 */
const Slips = ({ items, statusOf, onAdd, onView, names, side }: {
  items: LifeQuest[]; statusOf: (q: LifeQuest) => LifeStatus; onAdd: (q: LifeQuest) => void; /** 翻到这张（学取舍用） */ onView?: (q: LifeQuest) => void; names: Names; /** 翻页那一行的右边 */ side?: ReactNode;
}) => {
  const channel = useUiChannel(), n = items.length, batch = items.map((q) => q.key).join('|');
  // 页码带着它属于哪一批：换一批后自动回到第一张（不靠 effect 回拨，免得新批的第 N 张闪一帧、还被记成「翻到了」）
  const [page, setPage] = useState<{ idx: number; dir: number; batch: string }>({ idx: 0, dir: 0, batch });
  const same = page.batch === batch, cur = n ? Math.min(same ? page.idx : 0, n - 1) : 0, dir = same ? page.dir : 0;
  const q = n ? items[cur] : null;
  useEffect(() => { if (q) onView?.(q); }, [q?.key, onView]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!n || !q) return null;
  const go = (d: number) => setPage((p) => ({ idx: (((p.batch === batch ? p.idx : 0) + d) % n + n) % n, dir: d, batch }));
  const jump = (to: number) => setPage((p) => ({ idx: to, dir: to >= (p.batch === batch ? p.idx : 0) ? 1 : -1, batch }));
  const turn = (way: 1 | -1) => (
    <button type="button" className="qb-turn" data-way={way} aria-label={copyText(way > 0 ? '下一张' : '上一张')} data-testid={way > 0 ? 'life-next' : 'life-prev'} onClick={() => go(way)}>
      <svg viewBox="0 0 24 24" aria-hidden><path d="M16 3.500 7 12l9 8.500" /><path d="M16 3.500 7 12l9 8.500" /><path d="M16 5 7 12l9 7Z" /></svg>
    </button>
  );
  return (
    <>
      <div className="qb-deck">
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div
            key={q.key} custom={dir}
            variants={{ enter: (d: number) => ({ x: d >= 0 ? '60%' : '-60%', opacity: 0 }), center: { x: 0, opacity: 1 }, exit: (d: number) => ({ x: d >= 0 ? '-60%' : '60%', opacity: 0 }) }}
            initial="enter" animate="center" exit="exit" transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            drag={n > 1 ? 'x' : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.5}
            onDragEnd={(_, info) => {
              if (info.offset.x < -50 || info.velocity.x < -350) go(1);
              else if (info.offset.x > 50 || info.velocity.x > 350) go(-1);
            }}
          >
            <Slip q={q} status={statusOf(q)} names={names} onAdd={() => onAdd(q)} index={cur} total={n} />
          </motion.div>
        </AnimatePresence>
      </div>
      {(n > 1 || side) && (
        <div className="qb-pager">
          {n > 1 && (
            <span>
              {turn(-1)}
              {items.map((x, i) => {
                const on = i === cur, held = statusOf(x) !== 'new';
                return (
                  <button key={x.key} type="button" className="qb-dot" data-on={on || undefined} data-in={(held && !on) || undefined} aria-current={on || undefined} onClick={() => jump(i)} aria-label={`第 ${i + 1} 张${held ? '（已加入）' : ''}`} data-testid="life-dot">
                    {held && !on ? <Mark name="tick" size={12} /> : channel === 'p5' ? <Mark name="star" size={on ? 21 : 13} /> : channel === 'p4' && on ? <Mark name="gleam" size={22} /> : <i />}
                  </button>
                );
              })}
              {turn(1)}
            </span>
          )}
          {side}
        </div>
      )}
    </>
  );
};

export const QuestBoardSheet = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const board = useQuestBoard(), life = useLifeQuests(open), bold = useBoldness();
  const { achievements, setCurrentPage, claimQuest, swapQuest, refreshQuests, questNotice, clearQuestNotice } = useAppStore(useShallow((s) => ({
    achievements: s.achievements, setCurrentPage: s.setCurrentPage, claimQuest: s.claimQuest, swapQuest: s.swapQuest, refreshQuests: s.refreshQuests, questNotice: s.questNotice, clearQuestNotice: s.clearQuestNotice,
  })));
  // 「受人之托」（第 31 批）：目标次数读成就本身（不再写死 10），够数了给一个去成就页领取的入口
  const taker = achievements.find((a) => a.condition.type === 'quests_claimed'), takerNeed = taker?.condition.value ?? 10;
  const [flash, setFlash] = useState<{ slot: number; sp: number } | null>(null);
  const [swapNote, setSwapNote] = useState('');
  const markSeen = useQuestSeen((s) => s.mark);
  useEffect(() => { if (open) void refreshQuests(); }, [open, refreshQuests]);
  // 打开就算看过本周的委托：入口的红点消掉
  useEffect(() => { if (open && board.unlocked && board.items.length) markSeen(board.range.weekKey); }, [open, board.unlocked, board.items.length, board.range.weekKey, markSeen]);
  const swapUsed = board.items.some((i) => i.quest.swapped), allClaimed = board.items.length > 0 && board.items.every((i) => i.claimed);
  const swap = async (id: string) => {
    triggerNavFeedback();
    const res = await swapQuest(id);
    setSwapNote(res.ok ? '' : (res.reason ?? copyText('换不了')));
  };
  const claim = async ({ quest }: QuestBoardItem) => {
    triggerNavFeedback();
    const res = await claimQuest(quest.id);
    if (!res.ok) return;
    triggerSuccessFeedback();
    const mine = { slot: quest.slot, sp: res.sp };
    setFlash(mine);
    window.setTimeout(() => setFlash((f) => (f === mine ? null : f)), 1700);
  };
  // 一开始只写「换一批」；换过一次才写剩几次（第 16 批用户口径）
  const reroll = !life.waiting && life.items.length > 0 && !life.allTouched && (
    <AltButton className="vf-sm" onClick={life.reroll} disabled={life.rerollsLeft <= 0} data-testid="life-reroll">
      {life.rerollsLeft <= 0 ? '今天换不了了' : life.rerollsLeft < LIFE_QUEST_REROLLS ? `换一批（剩 ${life.rerollsLeft} 次）` : '换一批'}
    </AltButton>
  );
  return (
    <SheetModal isOpen={open} onClose={onClose} title="委托板">
      <LocalErrorBoundary resetKey={`${board.range.weekKey}|${board.items.length}|${life.items.length}`} fallback={<p className="vf-h py-8 text-center">委托板这一块出了问题，先跳过了。更新 App 后再试。</p>}>
        <div className="qb" data-still={bold ? undefined : ''}>
          {/* 今日委托（第 13 轮加，第 14 批改名并合成一张可左右切的卡）：不用解锁，每天三张 */}
          <section data-testid="life-quests">
            <PartHead label="今日委托" note={life.items.some((q) => q.ai) ? '三张题库 + 一张 AI 写的' : '每天三张 · 左右滑着挑'} />
            {/* 自定义属性名、题目和属性的对应还在路上（第 17 批）：多半一两秒就好 */}
            {life.waiting
              ? <p data-testid="life-waiting" className="qb-wait"><i aria-hidden />正在按你的属性准备今日委托…</p>
              : <Slips items={life.items} statusOf={life.statusOf} onAdd={(q) => void life.add(q)} onView={life.markViewed} names={board.attributeNames} side={reroll} />}
            {life.attrNote && !life.waiting && <p data-testid="life-attr-note" className="vf-h">{copyText(life.attrNote)}</p>}
          </section>

          <section>
            <PartHead label="本周委托" note={board.unlocked ? `${md(board.range.days[0])} – ${md(board.range.days[6])} · 周一刷新` : undefined} />
            {!board.unlocked ? (
              <Entry face={<Mark name="lock" size={19} />} text="还没解锁" note={`自己记满 ${QUEST_UNLOCK.minDays} 天、${QUEST_UNLOCK.minRecords} 条记录就开：每周一刷新三张，做完来领 SP。`} />
            ) : (
              <>
                <AnimatePresence>
                  {questNotice && (
                    <motion.div key="notice" className="mb-3" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                      <Entry fresh text={questNotice} side={<TinyKey label="知道了" onTap={clearQuestNotice}><CrossIcon /></TinyKey>} />
                    </motion.div>
                  )}
                </AnimatePresence>
                {board.items.length > 0 && <Weekly items={board.items} names={board.attributeNames} flash={flash} swapUsed={swapUsed} swapNote={swapNote} onClaim={(x) => void claim(x)} onSwap={(id) => void swap(id)} />}
                {board.foreign > 0 && <p className="vf-h" data-testid="quest-foreign-note">有 {board.foreign} 条委托来自更新的版本，这个版本还看不懂——更新 App 后就能看到。</p>}
                {board.loaded && board.items.length === 0 && board.foreign === 0 && <p className="vf-h py-6 text-center">本周的委托还在路上，稍后再来。</p>}
                {allClaimed ? <FormNote>本周三张都收下了，岁时册里多了一枚「委托全清」。</FormNote> : <p className="vf-h">做完的委托要自己来领；上周没领的，下周一会替你领。</p>}
                {taker && !taker.unlocked && board.claimedTotal >= takerNeed
                  ? <div className="mt-3" data-testid="quest-taker-line"><Entry fresh face={<Mark name="trophy" size={19} />} text="成就「受人之托」达成了" note="去成就页领取" side={<Mark name="play" size={13} />} onTap={() => { onClose(); setCurrentPage('achievements'); }} /></div>
                  : <p className="vf-h" data-testid="quest-taker-line">累计领取 {board.claimedTotal} 次 · 成就「受人之托」{taker?.unlocked ? '已解锁' : `${Math.min(board.claimedTotal, takerNeed)} / ${takerNeed}`}</p>}
              </>
            )}
          </section>
        </div>
      </LocalErrorBoundary>
    </SheetModal>
  );
};
