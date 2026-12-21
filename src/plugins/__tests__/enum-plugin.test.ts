import { createApp, inject } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import enumPlugin from '../enum-plugin';
import registry from '/@/constants';
import { CODE_FRONT_COMPONENT_ENUM } from '/@/constants/support/code-generator-const';
import type { EnumPlugin } from '/@/types/enum';

function register() {
  const app = createApp({});
  app.use(enumPlugin, registry);
  return { app, plugin: app.config.globalProperties.$enumPlugin };
}

describe('枚举插件注册与公开取值', () => {
  it('全局属性和依赖注入共享同一实例', () => {
    const { app, plugin } = register();
    expect(app.runWithContext(() => inject<EnumPlugin>('enumPlugin'))).toBe(plugin);
    expect(plugin.getDescByValue('MENU_TYPE_ENUM', 1)).toBe(registry.MENU_TYPE_ENUM.CATALOG.desc);
  });

  it('注册入口包含全部业务枚举，选项顺序和描述保持一致', () => {
    const { plugin } = register();
    for (const [name, definition] of Object.entries(registry)) {
      const items = Object.values(definition);
      expect(plugin.getValueDescList(name)).toEqual(items);
      for (const item of items) {
        expect(plugin.getDescByValue(name, item.value)).toBe(items.find(candidate => candidate.value === item.value)?.desc);
      }
      expect(plugin.getValueDesc(name)).toEqual(Object.fromEntries(items.map(item => [String(item.value), item.desc])));
    }
  });

  it('保留布尔标记映射和严格值类型比较', () => {
    const { plugin } = register();
    expect(plugin.getDescByValue('FLAG_NUMBER_ENUM', true)).toBe(registry.FLAG_NUMBER_ENUM.TRUE.desc);
    expect(plugin.getDescByValue('FLAG_NUMBER_ENUM', false)).toBe(registry.FLAG_NUMBER_ENUM.FALSE.desc);
    expect(plugin.getDescByValue('FLAG_NUMBER_ENUM', '1')).toBe('');
    expect(plugin.getDescByValue('FLAG_NUMBER_ENUM', undefined)).toBe('');
  });

  it('未知名称返回空结果并给出诊断', () => {
    const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { plugin } = register();
    expect(plugin.getDescByValue('MISSING_ENUM', 1)).toBe('');
    expect(plugin.getValueDescList('MISSING_ENUM')).toEqual([]);
    expect(plugin.getValueDesc('MISSING_ENUM')).toEqual({});
    expect(diagnostic).toHaveBeenCalledTimes(3);
  });

  it('代码生成器组件类型为 EnumSelect', () => {
    expect(CODE_FRONT_COMPONENT_ENUM.ENUM_SELECT.value).toBe('EnumSelect');
    expect(register().plugin.getValueDesc('CODE_FRONT_COMPONENT_ENUM').EnumSelect).toBe(CODE_FRONT_COMPONENT_ENUM.ENUM_SELECT.desc);
  });
});
