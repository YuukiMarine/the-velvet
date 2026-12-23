/**
 * 底部栏自定义：上面一排是栏现在的样子——首页、助手两格锁着，点其余三格里的一格，再从下面挑一个放进去。
 * 挑的那个已经在别的格里 → 两格对调（所以不会重复，也不会把哪个挤没）。逻辑都在 utils/bottomNav。
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
import { CatSilhouetteIcon, NavEntryIcon } from '@/components/Navigation';
import { Mark } from '@/ui/Mark';
import { Btn, Chip, ChipRow, Note, Pick, PickGrid, Row } from '@/pages/settings/kit';
import { NAV_DEFAULT, NAV_ENTRIES, assignNavSlot, isDefaultBottomNav, navEntry, navEntryAvailable, resolveBottomNav } from '@/utils/bottomNav';
import type { NavEntryId } from '@/utils/bottomNav';

const Fixed = ({ label, icon }: { label: string; icon: ReactNode }) => (
  <div role="img" aria-label={`${label}，固定`} className="cg-pick" data-locked><i aria-hidden className="cg-art">{icon}</i><b>{label}</b><i aria-hidden className="cg-lock"><Mark name="lock" size={12} /></i></div>
);

export function BottomNavPicker() {
  // 选择器返回字符串：设置里别的字段怎么变都不重算
  const key = useAppStore((s) => resolveBottomNav(s.settings).join(','));
  const ledgerEnabled = useAppStore((s) => s.settings.ledgerEnabled), battleEnabled = useAppStore((s) => s.settings.battleEnabled), trialEnabled = useAppStore((s) => s.settings.trialEnabled);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const slots = useMemo(() => key.split(',') as NavEntryId[], [key]);
  /** 正在挑哪一格（0..2） */
  const [sel, setSel] = useState(0);
  const now = navEntry(slots[sel]);

  const put = (id: NavEntryId) => {
    const next = assignNavSlot(slots, sel, id);
    if (next.join(',') !== key) void updateSettings({ bottomNavItems: next });
  };
  const slot = (i: number) => {
    const e = navEntry(slots[i]);
    return <Pick on={sel === i} onPick={() => setSel(i)} label={e.label} art={<NavEntryIcon id={e.id} filled={sel === i} />} ariaLabel={`第 ${i + 1} 个可换的格子，现在是${e.label}${sel === i ? '（正在挑这一格）' : ''}`} />;
  };
  return (
    <Row id="bottomNav">
      <div className="cg-stack">
        <PickGrid cols={5} label="底部栏的五格">
          <Fixed label="首页" icon={<NavEntryIcon id="dashboard" />} />
          {slot(0)}
          <Fixed label="助手" icon={<CatSilhouetteIcon className="h-5 w-5" />} />
          {slot(1)}
          {slot(2)}
        </PickGrid>
        <p className="cg-word">选中的这一格放：<b>{now.label}</b> —— {now.hint}</p>
        <ChipRow label="可以放进这一格的入口">
          {NAV_ENTRIES.filter((e) => navEntryAvailable(e.id, { ledgerEnabled, battleEnabled, trialEnabled })).map((e) => {
            const at = slots.indexOf(e.id), swap = at >= 0 && at !== sel;
            return (
              <Chip key={e.id} on={slots[sel] === e.id} onClick={() => put(e.id)} ariaLabel={swap ? `${e.label}（已经在栏上，选它会和这一格对调）` : e.label} title={swap ? `${e.hint}——已经在栏上，选它会和这一格对调` : e.hint}>
                {e.label}{swap && <span aria-hidden> ⇄</span>}
              </Chip>
            );
          })}
        </ChipRow>
        {!slots.includes('menu') && <Note>「菜单」不在栏上了：在首页再点一次「首页」就能打开菜单；长按中间的助手键，轮盘里也有。</Note>}
        {!isDefaultBottomNav(slots) && <div className="cg-acts" data-end><Btn tone="soft" small ariaLabel="底部栏恢复默认" onClick={() => { setSel(0); void updateSettings({ bottomNavItems: [...NAV_DEFAULT] }); }}>恢复默认</Btn></div>}
      </div>
    </Row>
  );
}
