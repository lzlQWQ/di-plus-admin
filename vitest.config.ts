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
      // Vitest 匹配绝对路径，显式指定项目根才能覆盖 .codex 等隐藏目录下的工作树。
      web: [
        '**/enum-tag.test.ts',
        '**/options.test.ts',
        '**/payment/payment.spec.ts',
        '**/selection.test.ts',
        '**/role-data-scope.test.ts',
        '**/file-controlled-preview.test.ts',
        '**/data-change-log.test.ts',
        '**/table-operator.test.ts',
        '**/support/__tests__/grid-settings.test.ts',
        '**/user-department-modal.test.ts',
        '**/config.test.ts',
        '**/warehouse.test.ts',
        '**/business/__tests__/initial-draft.test.ts',
        '**/supply/schedule/__tests__/form.test.ts',
        '**/supply/__tests__/delivery-batch.test.ts',
        '**/supply/schedule/__tests__/list.test.ts',
        '**/quality/plan/__tests__/*.test.ts',
      ].map((pattern) => fileURLToPath(new URL('./', import.meta.url)).replaceAll('\\', '/') + pattern),
    },
    include: ['src/**/*.{test,spec}.ts'],
    clearMocks: true,
    restoreMocks: true,
    passWithNoTests: false,
  },
});
