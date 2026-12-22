/**
 * 底部栏自定义的选择器（第 38 批 j）：新旧两套设置页共用，长相按频道走设置页那套小件（pages/settings/kit）。
 *
 * 上面一排是栏现在的样子：首页、助手两格锁着；点其余三格里的一格选中它，再从下面的候选里挑一个放进去。
 * 候选已经在别的格里 → 两格对调（所以不会重复，也不会把哪个挤没）。逻辑都在 utils/bottomNav。
 */
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { motion } from 'motion/react';
import { useAppStore } from '@/store';
import { CatSilhouetteIcon, NavEntryIcon } from '@/components/Navigation';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R, roughQuad } from '@/components/p5r/kit';
import { Btn, Chip, Note, skinTokens, useSettingsSkin } from '@/pages/settings/kit';
import {
  NAV_DEFAULT, NAV_ENTRIES, assignNavSlot, isDefaultBottomNav, navEntry, navEntryAvailable, resolveBottomNav,
} from '@/utils/bottomNav';
import type { NavEntryId } from '@/utils/bottomNav';

/** 栏上的一格：locked = 首页 / 助手（不能换）；on = 正在挑这一格 */
const Cell = ({ label, icon, on = false, locked = false, onClick, seed, ariaLabel }: {
  label: string;
  icon: React.ReactNode;
  on?: boolean;
  locked?: boolean;
  onClick?: () => void;
  seed: number;
  ariaLabel: string;
}) => {
  const skin = useSettingsSkin();
  const t = skinTokens(skin);
  const shape: CSSProperties = skin === 'p3'
    ? { clipPath: slantClip(7), background: on ? P3R.blue : t.chip, color: on ? P3R.on : t.ink }
    : skin === 'p5'
      ? { clipPath: roughQuad(1200 + seed * 11, 4), background: on ? P5R.red : P5R.ink, color: on ? P5R.white : P5R.paper }
      : skin === 'p4'
        ? { borderRadius: 14, background: on ? '#131313' : 'var(--ui-paper, #fff6d0)', color: on ? 'var(--ui-bg, #ffd900)' : 'var(--ui-ink, #131313)', boxShadow: '0 0 0 2px #131313' }
        : {};
  const neutral = skin === 'neutral'
    ? (on
        ? 'rounded-xl border-2 border-primary bg-primary/10 text-primary'
        : 'rounded-xl border-2 border-gray-200 bg-white text-gray-600 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300')
    : '';
  const cls = `relative flex h-[58px] w-full flex-col items-center justify-center gap-1 ${neutral}`;
  const body = (
    <>
      <span aria-hidden className="flex h-6 w-6 items-center justify-center">{icon}</span>
      <span className="text-[10.5px] font-black leading-none">{label}</span>
      {locked && (
        // 小锁：这一格不能换
        <svg aria-hidden viewBox="0 0 12 12" className="absolute right-1.5 top-1.5 h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.4" y="5.4" width="7.2" height="5" rx="1.2" />
          <path d="M4 5.4V4a2 2 0 014 0v1.4" />
        </svg>
      )}
    </>
  );
  if (locked) {
    return <div role="img" aria-label={ariaLabel} className={cls} style={{ ...shape, opacity: 0.5 }}>{body}</div>;
  }
  return (
    <motion.button type="button" whileTap={{ scale: 0.94 }} onClick={onClick} aria-pressed={on} aria-label={ariaLabel} className={`${cls} cursor-pointer`} style={shape}>
      {body}
    </motion.button>
  );
};

export function BottomNavPicker() {
  // 选择器返回字符串：设置里别的字段怎么变都不重算
  const key = useAppStore(s => resolveBottomNav(s.settings).join(','));
  const ledgerEnabled = useAppStore(s => s.settings.ledgerEnabled);
  const battleEnabled = useAppStore(s => s.settings.battleEnabled);
  const trialEnabled = useAppStore(s => s.settings.trialEnabled);
  const updateSettings = useAppStore(s => s.updateSettings);
  const skin = useSettingsSkin();
  const t = skinTokens(skin);
  const slots = useMemo(() => key.split(',') as NavEntryId[], [key]);
  /** 正在挑哪一格（0..2） */
  const [sel, setSel] = useState(0);

  const candidates = NAV_ENTRIES.filter(e => navEntryAvailable(e.id, { ledgerEnabled, battleEnabled, trialEnabled }));
  const current = navEntry(slots[sel]);
  const menuOnBar = slots.includes('menu');

  const put = (id: NavEntryId) => {
    const next = assignNavSlot(slots, sel, id);
    if (next.join(',') !== key) void updateSettings({ bottomNavItems: next });
  };

  const slotCell = (i: number) => {
    const e = navEntry(slots[i]);
    return (
      <Cell key={`slot-${i}`} label={e.label} icon={<NavEntryIcon id={e.id} filled={sel === i} />} on={sel === i} seed={i + 1}
        ariaLabel={`第 ${i + 1} 个可换的格子，现在是${e.label}${sel === i ? '（正在挑这一格）' : ''}`} onClick={() => setSel(i)} />
    );
  };

  return (
    <div data-setting-row="bottomNav" className="space-y-3">
      {/* 栏的样子：首页 · 可换 · 助手 · 可换 · 可换 */}
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="底部栏的五格">
        <Cell label="首页" icon={<NavEntryIcon id="dashboard" />} locked seed={7} ariaLabel="首页，固定" />
        {slotCell(0)}
        <Cell label="助手" icon={<CatSilhouetteIcon className="h-5 w-5" />} locked seed={8} ariaLabel="助手，固定" />
        {slotCell(1)}
        {slotCell(2)}
      </div>

      <div>
        <p className="mb-2 text-[12px] font-bold leading-snug" style={{ color: t.sub, opacity: skin === 'p4' ? 0.72 : 1 }}>
          选中的这一格放：<span style={{ color: t.ink }} className="font-black">{current.label}</span>
          <span className="font-semibold"> —— {current.hint}</span>
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="可以放进这一格的入口">
          {candidates.map((e, i) => {
            const at = slots.indexOf(e.id);
            const elsewhere = at >= 0 && at !== sel;
            return (
              <Chip key={e.id} on={slots[sel] === e.id} seed={i} onClick={() => put(e.id)}
                ariaLabel={elsewhere ? `${e.label}（已经在栏上，选它会和这一格对调）` : e.label}
                title={elsewhere ? `${e.hint}——已经在栏上，选它会和这一格对调` : e.hint}>
                {e.label}{elsewhere && <span aria-hidden className="ml-0.5 text-[10px] opacity-70">⇄</span>}
              </Chip>
            );
          })}
        </div>
      </div>

      {!menuOnBar && (
        <Note>「菜单」不在栏上了：在首页再点一次「首页」就能打开菜单；长按中间的助手键，轮盘里也有。</Note>
      )}

      {!isDefaultBottomNav(slots) && (
        <div className="flex justify-end">
          <Btn tone="soft" small ariaLabel="底部栏恢复默认" onClick={() => { setSel(0); void updateSettings({ bottomNavItems: [...NAV_DEFAULT] }); }}>恢复默认</Btn>
        </div>
      )}
    </div>
  );
}
