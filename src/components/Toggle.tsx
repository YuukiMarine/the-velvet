/**
 * Toggle —— 全 App 的开关。
 *
 * 四个频道四种画法，样子都在 toggle.css：
 *   蓝 = 黑胶囊里一枚白签写着 ON / OFF（P3R 的 CONFIG 画面），红 = 白框黑槽里一张歪白纸片（P5R 的 CONFIG 画面），
 *   黄 = 绿胶囊 + 白花（用户定稿）：花就是滑块，P4R 主菜单那朵的形状，滑过去时转半圈、套色错开，自定义 = 圆胶囊。
 * 方向全场统一：开在右、关在左。语义是 button role="switch"，旁边的文字往往不在里面，所以 aria-label 必传。
 */
import { useUiChannel } from '@/ui/useUiChannel';
import { P4Flower } from '@/ui/p4Kit';
import './toggle.css';

export interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** 开关代表的设置项名称（如「仅显示重要记录」），供读屏器使用 */
  'aria-label': string;
}

/** 剪报字：第二个字母往后都小一号、歪一点 */
const cut = (word: string) => <span>{word[0]}{[...word.slice(1)].map((c, i) => <em key={i}>{c}</em>)}</span>;

export const Toggle = ({ checked, onChange, disabled = false, 'aria-label': label }: ToggleProps) => {
  const channel = useUiChannel(), word = checked ? 'ON' : 'OFF';
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={`tgl tgl-${channel === 'neutral' ? 'p0' : channel}`}>
      {(channel === 'p3' || channel === 'p5') && <span aria-hidden className="tgl-bed"><i>OFF</i><i>ON</i></span>}
      <b aria-hidden>{channel === 'p3' ? word : channel === 'p5' ? cut(word) : channel === 'p4' ? <P4Flower size={34} color="#fff" split={checked} /> : null}</b>
    </button>
  );
};
