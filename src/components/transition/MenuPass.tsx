/**
 * 菜单进页那一下。旧页当场换成新页（PageSwitcher 里走原子换页，不叠着淡），这里只画从镜头前扫过去的那一道，
 * 扫完就没了，不拦点击，也不等它：手快的人照样能点。
 *   黄 —— P4R 官方预告 38.80 秒（队伍列表 → 状态页）逐帧对的：站在前面的人变成纯白剪影、冲到镜头跟前停半拍、往左甩出去，后面已经是新页。
 *         原作是主角；这里是那台老电视和地上的白花。主题包给了 hero.menu，就是包里那个人的剪影
 *   蓝 —— P3R 遇敌转场里斜着劈开画面的那块纯蓝（36.4 秒）：整块蓝沿着「/」往右切走
 * 红频道的页一上来就是满屏底色，换页本来就是硬切，再加一道反而碎，不用。
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TellyHero } from '@/components/hero/Hero';
import { P4Flower } from '@/ui/p4Kit';
import { _registerMenuPass, type MenuPassRequest } from '@/ui/transitionDirector';
import { hurry, paceNow } from '@/utils/motion';
import { zClass } from '@/utils/zIndex';
import './menu-pass.css';

export const MenuPass = () => {
  const [req, setReq] = useState<MenuPassRequest | null>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => _registerMenuPass(setReq), []);
  useLayoutEffect(() => {
    if (!req) return;
    hurry(box.current);
    const id = window.setTimeout(() => setReq(null), 420 * paceNow());
    return () => clearTimeout(id);
  }, [req]);
  if (!req) return null;
  return (
    <div ref={box} key={req.id} aria-hidden className={`mpass ${zClass.transition}`}>
      {req.form === 'p3' ? <i className="mpass-cut" /> : (
        <>
          <span className="mpass-bloom"><P4Flower size={92} color="#fff" /></span>
          <span className="mpass-body"><TellyHero slot="hero.menu" className="mpass-tv" pic="mpass-pic" ears={[-46, 16]} /></span>
        </>
      )}
    </div>
  );
};
