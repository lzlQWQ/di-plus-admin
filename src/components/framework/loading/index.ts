/* * loading 组件 * * @author lzl * @date 2026-08-19 */ import { useSpinStore } from '/@/store/modules/system/spin';
export const Loading = {
  show: () => {
    useSpinStore().show();
  },
  hide: () => {
    useSpinStore().hide();
  },
};
