/**
 * 「行动」页：记录 / 任务。两个词就是页面标题（PageTabs），点另一个切过去；停在哪边记在 store（actionsSubTab）。
 */
import { useEffect } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { PagePanel, PageTabs } from '@/components/PageTabs';
import { GhostWords, P3RPage, SeaWord } from '@/components/p3r/kit';
import { P5Dots, P5R, P5RPage, P5Slab, P5Star } from '@/components/p5r/kit';
import { copyText } from '@/i18n/core';
import { ActivitiesView } from '@/pages/Activities';
import { TodosView } from '@/pages/Todos';
import { useAppStore } from '@/store';
import { P4_HEADER_BLEED, P4SkyCircle } from '@/ui/p4Kit';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';

/** 顺序就是方位：记录在左，任务在右 */
const ORDER = ['activities', 'todos'] as const;

export const Actions = () => {
  const { actionsSubTab, setActionsSubTab, currentPage, setCurrentPage } = useAppStore(useShallow((s) => ({ actionsSubTab: s.actionsSubTab, setActionsSubTab: s.setActionsSubTab, currentPage: s.currentPage === 'todos' ? 'todos' as const : s.currentPage === 'activities' ? 'activities' as const : null, setCurrentPage: s.setCurrentPage })));
  const channel = useShellChannel(), classic = useClassic();

  // 这一页常驻：只认那两个老页名，别的页怎么换都不用跟着重画。
  // 老的跳转还会写 'todos' / 'activities' 这两个页名：落到对应的那边，再把页名归成 'actions'，底栏才亮得对
  useEffect(() => {
    if (currentPage) {
      setActionsSubTab(currentPage);
      setCurrentPage('actions');
    }
  }, [currentPage, setActionsSubTab, setCurrentPage]);

  const tabs = (className: string) => (
    <PageTabs
      name="actions" label="行动子页切换" value={actionsSubTab} onPick={setActionsSubTab} className={className}
      items={[{ id: 'activities', label: copyText('记录') }, { id: 'todos', label: copyText('任务') }]}
      word={channel === 'p4' ? <>ACTION&nbsp;&nbsp;PROGRAM</> : 'action'}
    />
  );
  const panel = (
    // 红频道：任务页整块用黑体；记录页只有选项和日历用黑体，在它自己里面挂
    <PagePanel name="actions" value={actionsSubTab} order={ORDER} className={channel === 'p5' && actionsSubTab === 'todos' ? 'p5-body-sans' : undefined}>
      {actionsSubTab === 'todos' ? <TodosView /> : <ActivitiesView />}
    </PagePanel>
  );
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };

  if (channel === 'p5') {
    return (
      <motion.div {...fade}>
        <P5RPage>
          <div className="p5-reskin relative">
            <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-4 h-[160px]" style={{ zIndex: -1 }}>
              <P5Slab color={P5R.red} seed={211} rot={10} style={{ right: -70, top: -36, width: 230, height: 140 }} />
              <P5Slab color={P5R.redDeep} seed={212} rot={-7} style={{ right: 90, top: 40, width: 130, height: 90 }} />
              <P5Star size={36} fill={P5R.red} ring2={P5R.paper} rot={-14} className="absolute" style={{ right: 26, top: 4 }} />
              <P5Star size={16} fill="#3a3831" rot={12} className="absolute" style={{ right: 150, top: 12 }} />
              <P5Dots className="absolute" style={{ right: 0, top: 84, width: 74, height: 66 }} color="#4a4741" />
            </div>
            {tabs('mb-2.5')}
            {panel}
          </div>
        </P5RPage>
      </motion.div>
    );
  }
  if (channel === 'p3') {
    return (
      <motion.div {...fade}>
        <P3RPage>
          {classic ? <GhostWords words={['ACTION']} className="right-[8px] top-[64px] text-[72px]" /> : <SeaWord word="ACTION" />}
          <div className="relative">{tabs(classic ? 'mb-6' : 'mb-4')}{panel}</div>
        </P3RPage>
      </motion.div>
    );
  }
  return (
    <motion.div {...fade}>
      {channel === 'p4' ? (
        <div className="relative -mx-4 mb-1 min-h-[104px] px-4 wide:-mx-8 wide:px-8" style={P4_HEADER_BLEED}>
          {/* 天空圆窗贴着上缘、往右出血 */}
          <P4SkyCircle size={132} className="absolute -right-7 -top-9" />
          {tabs('')}
        </div>
      ) : tabs('mb-5')}
      {panel}
    </motion.div>
  );
};
