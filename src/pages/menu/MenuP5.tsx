/**
 * 红频道主菜单 —— P5 / P5R 的主菜单排成 9:16。
 *
 * 对着原作来的：满屏的红，中间一大块白垫着字、右下整片黑，一道红绕过去，右上斜着压下来一条黑白星带，贴着几张黑白胶带；
 * 词是勒索信字，深浅不一地错开；选中的那个更大，翻成淡绿，背后甩出一青一红两片尖角；
 * 底下是剪报拼的 COMMAND，跟着一句选中项的说明；左下角是钱。
 * 原作里那块白是主角的手、那道红是另一只胳膊。这里不放人：白的是一张宣告卡，一把短刀把它钉在墙上（日期画面里钉日期的那个动作），
 * 红的是系在刀环上的绑带。刀自己占左边一列，字顺着它的轮廓往右让，谁也不压谁；换一行，刀就颤一下。
 * 入场：卡先拍上来 → 刀飞下来扎住、卡跟着一震 → 绑带甩开。
 */
import { useRef, useState, type CSSProperties } from 'react';
import { Crack, DaggerShine } from '@/components/hero/Dagger';
import { DaggerHero } from '@/components/hero/Hero';
import { starPts } from '@/components/p5r/kit';
import { fitPx } from '@/components/cheer/fit';
import { Ransom } from '@/components/p5r/Ransom';
import { useT } from '@/i18n/core';
import { usePackImage } from '@/themepack/runtime';
import { EntryName } from './EntryName';
import { useLivePoly, type LivePoly } from './livePoly';
import type { MenuFormProps } from './types';
import './menu-p5.css';

/** 右边界（离右缘多远，稿子像素）和角度。第三、四行让开刀的护手，往下跟着刀身收窄慢慢往左靠 */
const ROWS: Array<[right: number, rot: number]> = [[134, -4], [140, 2], [112, -3], [138, 1], [146, -2], [140, 3], [152, -3], [150, 1], [160, -2]];
/** 星带：右上斜着压下来 */
const Strip = () => (
  <svg className="m5-strip" viewBox="0 0 390 780" preserveAspectRatio="xMaxYMin slice">
    <defs>
      <pattern id="m5-stars" width="150" height="150" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)">
        <rect width="150" height="150" fill="#fff" />
        {[[75, 75, 0], [0, 0, 24], [150, 0, 24], [0, 150, 24], [150, 150, 24]].map(([x, y, rot], k) => (
          <g key={k}>{[74, 60, 46, 32, 18].map((R, i) => <polygon key={R} points={starPts(x, y, R, -90 + rot)} fill={i % 2 ? '#fff' : '#050505'} />)}<polygon points={starPts(x, y, 8, -90 + rot)} fill="#fff" /></g>
        ))}
      </pattern>
    </defs>
    <path fill="url(#m5-stars)" stroke="#050505" strokeWidth="5" d="M196-20 262 128 246 236 330 420 300 560 400 800H420V-20Z" />
  </svg>
);
/** 系在刀环上的绑带：往右甩开，绕到字的右边垂下来 */
const Sash = () => (
  <svg className="m5-sash" viewBox="0 0 390 420" overflow="visible">
    <path className="m5-sash-b" d="M322 82c40 18 66 52 64 104-2 58-34 92-40 150l22-10 6 40-30-14-24 24c-6-70 28-112 30-170 0-40-18-66-52-84Z" />
    <path className="m5-sash-a" d="M18 70C62 26 128 4 196 14c50 8 96 34 134 74l-24 34C270 84 226 60 178 52 124 46 72 62 34 96Z" />
  </svg>
);

/** 一红一青两片尖角，五个角和四个角，各抖各的 */
const LIVE: LivePoly[] = [
  { on: '.m5-fang:not(.m5-fang2)', box: [[0, 8, 70, 96], [10, 30, 0, 24], [91, 100, 0, 18], [64, 86, 50, 76], [20, 42, 88, 100]] },
  { on: '.m5-fang2', box: [[0, 10, 26, 56], [91, 100, 0, 14], [70, 92, 56, 86], [24, 46, 88, 100]] },
];

