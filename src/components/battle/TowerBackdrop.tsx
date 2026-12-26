/**
 * 塔屏的底（12-26 作者定：底色也分频道）。以前四种皮肤都是同一片深蓝，只有点缀色不一样。
 *   蓝 —— 塔尔塔洛斯那种长歪了的塔，零星几扇绿窗，后面一轮大月亮
 *   黄 —— 电视里头：一座钢架的电视塔，塔顶亮着灯，底下是演播厅的光
 *   红 —— 红天底下的黑城堡，月亮是网点的，天上裂着几道
 *   自定义 —— 一层层收上去的塔，线描，颜色跟主色
 * 每一区层自己的色温留在月亮（灯光）外面那圈光晕上（--tw-tone，TowerScreen 给）。
 * 整张画不动、不模糊、不混色：它压在整屏最底下，动一下全屏都要重画。颜色都在 tower.css。
 */
import type { UIChannel } from '@/ui/channel';
import './tower.css';

/** 斜着的一小扇窗 */
const win = (x: number, y: number, w = 7, h = 11, k = 2) => `M${x} ${y}l${w}-${k}v${h}l${-w} ${k}Z`;
const wins = (list: Array<readonly [number, number]>, w?: number, h?: number) => list.map(([x, y]) => win(x, y, w, h)).join('');

const Blue = () => (
  <>
    <circle cx="262" cy="214" r="152" fill="var(--tw-tone)" opacity=".16" /><circle cx="262" cy="214" r="114" fill="var(--tw-tone)" opacity=".26" /><circle cx="262" cy="214" r="84" fill="var(--tw-moon)" opacity=".72" />
    <path d="M0 470 58 452 66 402 84 398 92 446 128 436 390 372V844H0Z" fill="var(--tw-4)" />
    {/* 塔身：一块块没对齐的石板摞上去，两边是撑着它的弯肋 */}
    <path d="M40 844C46 720 70 612 128 520 86 616 72 726 76 844ZM352 844C350 700 326 590 270 470 318 580 326 720 320 844ZM150 520C150 430 168 360 196 296 182 366 176 440 178 520Z" fill="var(--tw-3)" />
    <path d="M206 133L216 123L212 167L210 177ZM184 160L238 172L234 218L188 206ZM204 214L272 202L268 252L208 264ZM166 247L244 261L240 307L170 293ZM186 304L292 288L288 342L190 358ZM158 338L258 354L254 406L162 390ZM122 401L248 383L244 443L126 461ZM152 438L288 458L284 512L156 492ZM112 507L304 485L300 551L116 573ZM140 545L330 567L326 653L144 631ZM88 648L300 624L296 712L92 736ZM110 705L346 731L342 873L114 847Z" fill="var(--tw-3)" /><path d="M211 128L216 123L212 167L214 172ZM215 166L238 172L234 218L218 212ZM235 208L272 202L268 252L238 258ZM211 254L244 261L240 307L214 300ZM235 296L292 288L288 342L238 350ZM216 346L258 354L254 406L219 398ZM180 392L248 383L244 443L183 452ZM231 448L288 458L284 512L234 502ZM200 496L304 485L300 551L203 562ZM250 556L330 567L326 653L253 642ZM186 636L300 624L296 712L189 724ZM247 718L346 731L342 873L250 860Z" fill="var(--tw-0)" opacity=".42" />
    <path d={wins([[196, 226], [226, 318], [262, 312], [176, 366], [146, 414], [206, 466], [262, 470], [136, 520], [230, 524], [168, 590], [296, 596], [112, 668], [204, 676], [150, 762], [286, 752]])} fill="var(--tw-lit)" />
    <path d="M0 600 390 486V508L0 628Z" fill="var(--tw-2)" opacity=".3" />
  </>
);

