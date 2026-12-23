import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import localKey from '/@/constants/local-storage-key-const';
import { systemDark } from '/@/theme/appearance';
import { bindAppPreferences, useAppConfigStore } from '../app-config';

const data = new Map<string, string>();
const key = localKey.APP_CONFIG;
let stop: () => void;

function start() {
  const config = useAppConfigStore(createPinia());
  stop = bindAppPreferences(config);
  return config;
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k),
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
});

afterEach(() => {
  stop();
  systemDark.value = false;
  data.clear();
  vi.unstubAllGlobals();
});

describe('网站设置跟随浏览器', () => {
  it('重新加载时恢复外观与布局，排除全屏、身份和旧版未知字段', () => {
    data.set(key, JSON.stringify({ appearance: 'light', fullScreenFlag: true, token: 'old', sideMenuWidth: 245 }));
    const config = start();
    expect(config.fullScreenFlag).toBe(false);
    expect(config.sideMenuWidth).toBe(245);
    config.appearance = 'dark';
    config.compactFlag = true;
    config.language = 'en_US';
    config.startFullScreen();
    expect(JSON.parse(data.get(key)!)).not.toHaveProperty('fullScreenFlag');
    expect(JSON.parse(data.get(key)!)).not.toHaveProperty('token');
    stop();
    const reloaded = start();
    expect(reloaded.appearance).toBe('dark');
    expect(reloaded.compactFlag).toBe(true);
    expect(reloaded.language).toBe('en_US');
    expect(reloaded.fullScreenFlag).toBe(false);
  });

  it('恢复默认后跟随系统，明暗变化不覆盖选择', () => {
    const config = start();
    config.appearance = 'light';
    config.reset();
    systemDark.value = true;
    expect(config.appearanceMode).toBe('dark');
    expect(JSON.parse(data.get(key)!).appearance).toBe('system');
    systemDark.value = false;
    expect(config.appearanceMode).toBe('light');
  });

  it('只同步同源设置，清除浏览器数据恢复默认', () => {
    const config = start();
    const next = JSON.stringify({ appearance: 'dark' });
    data.set(key, next);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: localKey.USER_TOKEN }));
    expect(config.appearance).toBe('system');
    window.dispatchEvent(Object.assign(new Event('storage'), { key }));
    expect(config.appearance).toBe('dark');
    expect(data.get(key)).toBe(next);
    data.clear();
    window.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
    expect(config.appearance).toBe('system');
    expect(data.size).toBe(0);
  });

  it('损坏、越界和禁用存储时仍能切换外观', () => {
    data.set(key, '{');
    const config = start();
    expect(config.appearance).toBe('system');
    data.set(key, JSON.stringify({ appearance: 'night', language: 'unknown', borderRadius: 100, layout: null }));
    window.dispatchEvent(Object.assign(new Event('storage'), { key }));
    expect(config.language).toBe('zh_CN');
    expect(config.borderRadius).toBe(6);
    localStorage.setItem = () => {
      throw Error('unavailable');
    };
    config.appearance = 'light';
    expect(config.appearanceMode).toBe('light');
  });
});
