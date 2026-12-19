import { defineConfig } from 'vitest/config';
import path from 'path';

/**
 * 单测只跑纯逻辑（不起浏览器、不装 PWA 插件）：tests/unit 下的 *.test.ts。
 * 别名与 vite.config.ts 保持一致。
 */
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
