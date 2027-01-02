/**
 * 庆祝画面：升级、解锁、做完一件事。全站的庆祝都从这里走，画法按频道分在 p3 / p4 / p5 / plain 里。
 *
 *   stat    属性升级        整屏，五项属性那幅画，涨的那一项当场长一截
 *   level   满级以后涨精通星  整屏，五维等级一起摆出来
 *   unlock  成就、技能、喜报  整屏
 *   done    做完一件事      横在当中的一条，底下的页面还看得见
 *
 * 一场分四段（12-31 作者：后半段不能定在那里）：零件飞进来 → 停着也一直有呼吸 → 一秒出头再来一下重音 → 退场。
 *   done 的退场是零件各自飞走；整屏的是一道频道色的斜带扫过去，扫到正中时把画面换掉。除了进场，动作都在 motion.css。
 *
 * 守着的规矩：随时能关（到点自己关、点任意处、✕，安卓返回键和 ESC 也算）；声音每次打开只响一次；
 * 跳音符的个数 = 加的点数，四个频道都有，挂在幕布层。
 *
 * 画面都在 390×844 的画板上按像素摆，中间 700 高是安全区，出界的只有底图；--k 把画板缩到屏幕里。
 */
import { useEffect, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { MusicalNotes } from '@/components/MusicalNotes';
import { showLkToast } from '@/components/ledger/ui/toast';
import { useFlow } from '@/flow';
import { copyText } from '@/i18n/core';
import { inSlot } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { CloseKey } from '@/ui/dialog/sheetSkins';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useAutoClose } from '@/utils/useAutoClose';
import { useFeedbackOnce } from '@/utils/useFeedbackOnce';
import { zClass } from '@/utils/zIndex';
import type { StatFace } from '@/components/status/face';
import type { EmblemKind } from './emblems';
import { Leaving } from './leave';
import { DoneP3, LevelP3, UnlockP3 } from './p3';
import { DoneP4, LevelP4, UnlockP4 } from './p4';
import { DoneP5, LevelP5, UnlockP5 } from './p5';
import { ScenePlain } from './plain';
import { showIn } from './showIn';
import { StatUpP3, StatUpP4, StatUpP5 } from './ranks';
import './cheer.css';
import './motion.css';

export interface CheerStat extends StatFace { /** 这次升的就是它 */ up: boolean }

export interface CheerProps {
  isOpen: boolean;
  onClose: () => void;
  scene: 'stat' | 'level' | 'unlock' | 'done';
  /** 画面里那句拉丁大字 */
  shout: string;
  /** 中文标题：恭喜升级 / 今日完成 */
  heading: string;
  /** 主角：属性名 / 成就名 / 任务名（用户写的字原样放） */
  name: string;
  /** 等级从多少到多少，涨之前叫什么称号；star = 满级以后的精通星 */
  from?: number; to?: number; was?: string; star?: boolean;
  /** 离下一级还差多少点 */
  next?: number;
  stats?: CheerStat[];
  /** 加了多少点：跳几个音符，也是大字前面的那个数 */
  points?: number;
  /** 一条进度：愿望、大事走到哪了 */
  meter?: { pct: number; value: ReactNode; label?: ReactNode };
  lines?: ReactNode[];
  /** 解锁画面里那张牌上的图案 */
  emblem?: EmblemKind;
  /** 这枚成就自己的图形（表情）：牌上画它，红频道镀成金奖章 */
  pin?: string;
  /** 解锁画面的主角换成一张真的牌（入队：你选的代表牌），face 按给的宽度画，高是宽的 1.6 倍；seal 盖在旁边那张小牌上 */
  card?: { face: (width: number) => ReactNode; seal: ReactNode };
  /** 祈愿：当中升起一颗十字星；both = 互祈，两颗撞成一颗 */
  wish?: 'sent' | 'both';
  /** 几毫秒后自己关 */
  ms?: number;
  /** 每次打开只叫一次：音效、震动接在这 */
  onShown?: () => void;
}
export type SceneProps = Omit<CheerProps, 'isOpen' | 'onClose' | 'onShown' | 'ms'>;

