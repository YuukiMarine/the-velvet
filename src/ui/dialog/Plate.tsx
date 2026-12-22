/** 名牌：像原作那样，里面挑一两个字反白 */
export const Plate = ({ text }: { text: string }) => {
  const cs = Array.from(text), ok = cs.map((ch, i) => (/[\p{L}\p{N}]/u.test(ch) ? i : -1)).filter((i) => i > 0);
  const seed = cs.reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), hit = new Set(ok.length ? [ok[seed % ok.length], ...(ok.length > 9 ? [ok[(seed >>> 5) % ok.length]] : [])] : []);
  return <>{cs.map((ch, i) => (hit.has(i) ? <b key={i}>{ch}</b> : ch))}</>;
};