const Yellow = () => (
  <>
    <path d="M195 150 20 844H370Z" fill="var(--tw-tone)" opacity=".16" /><path d="M195 150 104 844H286Z" fill="var(--tw-moon)" opacity=".12" />
    <path d="M-40 250 60 844H-40ZM430 250 330 844H430Z" fill="var(--tw-moon)" opacity=".07" />
    {/* 钢架的电视塔 */}
    <g fill="none" stroke="var(--tw-3)" strokeLinejoin="round">
      <path d="M195 150V262M184 262h22M190 206h10" strokeWidth="7" /><path d="M184 262 88 844M206 262 302 844" strokeWidth="11" />
      <path d="M175 316h40M165 376h60M154 444h82M141 522h108M127 610h136M111 710h168" strokeWidth="7" />
      <path d="M175 316 225 376M215 316 165 376M165 376 236 444M225 376 154 444M154 444 249 522M236 444 141 522M141 522 263 610M249 522 127 610M127 610 279 710M263 610 111 710M111 710 302 844M279 710 88 844" strokeWidth="3.500" />
    </g>
    <path d="M165 432h60l10 26h-80ZM122 592h146l12 30H110Z" fill="var(--tw-3)" />
    <path d={wins([[170, 442], [186, 442], [202, 442], [218, 442], [128, 604], [148, 604], [168, 604], [188, 604], [208, 604], [228, 604], [248, 604]], 8, 9)} fill="var(--tw-lit)" />
    <circle cx="195" cy="148" r="9" fill="var(--tw-hot)" /><circle cx="195" cy="148" r="20" fill="none" stroke="var(--tw-hot)" strokeWidth="2" opacity=".6" />
    {/* 台口的一排灯 */}
    <g fill="var(--tw-moon)" opacity=".5">{Array.from({ length: 9 }, (_, i) => <circle key={i} cx={11 + i * 46} cy="836" r="7" />)}</g>
  </>
);

const Red = ({ id }: { id: string }) => (
  <>
    <defs><pattern id={`${id}d`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4" cy="4" r="2.700" fill="var(--tw-moon)" /></pattern></defs>
    <circle cx="312" cy="196" r="104" fill="var(--tw-tone)" opacity=".75" /><circle cx="312" cy="196" r="82" fill={`url(#${id}d)`} opacity=".8" />
    <path d="M0 170 132 236 60 262 196 330 40 300 96 344 0 326ZM390 452 286 434 330 416 232 382 352 394 312 370 390 376Z" fill="var(--tw-0)" opacity=".7" />
    <path d="M0 520 30 516 36 470 48 516 84 510 92 436 104 508 138 500 146 414 154 330 164 412 172 494 184 372 196 236 208 370 220 490 232 402 242 342 252 400 262 498 300 506 310 450 322 508 356 514 364 474 374 516 390 520V844H0Z" fill="var(--tw-3)" />
    <path d={wins([[148, 440], [192, 330], [192, 372], [238, 420], [96, 540], [160, 548], [216, 540], [300, 548], [128, 640], [262, 634]], 6, 13)} fill="var(--tw-lit)" />
    <path d="M0 700 150 652 126 690 390 598V844H0Z" fill="var(--tw-0)" opacity=".5" />
  </>
);

const Plain = () => (
  <>
    <circle cx="195" cy="250" r="132" fill="var(--tw-tone)" opacity=".12" /><circle cx="195" cy="250" r="88" fill="var(--tw-moon)" opacity=".12" />
    <g fill="var(--tw-3)" stroke="var(--tw-4)" strokeWidth="1.500">
      {Array.from({ length: 12 }, (_, i) => { const w = 26 + i * 15; return <path key={i} d={`M${195 - w} ${246 + i * 50}h${w * 2}l6 34h-${w * 2 + 12}Z`} />; })}
      <path d="M195 150 221 246h-52Z" />
    </g>
  </>
);

export const TowerBackdrop = ({ channel }: { channel: UIChannel }) => (
  <svg aria-hidden className="tw-bg" viewBox="0 0 390 844" preserveAspectRatio="xMidYMax slice">
    {channel === 'p3' ? <Blue /> : channel === 'p4' ? <Yellow /> : channel === 'p5' ? <Red id="tw5" /> : <Plain />}
  </svg>
);
