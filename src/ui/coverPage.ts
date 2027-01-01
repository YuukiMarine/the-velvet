/**
 * 有一整屏不透明的东西盖着（塔、战斗、结算）：底下的页先不画。
 * 看是看不见了，可底下那几层照样占着显存，上面的演出一分层就超，手机会整块丢画面（12-31 作者：结算画面闪）。
 * 盖的那层要淡进来，所以晚一点再收；撤走的那一刻马上放回来。
 */
import { useEffect } from 'react';

let covers = 0;
const put = () => { if (covers > 0) document.documentElement.dataset.covered = ''; else delete document.documentElement.dataset.covered; };

export function useCoverPage(on: boolean, after = 320): void {
  useEffect(() => {
    if (!on) return;
    let held = false;
    const timer = window.setTimeout(() => { held = true; covers++; put(); }, after);
    return () => { window.clearTimeout(timer); if (held) { covers--; put(); } };
  }, [on, after]);
}
