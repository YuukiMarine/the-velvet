import { AnimatePresence, motion } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';

/** 逆流衰减通知（中性皮）。portal 到 body：页内渲染会被 PageShell 的 stacking context 压在底部导航之下，见 ModalPortal */
export const DecayNotice = ({ attrs, onClose }: { attrs: AttributeId[]; onClose: () => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames);
  return (
    <ModalPortal>
      <AnimatePresence>
        {attrs.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
            onClick={onClose}
          >
            <motion.div
              initial={{ scale: 0.85, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: 'spring', damping: 18, stiffness: 260 }}
              className="bg-white dark:bg-gray-900 rounded-3xl p-6 max-w-sm w-full shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="text-center mb-4">
                <div className="text-4xl mb-3">🌊</div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">逆流侵蚀</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  以下属性连续3日无增长，已各扣减 1 点
                </p>
              </div>
              <div className="space-y-2 mb-5">
                {attrs.map(id => (
                  <div key={id} className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800">
                    <span className="text-sm font-semibold text-blue-800 dark:text-blue-300">{names[id]}</span>
                    <span className="text-sm font-bold text-red-500">−1</span>
                  </div>
                ))}
              </div>
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-primary text-white text-sm font-bold"
              >
                知道了
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};
