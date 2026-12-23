/** 选一个文件的按钮：系统那颗「选择文件」不好看也按不准，藏在后面 */
import { useRef } from 'react';
import type { ComponentProps } from 'react';
import { Btn } from '@/pages/settings/kit';

export const PickFile = ({ onFile, ...btn }: Omit<ComponentProps<typeof Btn>, 'onClick' | 'href'> & { onFile: (file: File) => void }) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Btn {...btn} onClick={() => ref.current?.click()} />
      <input ref={ref} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </>
  );
};
