/** postcss.config.js 只能是 js，类型另写一份给单测用 */
export const formSelectors: (selector: string) => string[];
declare const plugin: () => { postcssPlugin: string };
export default plugin;