const scaleNow = () => Math.min(window.innerWidth / 390, window.innerHeight / 700, 1.35);
export const useBoardScale = (on: boolean): number => {
  const [k, setK] = useState(scaleNow);
  useEffect(() => {
    if (!on) return;
    const fit = () => setK(scaleNow());
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [on]);
  return k;
};

const SCENES = {
  p3: { stat: StatUpP3, level: LevelP3, unlock: UnlockP3, done: DoneP3 },
  p4: { stat: StatUpP4, level: LevelP4, unlock: UnlockP4, done: DoneP4 },
  p5: { stat: StatUpP5, level: LevelP5, unlock: UnlockP5, done: DoneP5 },
  neutral: { stat: ScenePlain, level: ScenePlain, unlock: ScenePlain, done: ScenePlain },
} as const;

/**
 * 音符先在原地蹦两下再飞走。落脚点挑没有字的地方：蓝站在色带上沿，红站在标题条上沿，自定义站在卡片上沿；
 * 黄站在色带上沿、名字签的右边，名字长到折行时签子会占满，改到色带下面。
 */
const perchOf = (skin: keyof typeof SCENES, name: string): [x: number, y: number] =>
  skin === 'p3' ? [-90, -154] : skin === 'p5' ? [-150, -180] : skin === 'neutral' ? [-80, -112] : name.length > 11 ? [-60, 170] : [-30, -56];

const Frame = ({ boxRef, onClose, scene }: { boxRef: Ref<HTMLDivElement>; onClose: () => void; scene: SceneProps }) => {
  const skin = useUiChannel(), k = useBoardScale(true), bold = useBoldness(), Scene = SCENES[skin][scene.scene];
  return (
    <Leaving full={scene.scene !== 'done'}>{({ out, quick, sweep }) => (
      <motion.div
        ref={boxRef} role="dialog" aria-modal="true" aria-label={`${scene.heading}：${scene.name}`}
        data-form={formAttr(skin)} data-scene={scene.scene} data-still={!bold || undefined} data-out={out || undefined}
        className={`ch-root fixed inset-0 ${zClass.celebration} overflow-hidden outline-none`}
        initial={{ opacity: 0 }} animate={showIn(skin, 0.12)} exit={quick ? { opacity: 0 } : undefined} transition={{ duration: 0.12 }}
        onClick={onClose}
      >
        <div className="ch-b" style={{ '--k': k } as CSSProperties}><Scene {...scene} /></div>
        <div className={`ch-x vs-${skin}`}><CloseKey onClose={onClose} /></div>
        {bold && (scene.points ?? 0) > 0 && <div aria-hidden className="ch-b pointer-events-none" style={{ '--k': k } as CSSProperties}><MusicalNotes count={scene.points!} perch={perchOf(skin, scene.name)} /></div>}
        {sweep}
      </motion.div>
    )}</Leaving>
  );
};

/** 一小条上写什么：是什么、哪一件、加了几点 / 升到几级 */
const slip = ({ heading, name, points, scene, to, star }: SceneProps): string =>
  [`${heading}${name ? copyText('：') : ''}${name}`, points ? `+${points}` : '', (scene === 'stat' || scene === 'level') && !star && to ? `Lv.${to}` : ''].filter(Boolean).join(' ');

const CheerInner = ({ isOpen, onClose, onShown, ms = 3000, ...scene }: CheerProps) => {
  // 用法里把庆祝改成「只出一小条」（第 51 批 d）：不占屏，顶上滑出一条；过一会儿再算看完，后面排队的才不会顶掉它
  const small = useFlow().celebrate === 'small', line = slip(scene);
  useEffect(() => { if (isOpen && small) showLkToast({ text: line, icon: 'okc', ms: 2600 }); }, [isOpen, small, line]);
  const { ref } = useDialogBase(isOpen && !small, onClose);
  useAutoClose(isOpen, small ? 1700 : ms, onClose);
  useFeedbackOnce(isOpen, onShown);
  if (small) return null;
  return <ModalPortal><AnimatePresence>{isOpen && <Frame boxRef={ref} onClose={onClose} scene={scene} />}</AnimatePresence></ModalPortal>;
};

/** 主题包可以单独给庆祝画面指定一套形制 */
export const Cheer = inSlot('celebrate', CheerInner);
