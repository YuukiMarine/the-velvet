/**
 * 蓝频道主菜单 —— P3R 的主菜单排成 9:16。
 *
 * 对着原作来的：整屏是海，左边一条白、上面压着竖排黑字，主体头朝下往深处沉——原作是主角，这里不放人，是一只玻璃蝶；词一个叠一个往下落，
 * 每个的角度、缩进、颜色都不同，离水面越远越暗；选中的那个放大、转起来，黑字被一片白色尖片切过，切到的部分翻红；
 * 左上白签是「钱包」，右上是队员栏，右下一句说明拖一条线到屏幕边。
 * 入场照官方预告片逐帧对的：水柱从上砸开露出海（底栏切过来的那道浪就是它，这里不再涨第二遍）→ 人倒着落下来 → 字从最下面一行往上浮
 * → 选中的那行最后亮，边上再补一道粉。退回菜单也走这一段，总共不到半秒。
 * 9:16 改的：队员栏只留自己、并到右上角；词列从中间挪到右边；蝴蝶沉在竖排大字的下面那块空白里，字、蝶、词列各占各的地方；入口名写在大字右侧。
 */
import { useRef, useState, type CSSProperties } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { usePackImage } from '@/themepack/runtime';
import { useWordEm } from '@/themepack/wordWidth';
import { Sea } from '@/components/p3r/Sea';
import { useT } from '@/i18n/core';
import { EntryName } from './EntryName';
import { GENTLE, useLivePoly, type LivePoly } from './livePoly';
import type { MenuFormProps } from './types';
import './menu-p3.css';

/** 每一行的缩进（设计稿像素）、角度、颜色号。多出来的行从头循环 */
const ROWS: Array<[x: number, rot: number, tone: number]> = [
  [0, -11, 1], [8, -5, 1], [26, -9, 2], [-10, -11, 3], [6, -3, 1], [2, -8, 4], [16, -7, 5], [-12, -5, 5], [18, 7, 1],
];

/** 字宽是按字母的平均数估的；整个词几乎都是宽字母（ARCANA）就估窄了，词尾会伸出屏幕 */
const extra = (word: string) => Math.max(0, (word.toUpperCase().match(/[ACDGHNOQRU]/g)?.length ?? 0) - 4) * 0.15;
/** 白尖片和被它切红的字用同一副顶点，粉边另有一副：三个角各动各的，边上的粉就时宽时窄 */
const LIVE: LivePoly[] = [
  { on: '.m3-shard, .m3-red', box: [[0, 6, 78, 96], [94, 100, 1, 15], [76, 92, 50, 76]] },
  { on: '.m3-shard2', box: [[0, 7, 82, 99], [95, 100, 0, 9], [82, 98, 58, 84]] },
];

export const MenuP3 = ({ entries, selected, profile, gesture, onKey, live, under }: MenuFormProps) => {
  const t = useT();
  const hero = usePackImage('hero.menu');
  const wordEm = useWordEm('900 100px "Velvet Blue Display"');
  const at = Math.max(0, entries.findIndex((e) => e.key === selected));
  // 开场就选中的那行跟着整段入场走；手指一换过行，尖片就随点随出
  const [opening] = useState(selected), [moved, setMoved] = useState(false);
  if (!moved && selected !== opening) setMoved(true);
  const list = useRef<HTMLElement>(null);
  useLivePoly(list, LIVE, live, selected, GENTLE);
  return (
    <div className="m3" data-still={live ? undefined : ''} data-wallpaper={under || undefined}>
      <div aria-hidden className="m3-stage"><Sea live={live && !under} /></div>
      <div aria-hidden className="m3-fig">
        <i className="m3-slab" /><i className="m3-band" />
        <b className="m3-title" style={{ '--em': Math.max(2.42, wordEm(t('menu.title').toUpperCase(), -0.06) - 0.02).toFixed(2) } as CSSProperties}><span>{t('menu.title')}</span><small>01</small></b>
        {hero && <img src={hero} alt="" className="m3-pic" style={{ objectFit: 'contain' }} />}
      </div>

      <h1 className="sr-only">菜单</h1>
      <header className="m3-head">
        <span className="m3-wallet"><b>{profile.points.toLocaleString('en-US')}</b><small>{t('menu.wallet')}</small></span>
        <button type="button" className="m3-me" onClick={profile.onPress} aria-label={t('menu.profile', { name: profile.name, lv: profile.lv })}>
          <span className="m3-me-text">
            <b>{profile.name}</b>
            <small style={profile.hard ? { color: profile.hard.ink } : undefined}>LV <i>{profile.lv}</i></small>
            {profile.goal !== null && <span className="m3-goal" aria-label={t('menu.goal', { n: profile.goal })}><i style={{ width: `${profile.goal}%` }} /></span>}
            {profile.status && <span className="m3-status">{profile.status}</span>}
          </span>
          <span className="m3-face">{profile.avatar ? <img src={profile.avatar} alt="" /> : <b>{profile.name.slice(0, 1)}</b>}</span>
        </button>
      </header>

      <nav ref={list} aria-label="功能入口" className="m3-list" {...gesture}>
        {entries.map((e, i) => {
          const [x, rot, tone] = ROWS[i % ROWS.length], on = i === at, em = wordEm(e.word.toUpperCase(), -0.055) + extra(e.word);
          // 选中的往左收一点，长词按宽度压字号：词尾和名牌都留在屏幕里
          const left = on ? Math.min(x, 2) : x, size = Math.floor(Math.min(on ? 70 : 45, (on ? 260 - left : 180 - left) / em));
          // 名字排在词尾后面，选中的那个挂在大字下面、从右往左长
          const room = on ? 230 - left : 240 - left - size * em;
          return (
            <button
              key={e.key} ref={e.ref} type="button" data-menu-key={e.key} aria-current={on ? 'true' : undefined} aria-label={e.name}
              className="m3-row" data-tone={tone} data-on={on ? '' : undefined} data-first={on && !moved ? '' : undefined}
              style={{ '--x': left, '--r': `${rot}deg`, '--s': size, '--p': (1 - i / Math.max(1, entries.length - 1)).toFixed(3) } as CSSProperties}
              onClick={(ev) => { if (ev.detail === 0) onKey(e); }}
            >
              <span className="m3-in">
                <span className="m3-word">{e.word}</span>
                {on && (
                  <span aria-hidden className="m3-cut" key={e.key}>
                    <i className="m3-shard2" /><i className="m3-shard" />
                    <span className="m3-word m3-red">{e.word}</span>
                  </span>
                )}
                <EntryName className="m3-name" name={e.name} badge={e.badge} room={room} size={on ? 15 : 14.5} />
              </span>
            </button>
          );
        })}
      </nav>
      {/* 蝴蝶一直在扇翅膀，单独占一层：摆在最上面，别夹在白条和词列中间，不然词列又得另起一整层 */}
      {!hero && <div aria-hidden className="m3-fig m3-front"><div className="m3-fall"><Butterfly className="m3-fly" open={[0.34, 0.6]} data-flap="" /></div></div>}

      <p className="m3-note" key={selected}><b>{entries[at]?.note}</b><small>{t('menu.command')}</small></p>
    </div>
  );
};
