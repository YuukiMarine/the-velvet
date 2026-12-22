import { motion, AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useAppStore } from '@/store';
import { AttributeId, WeeklyGoalItem, WeeklyGoalType } from '@/types';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { CheckRow, Field, SheetActions } from '@/ui/dialog/parts';
import { ALL_GOAL_TYPES, ATTR_IDS, GOAL_TYPE_DESCS, GOAL_TYPE_LABELS, goalRange, goalTypesFor, goalUnitLabel, makeDefaultItem } from './weeklyGoalShared';

const typesOf = (items: WeeklyGoalItem[]) => new Set(items.map(g => g.type));
const configsOf = (items: WeeklyGoalItem[]) => Object.fromEntries(
  ALL_GOAL_TYPES.map(t => [t, items.find(g => g.type === t) ?? makeDefaultItem(t)]),
) as Record<WeeklyGoalType, WeeklyGoalItem>;

/** 设定本周目标：新建和修改共用一张。组件一直挂着，每次打开按传进来的目标重填 */
export const GoalSetupForm = ({
  isOpen,
  initialItems,
  initialReward,
  weekStart,
  weekEnd,
  settings,
  onConfirm,
  onCancel,
}: {
  isOpen: boolean;
  initialItems: WeeklyGoalItem[];
  initialReward: string;
  weekStart: string;
  weekEnd: string;
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  onConfirm: (items: WeeklyGoalItem[], reward: string) => void;
  onCancel: () => void;
}) => {
  // Which types are toggled on
  const [selectedTypes, setSelectedTypes] = useState(() => typesOf(initialItems));
  // Config per type (target + attribute)
  const [itemConfigs, setItemConfigs] = useState(() => configsOf(initialItems));
  const [reward, setReward] = useState(initialReward);

  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setSelectedTypes(typesOf(initialItems));
      setItemConfigs(configsOf(initialItems));
      setReward(initialReward);
    }
  }

  const toggleType = (type: WeeklyGoalType) => {
    setSelectedTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) {
        if (next.size <= 2) return prev; // min 2
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  };

  const updateConfig = (type: WeeklyGoalType, patch: Partial<WeeklyGoalItem>) => {
    setItemConfigs(prev => ({ ...prev, [type]: { ...prev[type], ...patch } }));
  };

  const canConfirm = selectedTypes.size >= 2;
  // 逆境试炼关掉了就不列「专注时长」（第 38 批 y）
  const types = goalTypesFor(settings.trialEnabled !== false, initialItems);

  const handleConfirm = () => {
    const items = ALL_GOAL_TYPES
      .filter(t => selectedTypes.has(t))
      .map(t => itemConfigs[t]);
    onConfirm(items, reward);
  };

  return (
    <SheetModal
      isOpen={isOpen}
      onClose={onCancel}
      title="设定本周目标"
      footer={<SheetActions ok={<span>确认（{selectedTypes.size} 项）</span>} onOk={handleConfirm} onCancel={onCancel} disabled={!canConfirm} />}
    >
      <div className="space-y-5 text-gray-800 dark:text-gray-100">
        <p className="text-[13px] font-bold text-gray-500 dark:text-gray-400">{weekStart} ~ {weekEnd}　· 至少选择 2 项</p>

        <div className="space-y-3">
          {types.map(type => {
            const isSelected = selectedTypes.has(type);
            const cfg = itemConfigs[type];
            const needsAttr = type === 'activity_count' || type === 'attr_points';
            return (
              <div key={type}>
                <CheckRow checked={isSelected} onChange={() => toggleType(type)} title={GOAL_TYPE_LABELS[type]} hint={GOAL_TYPE_DESCS[type]} />
                <AnimatePresence initial={false}>
                  {isSelected && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="vf-group mt-1.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="text-[13px] font-bold text-gray-700 dark:text-gray-200">{goalUnitLabel(type)}</span>
                          {needsAttr && (
                            <select
                              value={cfg.attribute || 'knowledge'}
                              onChange={e => updateConfig(type, { attribute: e.target.value as AttributeId })}
                              aria-label={`${GOAL_TYPE_LABELS[type]}的属性`}
                              className="px-3 py-1.5 text-sm"
                            >
                              {ATTR_IDS.map(id => (
                                <option key={id} value={id}>{settings.attributeNames[id]}</option>
                              ))}
                            </select>
                          )}
                        </div>
                        <Stepper
                          value={cfg.target}
                          {...goalRange(type)}
                          aria-label={`${GOAL_TYPE_LABELS[type]}目标`}
                          onChange={v => updateConfig(type, { target: v })}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        <Field label="完成奖励（选填）">
          <input
            type="text"
            value={reward}
            onChange={e => setReward(e.target.value)}
            placeholder="给自己一个奖励吧…"
            className="w-full px-3 py-2"
          />
        </Field>
      </div>
    </SheetModal>
  );
};
