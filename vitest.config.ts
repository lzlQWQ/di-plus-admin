import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

// 组件使用内存渲染器，实际布局与交互由浏览器验收。
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '/@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    testTransformMode: {
      web: [
        '**/enum-tag.test.ts',
        '**/options.test.ts',
        '**/selection.test.ts',
        '**/role-data-scope.test.ts',
        '**/file-controlled-preview.test.ts',
        '**/data-change-log.test.ts',
        '**/table-operator.test.ts',
        '**/user-department-modal.test.ts',
        '**/config.test.ts',
      ],
    },
    include: ['src/**/*.{test,spec}.ts'],
    clearMocks: true,
    restoreMocks: true,
    passWithNoTests: false,
  },
});
