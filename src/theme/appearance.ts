import { ref } from 'vue';
import type { Appearance, ThemeType } from '/@/types/config';

export const systemDark = ref(false);

export function resolveAppearance(mode: Appearance, dark: boolean): ThemeType {
  return mode === 'light' || mode === 'dark' ? mode : dark ? 'dark' : 'light';
}

// 系统偏好只存于当前页面，不把计算出的亮暗结果写回用户设置。
export function observeAppearance(media?: MediaQueryList) {
  const sync = () => {
    systemDark.value = !!media?.matches;
  };
  sync();
  media?.addEventListener('change', sync);
  return () => media?.removeEventListener('change', sync);
}
