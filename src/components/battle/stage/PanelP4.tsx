/**
 * 黄频道的技能 / 支援面板，照 P4R 战斗里那张技能表排：
 *   一条半透明的黑带写面具的名字，巨大的 PERSONA 压在带子后面，上半截探到面板外头；
 *   技能直接写在黄底上：半截黑胶囊装图标，右边一颗胶囊装要花多少 SP，每往下一行就往右错一点；
 *   打得中弱点的那几行翻成黑胶囊，左上绿边、右下红边（原作里这是光标停着的样子）。
 * 原作拿队员的脸和 Persona 的剪影当底，这里是这张面具的剪影，换面具就跟着换。
 */
import type { CSSProperties } from 'react';
import { motion } from 'motion/react';
import type { AttributeId } from '@/types';
import { fitPx, wordEm } from '@/components/cheer/fit';
import { useT } from '@/i18n/core';
import { MaskArt } from '../codex/MaskArt';
import { SkillGlyph } from '../warKit';
import type { BattleHelp, BattlePanel, BattleSkill, BattleViewProps } from './BattleView';
import './panel-p4.css';

const FACES: ReadonlySet<string> = new Set<AttributeId>(['knowledge', 'guts', 'dexterity', 'kindness', 'charm']);

interface PanelP4Props extends Pick<BattleViewProps, 'mask' | 'slots' | 'skills' | 'help' | 'noSkill' | 'onMask'> {
  kind: Exclude<BattlePanel, 'command'>;
  word: string;
  off: boolean;
  onBack: () => void;
}

/** 名字那一栏有多宽由屏幕定，字多就按比例收小（CSS 里除） */
const em = (text: string) => ({ '--em': wordEm(text) }) as CSSProperties;
const at = (i: number) => ({ '--i': Math.min(i, 5) }) as CSSProperties;

const SkillRow = ({ s, i, off, cost }: { s: BattleSkill; i: number; off: boolean; /** 第一行头上那块蓝签 */ cost?: string }) => (
  <li style={at(i)}>
    <button type="button" className="bp4-row" data-lit={s.weak || undefined} disabled={off || !s.ready} onClick={s.use}>
      <i aria-hidden className="bp4-ic" data-t={s.type}><SkillGlyph type={s.type} size={18} /></i>
      <b className="bp4-nm" style={em(s.name)}>{s.name}</b>
      <span className="bp4-cost" data-free={s.free || undefined}>{cost && <em aria-hidden>{cost}</em>}<b>{s.cost}</b><small>SP</small></span>
      <span className="bp4-say">
        <b data-hot={s.hot || undefined}>{s.power !== undefined ? <>伤害 <u>{s.power}</u>{s.weak && <s>×1.5</s>}</> : s.effect}</b>
        {s.tags.map((x, n) => <em key={n}>{x}</em>)}{s.stars && <span className="bp4-st">{s.stars}</span>}{s.desc}
      </span>
    </button>
  </li>
);
const HelpRow = ({ h, i, off }: { h: BattleHelp; i: number; off: boolean }) => {
  const [n, unit = ''] = h.gain.split(' ');
  return (
    <li style={at(i)}>
      <button type="button" className="bp4-row" disabled={off} onClick={h.use}>
        <i aria-hidden className="bp4-ic" data-t={h.kind === 'hp' ? 'heal' : 'charge'}><SkillGlyph type={h.kind === 'hp' ? 'heal' : 'charge'} size={18} /></i>
        <b className="bp4-nm" style={em(h.who)}>{h.who}</b>
        <span className="bp4-cost" data-k={h.kind}><b>{n}</b><small>{unit}</small></span>
        <span className="bp4-say">{h.note}</span>
      </button>
    </li>
  );
};

export const PanelP4 = ({ kind, word, mask, slots, skills, help, noSkill, off, onBack, onMask }: PanelP4Props) => {
  const t = useT(), face = slots.find(s => s.on)?.id ?? '', size = { fontSize: fitPx(word, 372, 86, 0.66) };
  return (
    <div className="bt-panel bp4" data-kind={kind}>
      <p aria-hidden className="bp4-word" style={size}>{word}</p>
      <div aria-hidden className="bp4-bed">
        <p className="bp4-word" style={size}>{word}</p>
        {kind === 'persona' && FACES.has(face) && <MaskArt key={face} id={face as AttributeId} look="p4" className="bp4-sil" />}
      </div>
      <div className="bp4-strip">
        <button type="button" className="bt-back" aria-label="回到指令" onClick={onBack}><svg aria-hidden viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4.500 9H14a5.500 5.500 0 0 1 0 11h-4" /></svg></button>
        {kind === 'persona' ? (
          <motion.div className="bt-mask" style={{ touchAction: 'pan-y' }} onPanEnd={(_, i) => { if (Math.abs(i.offset.x) > 36 && Math.abs(i.offset.x) > Math.abs(i.offset.y)) onMask(i.offset.x < 0 ? 1 : -1); }}>
            <button type="button" aria-label="上一张面具" disabled={off} onClick={() => onMask(-1)}>‹</button>
            <div data-weak={mask.weak || undefined}>
              <p>{mask.owner && <small>{mask.owner}</small>}<b>{mask.name}</b>{mask.weak && <em>弱点</em>}{mask.blaze && <em data-blaze title="白昼的勤勉：本面具首个技能免 SP">燃起</em>}</p>
              <small>{mask.sub}</small>{mask.note && <small>{mask.note}</small>}
              <span aria-hidden className="bt-dots">{slots.map(s => <i key={s.id} data-on={s.on || undefined} data-lent={s.lent || undefined} />)}</span>
            </div>
            <button type="button" aria-label="下一张面具" disabled={off} onClick={() => onMask(1)}>›</button>
          </motion.div>
        ) : <p className="bt-pt">同伴支援</p>}
      </div>
      <ul className="bt-rows" key={kind === 'persona' ? mask.name : 'item'}>
        {kind === 'persona' && (skills.length ? skills.map((s, i) => <SkillRow key={s.key} s={s} i={i} off={off} cost={i ? undefined : t('battle.cost')} />) : <li className="bt-none">{noSkill}</li>)}
        {kind === 'item' && help.map((h, i) => <HelpRow key={h.key} h={h} i={i} off={off} />)}
      </ul>
    </div>
  );
};
