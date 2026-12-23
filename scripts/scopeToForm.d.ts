/** postcss.config.js 只能是 js，类型另写一份给单测用 */
export const formSelectors: (selector: string) => string[];
export const pageSelector: (selector: string) => string | null;
declare const plugin: () => { postcssPlugin: string };
export default plugin;
