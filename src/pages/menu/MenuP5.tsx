/**
 * 红频道主菜单 —— P5 / P5R 的主菜单排成 9:16。
 *
 * 对着原作来的：满屏的红，一只手伸到脸前（这里是一只大白爪），右上斜着压下来一条黑白星带，贴着几张黑白胶带；
 * 词是勒索信字，一行行靠右对齐、深浅不一地错开，压着黑底；选中的那个更大，翻成淡绿，背后甩出一青一红两片尖角；
 * 底下是剪报拼的 COMMAND，跟着一句选中项的说明；左下角是钱。
 * 9:16 改的：手和脸从横着并排改成上下错开；入口名贴在每个词右边，是战斗指令「英文大字 + 本地小字」那种写法。
 */
import type { CSSProperties } from 'react';
import { P5CollageTitle } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { useT } from '@/i18n/core';
import { PawArt } from './PawArt';
import type { MenuFormProps } from './types';
import './menu-p5.css';

/** 右边界（离右缘多远，稿子像素）和角度 */
const ROWS: Array<[right: number, rot: number]> = [[134, -4], [146, 2], [154, -3], [140, 1], [160, -2], [146, 3], [164, -3], [150, 1], [158, -2]];

export const MenuP5 = ({ entries, selected, profile, cover, gesture, onKey, live }: MenuFormProps) => {
  const t = useT();
  const at = Math.max(0, entries.findIndex((e) => e.key === selected));
  // 一块字占 1.2 倍字号加 3px 缝，一行排得下就不折行；名字很长时最多收到 34，再长就折
  const n = Array.from(cover?.title ?? '').length || 1, tile = Math.max(34, Math.min(54, Math.floor(((Math.min(window.innerWidth, 460) - 36) / n - 3) / 1.2)));
  return (
    <div className="m5" data-cover={cover ? '' : undefined} data-still={live ? undefined : ''}>
      <div aria-hidden className="m5-stage"><i className="m5-grit" /><PawArt className="m5-art" /></div>

      {cover && <header className="m5-cover"><h1><span className="sr-only">{cover.title}</span><P5CollageTitle text={cover.title} size={tile} star={false} /></h1><p>{cover.lead}</p></header>}
      {profile && <><h1 className="sr-only">菜单</h1>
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
      </header></>}

      <nav aria-label={cover ? '开始' : '功能入口'} className="m5-list" {...gesture}>
        {entries.map((e, i) => {
          const [right, rot] = ROWS[i % ROWS.length], on = i === at;
          return (
            <button
              key={e.key} ref={e.ref} type="button" data-menu-key={e.key} aria-current={on ? 'true' : undefined} aria-label={e.name}
              className="m5-row" data-on={on ? '' : undefined} style={{ '--x': right, '--r': `${rot}deg`, '--i': i } as CSSProperties}
              onClick={(ev) => { if (cover || ev.detail === 0) onKey(e); }}
            >
              <span className="m5-in">
                {on && <i aria-hidden className="m5-fang" key={`${e.key}-a`} />}
                {on && <i aria-hidden className="m5-fang m5-fang2" key={`${e.key}-b`} />}
                <Ransom text={e.word} seed={e.key} className="m5-word" tiles={0.16} />
                <span className="m5-name">{e.name}{e.badge}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <footer className="m5-foot">
        {profile && <span className="m5-money"><Ransom text={String(profile.points)} tiles={0} even /><small>{t('menu.wallet')}</small></span>}
        <span className="m5-command">
          <Ransom text={cover ? cover.latin : t('menu.command')} seed="cmd" tiles={0.5} />
          <b className="m5-note" key={selected}>{entries[at]?.note}</b>
        </span>
      </footer>
    </div>
  );
};
