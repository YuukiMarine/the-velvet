/**
 * 黄频道主菜单 —— P4R 的主菜单排成 9:16。
 *
 * 对着原作来的：黄到橙的底、斜着切开的一条蓝天、压着半边画面的黑色大剪影（这里是戴眼镜的黑猫）；高反差衬线字
 * 一行行往右下走，全都朝同一个方向抬头，在黄底上是黑字、到天空和剪影上翻成黄字；选中的放大一倍，字缘带彩色错位，
 * 开头压一块反色；白、黄、黑三朵六瓣花，黄花瓣一直在飘；右下一条深色药丸写说明，前面一颗 ✦。
 * 入场照官方预告片逐帧对的：斜光条扫过去 → 剪影先是一片橙、再露出细节 → 天空斜着切进来 → 花一朵朵弹开。
 * 9:16 改的：剪影从左侧占到底部，下半截的字全落在它身上；队员栏只留自己，放右上。
 */
import type { CSSProperties } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { P4Flower, P4Sparkle } from '@/ui/p4Kit';
import { useT } from '@/i18n/core';
import { CatGlasses } from './CatGlasses';
import type { MenuFormProps } from './types';
import './menu-p4.css';

/** 缩进、字号（稿子像素）、压在什么底上：ink = 黄底黑字，sun = 天空 / 剪影上的黄字 */
const ROWS: Array<[x: number, size: number, tone: 'ink' | 'sun']> = [
  [176, 38, 'ink'], [190, 38, 'ink'], [196, 40, 'ink'], [150, 42, 'sun'], [138, 43, 'sun'], [130, 46, 'sun'], [138, 48, 'sun'], [128, 48, 'sun'], [118, 44, 'sun'],
];
const PETALS: Array<[left: number, size: number, sec: number, delay: number]> = [[12, 13, 13, -2], [34, 9, 10, -7], [52, 15, 16, -11], [68, 10, 12, -4], [84, 12, 14, -9], [94, 8, 11, -1]];

export const MenuP4 = ({ entries, selected, profile, cover, gesture, onKey, live }: MenuFormProps) => {
  const t = useT();
  const at = Math.max(0, entries.findIndex((e) => e.key === selected));
  return (
    <div className="m4" data-cover={cover ? '' : undefined} data-still={live ? undefined : ''}>
      <div aria-hidden className="m4-stage">
        <div className="m4-sky"><img src="/assets/terminal/p4-cloud-sky-1200.webp" alt="" decoding="async" /></div>
        <div className="m4-sky m4-sky2"><img src="/assets/terminal/p4-cloud-sky-480.webp" alt="" decoding="async" /></div>
        <i className="m4-beam" />
        {PETALS.map(([left, size, sec, delay], i) => <i key={i} className="m4-petal" style={{ left: `${left}%`, width: size, height: size * 1.7, animationDuration: `${sec}s`, animationDelay: `${delay}s` }} />)}
      </div>

      {cover && <header className="m4-cover"><h1 style={{ '--fs': `calc(var(--u) * ${fitPx(cover.title, 318, 62)})` } as CSSProperties}>{cover.title}</h1><i>{cover.latin}</i><p>{cover.lead}</p></header>}
      {profile && <><h1 className="sr-only">菜单</h1>
      <header className="m4-head">
        <button type="button" className="m4-me" onClick={profile.onPress} aria-label={t('menu.profile', { name: profile.name, lv: profile.lv })}>
          <span className="m4-me-text">
            <b>{profile.name}</b>
            <small style={profile.hard ? { background: profile.hard.ink, color: profile.hard.text } : undefined}>LV {profile.lv}</small>
            {profile.status && <span className="m4-status">{profile.status}</span>}
            {profile.goal !== null && <span className="m4-goal" aria-label={t('menu.goal', { n: profile.goal })}><i style={{ width: `${profile.goal}%` }} /></span>}
          </span>
          <span className="m4-face">{profile.avatar ? <img src={profile.avatar} alt="" /> : <P4Flower size={34} color="#fff" />}</span>
        </button>
      </header></>}

      <nav aria-label={cover ? '开始' : '功能入口'} className="m4-list" {...gesture}>
        {/* 剪影和花跟着词列走，不跟着屏幕走：哪几行落在黑影上、哪几行落在天上，各种屏高都一样 */}
        <div aria-hidden className="m4-art">
          <CatGlasses className="m4-cat" />
          <span className="m4-bloom m4-bloom1"><P4Flower size={200} color="var(--p4-honey, #e98a00)" /><P4Flower size={200} color="var(--p4-neon, #ffee00)" /></span>
          <span className="m4-bloom m4-bloom2"><P4Flower size={120} color="#00e08a" /><P4Flower size={120} color="#ff1f4e" /><P4Flower size={120} color="#fff" /></span>
          <span className="m4-bloom m4-bloom3"><P4Flower size={60} color="#160309" /></span>
        </div>
        {entries.map((e, i) => {
          const [x, size, tone] = ROWS[i % ROWS.length], on = i === at;
          return (
            <button
              key={e.key} ref={e.ref} type="button" data-menu-key={e.key} aria-current={on ? 'true' : undefined} aria-label={e.name}
              className="m4-row" data-tone={tone} data-on={on ? '' : undefined}
              style={{ '--x': x, '--s': size, '--i': i } as CSSProperties}
              onClick={(ev) => { if (cover || ev.detail === 0) onKey(e); }}
            >
              <span className="m4-in">
                {on && <i aria-hidden className="m4-slip" key={`${e.key}-s`}><img src="/assets/terminal/p4-cloud-sky-480.webp" alt="" /></i>}
                <span className="m4-word">{e.word}</span>
                {on && <i aria-hidden className="m4-flip" key={`${e.key}-f`}><span className="m4-word">{e.word}</span></i>}
                <span className="m4-name">{e.name}{e.badge}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <footer className="m4-foot">
        {profile && <span className="m4-money"><b>{profile.points.toLocaleString('en-US')}</b><small>{t('menu.wallet')}</small></span>}
        <p className="m4-note" key={selected}><P4Sparkle size={13} color="var(--p4-neon, #ffee00)" /><span>{entries[at]?.note}</span></p>
      </footer>
    </div>
  );
};
