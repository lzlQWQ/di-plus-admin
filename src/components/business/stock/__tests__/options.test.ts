import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, type Component } from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import StockEntry from '../components/entry-field.vue';
import CooperationEntry from '/@/components/business/cooperation/components/entry-field.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('quantity') }));

const sku = { value: '9007199254740993001', label: '藏青 · S · DEMO-O16-SKU-S', color: '藏青', size: 'S' };
const cleanups: Array<() => void> = [];
beforeEach(() => {
  vi.useFakeTimers();
  api.getRequest.mockReset();
  api.denied.clear();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
  vi.useRealTimers();
});

function mount(component: Component, kind: string, values: Record<string, string>) {
  const root = node('root');
  const row = reactive(values);
  const onChange = vi.fn();
  const app = renderer.createApp(component, { kind, row, field: 'skuId', label: '货品规格', onChange });
  for (const tag of ['a-button', 'a-select', 'a-auto-complete', 'a-date-picker', 'a-input', 'a-checkbox']) app.component(tag, container(tag));
  app.mount(root);
  cleanups.push(() => app.unmount());
  const select = () => all(root).find((el) => el.type === 'a-select')!.props;
  return { select, row, onChange };
}

describe.each([
  { component: StockEntry, kind: 'otherin', path: '/admin/stock/otherin/options/skuId' },
  { component: StockEntry, kind: 'selfin', path: '/admin/stock/selfin/options/skuId' },
  { component: CooperationEntry, kind: 'buyin', path: '/admin/cooperation/buyin/options/skuId' },
  { component: CooperationEntry, kind: 'processin', path: '/admin/cooperation/processin/options/skuId' },
])('入库规格 $kind', ({ component, kind, path }) => {
  it('只提示可见的编码，未选款号不查询', async () => {
    api.denied.add('productBarcode.barcode');
    const { select, row } = mount(component, kind, {});
    expect(select().disabled).toBe(true);
    select().onDropdownVisibleChange(true);
    await settle();
    expect(api.getRequest).not.toHaveBeenCalled();
    row.styleId = '88';
    await settle();
    expect(select().placeholder).toBe('外部码 / 颜色尺码');
    api.denied.add('productBarcode.externalBarcode');
    const noCodes = mount(component, kind, { styleId: '88' });
    expect(noCodes.select().placeholder).toBe('颜色尺码');
  });

  it('输入编码只用当前款号，旧值仅回显，按授权标签选择并保留长主键', async () => {
    const old = { skuId: '99', skuName: '红 · XL' };
    const { select, onChange } = mount(component, kind, { styleId: '88', ...old });
    expect(select().placeholder).toContain('条码');
    api.getRequest.mockResolvedValueOnce({ data: [sku] });
    select().onSearch('DEMO-O16-SKU-S');
    await settle();
    expect(select().loading).toBe(true);
    await vi.advanceTimersByTimeAsync(260);
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(path, expect.objectContaining({ keyword: 'DEMO-O16-SKU-S', parent: '88' }));
    expect(select().loading).toBe(false);
    const filter = select()['filter-option'] || select().filterOption;
    expect(filter('DEMO-O16-SKU-S', { value: old.skuId })).toBe(false);
    expect(filter('DEMO-O16-SKU-S', sku)).toBe(true);
    select().onChange(sku.value);
    expect(onChange).toHaveBeenCalledWith(sku.value, sku);
  });

  it('切款后忽略旧款的迟到结果', async () => {
    const { select, row } = mount(component, kind, { styleId: '88' });
    let resolve!: (result: unknown) => void;
    api.getRequest.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    select().onSearch('DEMO');
    await vi.advanceTimersByTimeAsync(260);
    row.styleId = '89';
    await settle();
    resolve({ data: [sku] });
    await settle();
    expect(select().options).toEqual([]);
    expect(select().loading).toBe(false);
  });
});
