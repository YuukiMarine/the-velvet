import type { PluginCreator } from 'postcss';
export const splitTop: (text: string, sep: string) => string[];
export const withoutMix: (value: string) => string;
export const flatStroke: (stroke: string, shadow: string | null) => string;
export const onRoot: (selector: string, flag: string) => string;
declare const oldWebView: PluginCreator<void>;
export default oldWebView;
