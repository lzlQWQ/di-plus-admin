import { computed, effectScope, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SavedColumn } from '/@/components/support/table-operator/table-column-merge';
import { useArchiveSettingsFallback, useArchiveTable } from '../archive-fields';

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true }),
}));

vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: (options: { slot: string; label: string; source: string | (() => string | undefined); enabled: () => boolean }) =>
    ({
      loading: computed(() => false),
      failed: computed(() => false),
      reload: async () => {},
      columns: computed(() => {
        if (!options.enabled()) return [];
        const source = typeof options.source === 'string' ? options.source : options.source();
        const key = ['reference', options.slot, source, 'ext_t'].join('.');
        return [{
          key, dataIndex: key, title: options.label + '·测试', width: 160,
          reference: true as const, headerQuery: 'resize' as const,
          headerValue: () => '值', companyDisplay: () => '值',
        }];
      }),
    }),
}));

const baseCols = [
  { dataIndex: 'code', title: '编码', width: 120 },
  { dataIndex: 'countryName', title: '国家/地区', width: 120 },
  { dataIndex: 'warehouseName', title: '默认仓库', width: 120 },
];
const rows = [{ id: 'r1', countryId: '7001' }];
const allSaved = (showCountry: boolean): SavedColumn[] =>
  baseCols.map((c, i) => ({ columnKey: c.dataIndex, sort: i, showFlag: c.dataIndex === 'countryName' ? showCountry : true }));

const scopes: ReturnType<typeof effectScope>[] = [];
function scopeRun<T>(fn: () => T): T {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(fn)!;
}

afterEach(() => {
  while (scopes.length) scopes.pop()!.stop();
});

describe('往来档案无列表设置权限时的引用列回退', () => {
  it('控制组：TableOperator 未挂载且 changed 从未被调用时引用列整组不可用，复现原缺陷前提', () => {
    const state = scopeRun(() => useArchiveTable('customer', () => rows, () => baseCols, () => baseCols, () => true));
    expect(state.visible('countryName')).toBe(false);
    expect(state.columns.value.some(c => c.reference === true)).toBe(false);
  });

  it('无 settings 权限挂载即回退公司默认引用列，有 settings 时保留个人列设置，撤权后才回退', async () => {
    const canSettings = ref(false);
    const state = scopeRun(() => {
      const table = useArchiveTable('customer', () => rows, () => baseCols, () => baseCols, () => true);
      useArchiveSettingsFallback(canSettings, table.changed);
      return table;
    });
    // 初始无 settings 权限：immediate watch 同步回退空个人配置，引用列立即可用
    expect(state.visible('countryName')).toBe(true);
    expect(state.columns.value.some(c => c.reference === true && c.title === '国家地区·测试')).toBe(true);

    // 模拟有 settings 权限的账号挂载 TableOperator：先 loading undefined 再读个人配置
    canSettings.value = true;
    await nextTick();
    state.changed(undefined);
    expect(state.visible('countryName')).toBe(false);
    state.changed(allSaved(false));
    expect(state.visible('countryName')).toBe(false);
    expect(state.columns.value.some(c => c.title === '国家地区·测试')).toBe(false);

    // canSettings 保持 true 时个人隐藏不被覆盖；失去 settings 权限后回退公司默认列
    await nextTick();
    expect(state.visible('countryName')).toBe(false);
    canSettings.value = false;
    await nextTick();
    expect(state.visible('countryName')).toBe(true);
    expect(state.columns.value.some(c => c.title === '国家地区·测试')).toBe(true);
  });

  it('撤 settings 权限时子组件卸载晚到的 undefined 不覆盖回退，有 settings 时 undefined 仍表示加载中', async () => {
    const canSettings = ref(true);
    let onColumnsState: (settings?: readonly SavedColumn[]) => void = () => {};
    const state = scopeRun(() => {
      const table = useArchiveTable('customer', () => rows, () => baseCols, () => baseCols, () => true);
      onColumnsState = useArchiveSettingsFallback(canSettings, table.changed);
      return table;
    });
    onColumnsState(allSaved(false));
    expect(state.visible('countryName')).toBe(false);

    canSettings.value = false;
    await nextTick();
    onColumnsState(undefined);
    expect(state.visible('countryName')).toBe(true);
    expect(state.columns.value.some(c => c.title === '国家地区·测试')).toBe(true);

    canSettings.value = true;
    await nextTick();
    onColumnsState(undefined);
    expect(state.visible('countryName')).toBe(false);
  });
});
