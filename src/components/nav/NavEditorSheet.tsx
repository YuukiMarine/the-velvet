/** 长按底部栏任意一格（助手除外）出来的「换底部栏」（第 38 批 ee）。按需加载，不进底栏那一包 */
import { SheetModal } from '@/components/SheetModal';
import { NavEditor } from './NavEditor';

export default function NavEditorSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="换底部栏" tight titleSide={<div className="lk shrink-0"><button type="button" className="lk-link" onClick={onClose}>好了</button></div>}>
      <div className="lk-form pb-2"><NavEditor hold={0} /></div>
    </SheetModal>
  );
}
