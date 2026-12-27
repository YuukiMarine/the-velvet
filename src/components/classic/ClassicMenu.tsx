/**
 * 朴素界面 + 蓝的主菜单，照 V2.8.6 那版蓝色界面搬回来：蓝斜块标题、MEMBER PASS、一级一级往右缩的斜条。
 * 选中的那条从左边揭成蓝的、伸到满宽。数据和手势跟三套频道的菜单是同一份（pages/menu/types.ts）。
 */
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { fitPx } from '@/components/cheer/fit';
import { P3R, P3RPage, slantClip } from '@/components/p3r/kit';
import type { MenuEntry, MenuFormProps } from '@/pages/menu/types';
import { springSoft, TAP } from '@/utils/motion';
import './classic-menu.css';

const Corner = ({ className }: { className: string }) => <i aria-hidden className={`cm-corner ${className}`} />;
/** 右边那几个字：连续天数、现在的主题、几项待解锁、影时间、新版本；别的入口右边不写 */
const NOTED = new Set(['statistics', 'theme']);
const Tail = ({ e, on }: { e: MenuEntry; on: boolean }) => (e.key === 'about' ? <>{e.badge}</> : e.badge ? <em className="cm-hot" data-on={on || undefined}>{e.note}</em> : NOTED.has(e.key) ? <small>{e.note}</small> : null);

export const ClassicMenu = ({ entries, selected, profile, gesture, onKey, live, icons, streak }: MenuFormProps & { icons: Record<string, ReactNode>; streak: number }) => (
  <P3RPage>
    <div className="cm relative mx-auto max-w-2xl pb-8">
      <div aria-hidden className="cm-ghost"><span>SYSTEM</span></div>
      <div className="relative inline-block pt-2">
        <h1 data-vt="title" className="cm-title" style={{ clipPath: slantClip(16) }}>菜单</h1><Corner className="bottom-0 right-2 h-[10px] w-[24px]" />
      </div>

      <motion.button type="button" onClick={profile.onPress} aria-label={`用户资料：${profile.name}，等级 ${profile.lv}`} initial={live ? { opacity: 0, y: -8 } : false} animate={{ opacity: 1, y: 0 }} whileTap={TAP} className="cm-pass">
        <span aria-hidden className="cm-card" style={{ clipPath: slantClip(20) }} />
        <span className="cm-top" style={{ clipPath: slantClip(20) }}><b>MEMBER PASS</b>{profile.status ? <em>{profile.status}</em> : <i>ROOM 03</i>}</span>
        <span className="cm-body">
          <span className="cm-face" style={{ clipPath: slantClip(8) }}>{profile.avatar ? <img src={profile.avatar} alt="" /> : profile.name.trim().charAt(0).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <b className="cm-name" style={{ fontSize: Math.max(13, fitPx(profile.name, 132, 21)) }}>{profile.name}</b>
              <span className="cm-lv" style={{ clipPath: slantClip(7), ...(profile.hard ? { background: profile.hard.ink, color: profile.hard.text } : {}) }}><small>LV</small>{profile.lv}<Corner className="-bottom-px right-1 h-[4px] w-[10px]" /></span>
            </span>
            <span className="cm-line mt-2"><span>总点数</span><i aria-hidden /><b>{profile.points}</b></span>
            <span className="cm-line mt-1"><span>连续</span><i aria-hidden /><b>{streak} 天</b></span>
          </span>
        </span>
        {profile.goal == null ? <span aria-hidden className="cm-code" /> : <span className="cm-goal"><small>GOAL</small><i aria-hidden><u style={{ transform: `scaleX(${Math.min(1, profile.goal / 100)})` }} /></i><b>{Math.round(profile.goal)}%</b></span>}
        <Corner className="bottom-[3px] right-4 h-[8px] w-[20px]" />
      </motion.button>

      <nav className="relative mt-7 space-y-2.5" aria-label="功能入口" style={{ touchAction: 'pan-y' }} {...gesture}>
        {entries.map((e, i) => {
          const on = e.key === selected, face = (white: boolean) => <><i aria-hidden className="cm-icon">{icons[e.key]}</i><b>{e.name}</b><Tail e={e} on={white} /></>;
          return (
            <motion.div key={e.key} initial={live ? { opacity: 0, x: 24 } : false} animate={{ opacity: 1, x: 0 }} transition={{ ...springSoft, delay: i * 0.045 }}>
              <motion.button
                ref={e.ref} type="button" data-menu-key={e.key} whileTap={TAP} onClick={(ev) => { if (ev.detail === 0) onKey(e); }} aria-label={`${e.name}：${e.note}`} aria-current={on || undefined}
                className="cm-row" data-alt={i % 2 || undefined} style={{ clipPath: slantClip(16), marginLeft: on ? 0 : `${i * 5}%`, width: `${on ? 100 : Math.max(46, 94 - i * 5)}%` }}
              >
                <span className="cm-fill">{face(false)}</span>
                {on && <span className="cm-fill cm-on" style={{ background: P3R.blue }}>{face(true)}<Corner className="bottom-0 right-3 h-[9px] w-[22px]" /></span>}
              </motion.button>
            </motion.div>
          );
        })}
      </nav>
    </div>
  </P3RPage>
);
