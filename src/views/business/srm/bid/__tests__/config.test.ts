import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import PriceEntry from '/@/views/business/srm/bid/components/price-entry.vue';
import BidList from '/@/views/business/srm/bid/list.vue';

const api = vi.hoisted(() => ({
  status: vi.fn(),
  page: vi.fn(),
  report: vi.fn(),
  invalidate: vi.fn(),
}));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/srm/bid/bid-api', () => ({ bidApi: api }));
vi.mock('/@/api/business/srm/selection/selection-api', () => ({ selectionApi: api }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (p: string) => !denied.has(p),
    canViewField: (_: string, key: string) => !denied.has(key),
    canEditField: () => false,
  }),
}));
vi.mock('/@/components/business/material/pricing/rules', () => ({
  pricingAccess: () => ({ material: () => true, write: () => true, view: () => true }),
}));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: 'material-select' }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: 'decimal' }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: 'inline-fields' }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ load: vi.fn(), patch: { value: {} }, dirty: { value: false }, validate: () => true, attach: (row: object) => row }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('@ant-design/icons-vue', () => ({
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  EyeOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'filter' }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: 'tools' }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: 'select' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'grid' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'operator' }));
vi.mock('/@/views/business/srm/bid/form.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      setup(_, { attrs, expose }) {
        expose({ invalidate: api.invalidate, requestClose: () => true });
        return () => h('editor', attrs);
      },
    }),
  };
});

let dispose: () => void;
async function mount() {
  const root = node('root');
  const app = renderer.createApp(BidList);
  for (const name of ['form', 'row', 'form-item', 'input', 'checkbox', 'space', 'button', 'card', 'alert', 'pagination', 'result', 'tag'])
    app.component('a-' + name, container(name));
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const find = (tag: string) => all(root).find((v) => v.type === tag)!;
  return { root, find };
}
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  api.status.mockResolvedValue({ data: true });
  api.page.mockResolvedValue({ data: { list: [{ id: '9', bidNo: 'XJ-001' }], total: 1 } });
});
afterEach(() => dispose?.());

describe('内部询价列表开关与筛选', () => {
  it('未启用仍显示历史单据，刷新后按开关恢复办理和临期筛选', async () => {
    api.status.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: false });
    const { root, find } = await mount();
    expect(content(root)).not.toContain('新建');
    expect(find('alert').props.message).toContain('尚未启用');
    expect(find('editor').props['reference-only']).toBe(true);
    expect(find('grid').props['data-source']).toHaveLength(1);
    expect(find('checkbox')).toBeUndefined();
    await find('operator').props.refresh();
    await settle();
    expect(content(root)).toContain('新建');
    expect(find('editor').props['reference-only']).toBe(false);
    expect(find('checkbox')).toBeDefined();
  });
  it('独立提醒未启用时移除旧默认临期条件和相关列，保留其他筛选', async () => {
    api.status.mockImplementation(async (scene: string) => ({ data: scene === 'BID' }));
    const { root, find } = await mount();
    expect(content(root)).toContain('新建');
    expect(find('checkbox')).toBeUndefined();
    expect(find('grid').props.columns.some((c: { dataIndex: string }) => c.dataIndex === 'urgent')).toBe(false);
    await find('filter').props.onApplyDefaults({ urgent: 'true', keyword: 'XJ', status: 'OPEN' });
    expect(api.page.mock.lastCall?.[0]).toMatchObject({ keyword: 'XJ', status: 'OPEN', pageNum: 1 });
    expect(api.page.mock.lastCall?.[0].urgent).toBeUndefined();
    await click(root, '重置');
    expect(api.page.mock.lastCall?.[0].keyword).toBeUndefined();
    expect(api.page.mock.lastCall?.[0].status).toBeUndefined();
  });
  it('没有截止时间查看权时不查询提醒开关，撤回查询权后移除记录', async () => {
    denied.add('deadline');
    denied.add('teamName');
    const { find } = await mount();
    expect(api.status.mock.calls).toEqual([['BID']]);
    expect(find('input').props.placeholder).toBe('询价单号');
    expect(find('checkbox')).toBeUndefined();
    denied.add('srm:bid:query');
    await settle();
    expect(find('grid')).toBeUndefined();
    expect(api.page).toHaveBeenCalledOnce();
  });
  it('开关读取失败不拦截历史查询且不开放写入口', async () => {
    api.status.mockRejectedValueOnce(new Error('offline'));
    const { root, find } = await mount();
    expect(api.report).toHaveBeenCalledOnce();
    expect(find('alert').props.message).toContain('无法核实');
    expect(find('editor').props['reference-only']).toBe(true);
    expect(content(root)).not.toContain('新建');
    expect(api.page).toHaveBeenCalledOnce();
  });
});

describe('采购价草稿', () => {
  it.each([true, false])('含税口径 %s 沿用中标报价，不要求再次选择', async (included) => {
    const root = node('root');
    const app = renderer.createApp(PriceEntry, { disabled: false, included });
    for (const name of ['alert', 'form-item', 'radio-group', 'radio', 'input', 'date-picker', 'button', 'spin']) app.component('a-' + name, container(name));
    const entry = app.mount(root) as unknown as { payload: () => unknown; dirty: boolean };
    dispose = () => app.unmount();
    const find = (tag: string) => all(root).filter((v) => v.type === tag);
    expect(content(root)).toContain(included ? '含税（沿用中标报价）' : '未税（沿用中标报价）');
    const required = find('form-item').filter((field) => field.props.required != null);
    expect(required.map((field) => field.props.name)).toEqual(['materialId', 'spec', 'minQty', 'validFrom', 'validTo']);
    for (const field of required) expect(field.props['validate-trigger']).toEqual([]);
    expect(entry.payload()).toBeUndefined();
    expect(entry.dirty).toBe(false);
    find('radio-group')[0].props.onChange({ target: { value: true } });
    await settle();
    expect(entry.dirty).toBe(false);
    find('decimal')[0].props['onUpdate:value']('0');
    expect(entry.dirty).toBe(true);
    find('decimal')[0].props['onUpdate:value'](null);
    expect(entry.dirty).toBe(false);
    find('material-select')[0].props.onPick('123', 'MAT01', '参考物料');
    expect(entry.dirty).toBe(true);
    find('input')[0].props['onUpdate:value']('小号');
    find('decimal')[0].props['onUpdate:value']('1');
    find('date-picker')[0].props['onUpdate:value']('2027-01-01');
    find('date-picker')[1].props['onUpdate:value']('2027-12-31');
    await settle();
    expect(entry.payload()).toMatchObject({ materialId: '123', spec: '小号', minQty: '1', taxIncluded: included });
  });
});
