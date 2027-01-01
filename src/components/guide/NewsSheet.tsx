/** 这一版多了什么：更新后弹一次，最多三件，每件旁边能直接去做。写什么、怎么加在 constants/whatsNew */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import type { NewsItem } from '@/constants/whatsNew';
import { useAppStore } from '@/store';
import { AltButton, SheetActions } from '@/ui/dialog/parts';
import { openGuide } from '@/utils/guide';
import { newsNow } from '@/utils/news';
import { TIPS } from './tips';
import type { GuideSheetProps } from './GuideHost';
import './guide.css';

/** 三个频道：三条斜着拼的色块，各带一点自己的记号 */
const Skins = () => (
  <svg viewBox="0 0 112 84" aria-hidden>
    <path d="M0 0H46L30 84H0Z" fill="#1238d8" /><path d="M0 52C12 46 20 58 36 50L30 84H0Z" fill="#35d1e8" /><path d="M5 28H31L28 40H2Z" fill="#fff" /><path d="M5 28H31L30.400 30.600H4.400Z" fill="#ff2f9b" />
    <path d="M46 0H84L68 84H30Z" fill="#ffd60a" /><circle cx="60" cy="33" r="13" fill="#2b2925" /><circle cx="60" cy="33" r="7.500" fill="#ffe52e" /><path d="M41 62H68L66 72H39Z" fill="#fff" />
    <path d="M84 0H112V84H68Z" fill="#c00008" /><path d="M94 20 98 32 110.500 32.400 100.600 40 104 52 94 45 84 52 87.400 40 77.500 32.400 90 32Z" fill="#fff" /><path d="M76 62 112 57V72L73 75Z" fill="#000" />
    <path d="M46 0 30 84M84 0 68 84" stroke="#fff" strokeWidth="3" />
  </svg>
);
/** 转盘：一圈扇叶，亮着的那片写着去哪，底下是按住的那只猫 */
const Wheel = () => (
  <svg viewBox="0 0 112 84" aria-hidden>
    <rect width="112" height="84" fill="#101a4a" /><circle cx="56" cy="84" r="70" fill="none" stroke="#35d1e8" strokeWidth="1.500" opacity=".5" />
    {[-76, -50, 26, 52, 78].map((d) => <path key={d} transform={`rotate(${d} 56 84)`} d="M47 20H65L62 60H50Z" fill="#33439a" />)}
    <g transform="rotate(-13 56 84)"><path d="M42 5H70L64 60H48Z" fill="#fff" /><path d="M42 5H70L69.400 10H42.600Z" fill="#ff2f9b" /><text x="56" y="27" textAnchor="middle" fontSize="13" fontWeight="900" fill="#07126a">任</text><text x="56" y="42" textAnchor="middle" fontSize="13" fontWeight="900" fill="#07126a">务</text></g>
    <circle cx="56" cy="78" r="20" fill="#35d1e8" /><path transform="translate(39.200 58) scale(1.400)" d="M6.600 2.300 10 5.550Q12 5.100 14 5.550L17.400 2.300 18.330 7.300A8 8.500 0 1 1 5.670 7.300Z" fill="#101a4a" />
  </svg>
);
const Notes = () => (
  <svg viewBox="0 0 112 84" aria-hidden><rect width="112" height="84" fill="#101a4a" />{[14, 36, 58].map((y, i) => <g key={y} transform={`translate(${14 + i * 3} ${y})`}><path d="M3 0H84L81 15H0Z" fill={i ? '#3a4a9a' : '#fff'} /><path d="M7 4H15L13.500 11H5.500Z" fill={i ? '#8fa0ff' : '#ff2f9b'} /><path d="M22 6.500H70" stroke={i ? '#8fa0ff' : '#101a4a'} strokeWidth="3" /></g>)}</svg>
);
const Art = ({ art, skin }: { art: NewsItem['art']; skin: string }) => (
  <span className="gn-art">{art === 'skins' ? <Skins /> : art === 'wheel' ? <Wheel /> : art === 'tips' ? <Notes /> : <img alt="" src={`${import.meta.env.BASE_URL}${'widget' in art ? `widgets/${skin}-${art.widget}.webp` : art.img}`} />}</span>
);

export default function NewsSheet({ isOpen, onClose }: GuideSheetProps) {
  const skin = useAppStore((s) => s.user?.theme ?? 'blue'), [items] = useState(() => newsNow());
  const go = (x: NonNullable<NewsItem['act']>['go']) => { if ('sheet' in x) openGuide(x.sheet); else TIPS.find((t) => t.id === x.tip)?.run(); };
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="这一版多了什么" ghost="NEW" footer={<SheetActions ok="知道了" onOk={onClose} />}>
      <div className="gn">
        {items.map((x) => (
          <section key={x.title}>
            <Art art={x.art} skin={skin} />
            <div><b>{copyText(x.title)}</b><small>{copyText(x.what)}</small>{x.act && <AltButton className="gw-key" onClick={() => go(x.act!.go)}>{copyText(x.act.label)}</AltButton>}</div>
          </section>
        ))}
      </div>
    </SheetModal>
  );
}
