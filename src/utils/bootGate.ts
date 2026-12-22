/**
 * 开机闸（第 38 批 i）：冷启动时「看一眼云端有没有别的设备的新内容」和开机是并排跑的——数据照常立刻读进内存，
 * 只让**会自动改数据的开机维护**（过期占卜 / 宣告卡的清扫、同伴每日维护、委托自动领取……）在这道闸后面等一下。
 *
 * 为什么要等：这些维护要是跑在「另一台设备用过之前」的旧数据上，同一张表就成了「本机改过 + 云端也改过」，
 * 用户什么都没做却被问一次「和云端对一对」；奖励类的（上周委托自动领取）还会两台各领一遍。
 *
 * 闸只在开机追平真的发了请求时才关上，放开的时机三选一：追平没东西可拉 / 拉下来的已经落库 / 限时到了。
 * 等闸的人拿到一个布尔值：true = 等的这段时间里有云端数据落了库，紧跟着会整体重载一次（重载里会重跑这些维护），
 * 这一趟就别在旧的内存态上动手了。闸放开之后再来问的一律拿到 false（不用等）。
 *
 * 单独成文件：store 和 services/sync 都要用，放在任何一边都会绕成环。
 */
let gate: Promise<boolean> = Promise.resolve(false);
let release: ((pulled: boolean) => void) | null = null;

/** 关上闸（已经关着就不动） */
export function closeBootGate(): void {
  if (release) return;
  gate = new Promise<boolean>(r => { release = r; });
}

/** 放开闸。pulled：这段时间里有没有云端数据落库（见文件头）。没关着就什么都不做 */
export function openBootGate(pulled: boolean): void {
  const r = release;
  if (!r) return;
  release = null;
  gate = Promise.resolve(false);
  r(pulled);
}

/** 开机维护在动数据之前等这个 */
export function bootGate(): Promise<boolean> {
  return gate;
}

export function isBootGateClosed(): boolean {
  return release !== null;
}

// ── 追平真的走完没有（第 39 批）──
// 闸有限时（1.5 / 3 秒）：开机维护不能让人干等。可有的事晚几秒做毫无影响、做早了却要认错——逆流扣点就是：
// 网慢的时候闸先放开了，别的设备昨天记的那条还在路上，就会把刚加过点的那一项扣掉。这类事等追平真的走完。
let catchUp: Promise<void> = Promise.resolve();

/** services/sync 每次去看云端时登记一下 */
export function trackCatchUp(run: Promise<unknown>): void {
  catchUp = run.then(() => undefined, () => undefined);
}

/** 等正在进行的那次追平走完（没有在进行的立刻返回）；最多等 maxMs，断网 / 卡死时别一直不来 */
export async function catchUpSettled(maxMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([catchUp, new Promise<void>(r => { timer = setTimeout(r, maxMs); })]);
  clearTimeout(timer);
}
