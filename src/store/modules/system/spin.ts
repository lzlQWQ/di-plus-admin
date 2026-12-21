/* * loading * * @author lzl
 * @date 2026-08-19
 */ import { defineStore } from 'pinia';
import { errorReporter } from '/@/lib/error-reporter';
export const useSpinStore = defineStore({
  id: 'spin',
  state: () => ({ loading: false }),
  actions: {
    hide() {
      this.loading = false; // 安全的DOM操作，避免null引用错误

      try {
        const spins = document.querySelector('.ant-spin-nested-loading');
        if (spins) {
          spins.style.zIndex = '999';
        }
      } catch (error) {
        errorReporter.captureError('Spin hide操作失败:', error);
      }
    },
    show() {
      this.loading = true; // 安全的DOM操作，避免null引用错误

      try {
        const spins = document.querySelector('.ant-spin-nested-loading');
        if (spins) {
          spins.style.zIndex = '1001';
        }
      } catch (error) {
        errorReporter.captureError('Spin hide操作失败:', error);
      }
    },
  },
});
