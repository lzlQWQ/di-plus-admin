import { describe, expect, it } from 'vitest';
import { observeAppearance, resolveAppearance, systemDark } from '/@/theme/appearance';
import { brandTheme, brand } from '/@/theme/color';

describe('品牌外观', () => {
  it('初始读取和实时切换系统配色，销毁后不再更新', () => {
    const media = Object.assign(new EventTarget(), { matches: true });
    const stop = observeAppearance(media as MediaQueryList);
    expect(systemDark.value).toBe(true);
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    expect(systemDark.value).toBe(false);
    stop();
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    expect(systemDark.value).toBe(false);
  });

  it('手动模式优先，回到跟随系统时采用最新偏好', () => {
    expect(resolveAppearance('light', true)).toBe('light');
    expect(resolveAppearance('dark', false)).toBe('dark');
    expect(resolveAppearance('system', true)).toBe('dark');
    expect(resolveAppearance('system', false)).toBe('light');
    observeAppearance()();
    expect(systemDark.value).toBe(false);
  });

  it('亮暗模式保留紧凑和圆角选项，深色菜单可独立开启', () => {
    const day = brandTheme(false, false, false, 4);
    const night = brandTheme(true, true, true, 4);
    const mixed = brandTheme(false, true, false, 4);
    expect(day.token?.colorBgContainer).not.toBe(night.token?.colorBgContainer);
    expect(night.components?.Button?.colorPrimary).toBe(brand.purple);
    expect(mixed.components?.Menu?.colorItemBg).toBe(night.components?.Menu?.colorItemBg);
    expect(mixed.token?.colorBgContainer).toBe(day.token?.colorBgContainer);
    expect(night.algorithm).toHaveLength(2);
    expect(night.token?.borderRadius).toBe(4);
  });
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

it.each([false, true])('正文、链接和主要操作文字对比度至少为 4.5（暗色 %s）', (isDark) => {
  const { token, components } = brandTheme(isDark, isDark, false, 6);
  const button = components!.Button!;
  for (const [text, bg] of [
    [token!.colorText, token!.colorBgContainer],
    [token!.colorTextSecondary, token!.colorBgContainer],
    [token!.colorTextSecondary, token!.colorBgLayout],
    [token!.colorPrimary, token!.colorBgContainer],
    [token!.colorLink, token!.colorBgContainer],
    [token!.colorTextPlaceholder, token!.colorBgContainer],
    [button.colorTextLightSolid, button.colorPrimary],
    [components!.Menu!.colorItemTextSelected, components!.Menu!.colorItemBgSelected],
  ]) {
    const a = luminance(text!);
    const b = luminance(bg!);
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});