export const MenuP5 = ({ entries, selected, profile, gesture, onKey, live, under }: MenuFormProps) => {
  const t = useT(), pic = usePackImage('hero.menu');
  const at = Math.max(0, entries.findIndex((e) => e.key === selected)), [first] = useState(selected), list = useRef<HTMLElement>(null);
  useLivePoly(list, LIVE, live, selected);
  return (
    <div className="m5" data-still={live ? undefined : ''} data-wallpaper={under || undefined} style={{ '--d': selected === first ? '.42s' : '0s' } as CSSProperties}>
      <div aria-hidden className="m5-stage"><i className="m5-grit" /><Strip /><i className="m5-floor" /></div>

      <h1 className="sr-only">菜单</h1>
      <header className="m5-head">
        <span aria-hidden className="m5-tapes">
          <span className="m5-tape m5-tape1"><Ransom text="Take your" tiles={0} /></span>
          <span className="m5-tape m5-tape2"><Ransom text="Time" tiles={0} /></span>
          <span className="m5-tape m5-tape3"><Ransom text="01" tiles={0} /></span>
        </span>
        <button type="button" className="m5-me" onClick={profile.onPress} aria-label={t('menu.profile', { name: profile.name, lv: profile.lv })}>
          <span className="m5-face">{profile.avatar ? <img src={profile.avatar} alt="" /> : <b>{profile.name.slice(0, 1)}</b>}</span>
          <span className="m5-me-text">
            <b>{profile.name}</b>
            <span className="m5-me-row"><small style={profile.hard ? { background: profile.hard.ink, color: profile.hard.text } : undefined}>LV <i>{profile.lv}</i></small>{profile.status && <span className="m5-status">{profile.status}</span>}</span>
            {profile.goal !== null && <span className="m5-goal" aria-label={t('menu.goal', { n: profile.goal })}><i style={{ width: `${profile.goal}%` }} /></span>}
          </span>
        </button>
      </header>

      <nav ref={list} aria-label="功能入口" className="m5-list" {...gesture}>
        {/* 卡、刀、绑带跟着词列走，不跟着屏幕走：哪一行让哪一截刀，各种屏高都一样 */}
        <div aria-hidden className="m5-set">
          <i className="m5-back" />
          <Sash />
          <div className="m5-card"><i /></div>
          <svg className="m5-crack" viewBox="-110 -110 220 220"><Crack fill="#050505" /></svg>
          <div className="m5-knife"><span key={selected}><DaggerHero slot="hero.menu" pic="m5-pic" /></span></div>
        </div>
        {entries.map((e, i) => {
          const [right, rot] = ROWS[i % ROWS.length], on = i === at;
          return (
            <button
              key={e.key} ref={e.ref} type="button" data-menu-key={e.key} aria-current={on ? 'true' : undefined} aria-label={e.name}
              className="m5-row" data-on={on ? '' : undefined} style={{ '--x': right, '--r': `${rot}deg`, '--s': on ? fitPx(e.word, 258, 54, 0.77) : fitPx(e.word, 190, 39, 0.77), '--i': i } as CSSProperties}
              onClick={(ev) => { if (ev.detail === 0) onKey(e); }}
            >
              <span className="m5-in">
                {on && <i aria-hidden className="m5-fang" key={`${e.key}-a`} />}
                {on && <i aria-hidden className="m5-fang m5-fang2" key={`${e.key}-b`} />}
                <Ransom text={e.word} seed={e.key} className="m5-word" tiles={0.16} />
                <EntryName className="m5-name" name={e.name} badge={e.badge} room={right - 30} size={on ? 15 : 13.5} />
              </span>
            </button>
          );
        })}
        {!pic && <span aria-hidden className="m5-shine"><DaggerShine /></span>}
      </nav>

      <footer className="m5-foot">
        <span className="m5-money"><Ransom text={String(profile.points)} tiles={0} even /><small>{t('menu.wallet')}</small></span>
        <span className="m5-command">
          <Ransom text={t('menu.command')} seed="cmd" tiles={0.5} />
          <b className="m5-note" key={selected}>{entries[at]?.note}</b>
        </span>
      </footer>
    </div>
  );
};
