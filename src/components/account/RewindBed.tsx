/** 蓝频道存档页的底：照 P3R「倒带」那一屏，靛蓝里一间旧客厅的淡线稿——沿着斜边的一条饰带、一盏壁灯、满地错落的方砖 */
const FLOOR = (() => {
  // 灭点在 (215, 300)：越靠下砖越大，隔三差五亮一块
  const rows = [372, 396, 426, 464, 512, 572, 646, 740], out: string[] = [];
  const at = (col: number, y: number) => 215 + col * (y - 300) * 0.62;
  rows.slice(0, -1).forEach((y, r) => {
    const low = rows[r + 1], span = Math.ceil(260 / ((low - 300) * 0.62)) + 1;
    for (let c = -span; c < span; c++) if ((c * 7 + r * 5 + 70) % 6 < 2) out.push(`M${at(c, y).toFixed(1)} ${y}L${at(c + 0.9, y).toFixed(1)} ${y}L${at(c + 0.9, low - 3).toFixed(1)} ${low - 3}L${at(c, low - 3).toFixed(1)} ${low - 3}Z`);
  });
  return out.join('');
})();

export const RewindBed = () => (
  <>
    <u className="sv3-band" />
    <svg className="sv3-art" viewBox="0 0 390 760" preserveAspectRatio="xMidYMin slice">
      <path className="t" d={FLOOR} />
      <path d="M-20 352H410M-20 360H410M64 60V352M72 62V352M330 120V352M338 122V352M96 352V250H176V352M104 352V258H168V352M212 352V218H306V352M222 218V160H296V218M222 172H296M-20 300H64M-20 306H64" />
      <path d="M14 132H42L48 162H8ZM28 162V178M28 178C12 178 12 194 20 200M28 178C44 178 44 194 36 200M20 200H36" />
    </svg>
  </>
);
