import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { configs } from '/@/api/business/supply/supply-meta';
import { designColumns, rememberDefaults } from '/@/components/business/design/company-order';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { supplyListKeys, supplyTableIds } from '/@/components/business/supply/list-columns';
import SupplyList from '/@/components/business/supply/list.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), denied: new Set<string>(), captureError: vi.fn() }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: api }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, Modal: {}, message: {} }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ dirty: ref(false), load: vi.fn(), design: { schema: ref(), shown: () => true } }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: defineComponent({
    setup(_props, { attrs, expose }) {
      expose({ detail: (_id: string, show: () => void) => show() });
      return () => h('company', attrs);
    },
  }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/supply/inspection/links.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/workday/suggestion.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/mps/source-picker.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/mps/order/access', () => ({ useMpsAccess: () => ({ view: () => true }) }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('preferences') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({ setup(_props, { attrs, expose }) {
    expose({ requestClose: () => true });
    return () => h('panel', attrs);
  } }),
}));

const row = { id: '9007199254740993000', number: 'K001', status: 'DRAFT', version: 3 };
const path = '/admin/supply/Subject/page';
let unmount: (() => void) | undefined;
async function mount(kind = 'Subject', inventory = false) {
  const root = node('root');
  const app = renderer.createApp(SupplyList, { kind, inventory });
  for (const name of ['a-button', 'a-form', 'a-form-item', 'a-input', 'a-tag', 'a-space', 'a-row', 'a-card', 'a-alert', 'a-pagination', 'a-result',
    'a-select', 'a-date-picker', 'a-textarea', 'a-descriptions', 'a-descriptions-item', 'a-tab-pane', 'a-tabs']) {
    app.component(name, container(name));
  }

  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const props = (type: string) => all(root).find((item) => item.type === type)!.props;
  return { root, props };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.getRequest.mockResolvedValue({ data: { list: [row], total: 71 } });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe('供应列表和库存台账', () => {
  it('各单据的偏好编号全局独立，授权列不含版本明细，库存只显示台账字段', () => {
    const ids = Object.values(TABLE_ID_CONST).flatMap((group) => Object.values(group));
    const kinds = Object.keys(configs).filter((k) => !/^(Fabric|Accessory)(Quality|Delivery)$|^Schedule$/.test(k));
    expect(Object.keys(supplyTableIds).sort()).toEqual([...kinds, 'Inventory'].sort());
    for (const id of Object.values(supplyTableIds)) expect(ids.filter((candidate) => candidate === id)).toHaveLength(1);
    for (const kind of kinds) {
      const { read } = configs[kind];
      expect(supplyListKeys(configs[kind], false, (key) => key !== 'remark').sort())
        .toEqual(read.filter((key) => key !== 'remark' && key !== 'revision').sort());
    }
    expect(supplyListKeys(configs.Inbound, true, (key) => key !== 'binId')).toEqual([
      'materialId', 'balance', 'available', 'unit', 'warehouseId', 'batch', 'spec', 'color',
    ]);
  });

  it('凭证科目使用跨页排序筛选；动态条件共存，重置保留条数并清除两类条件', async () => {
    const { root, props } = await mount();
    expect(props('preferences')['table-id']).toBe(supplyTableIds.Subject);
    expect(props('table').columns.every((column: { headerQuery: boolean }) => column.headerQuery === true)).toBe(true);
    const extensionFilter = '{"extra":["A"]}';
    props('filters').onApplyDefaults({ keyword: 'K', status: 'APPROVED' }, extensionFilter);
    await settle();
    props('a-pagination').onChange(3, 50);
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path, expect.objectContaining({ pageNum: 3, pageSize: 50, extensionFilter }));
    const headerFilters = [{ field: 'category', value: '资产' }];
    const headerSort = { field: 'createTime', asc: false };
    Object.assign(props('table').query, { headerFilters, headerSort });
    props('table').onQueryChange();
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path, {
      pageNum: 1, pageSize: 50, keyword: 'K', status: 'APPROVED', extensionFilter, headerFilters, headerSort,
    });
    await click(root, '重置');
    expect(api.getRequest).toHaveBeenLastCalledWith(path, {
      pageNum: 1, pageSize: 50, extensionFilter: undefined, headerFilters: undefined, headerSort: undefined,
    });
  });

  it('隐藏当前查排列后回到首页，保留可见列和动态字段的条件', async () => {
    const { props } = await mount();
    const extensionFilter = '{"extra":["A"]}';
    const keep = { field: 'number', value: 'ABC' };
    Object.assign(props('table').query, {
      pageNum: 3, extensionFilter,
      headerSort: { field: 'createTime', asc: false },
      headerFilters: [keep, { field: 'category', value: '资产' }],
    });
    api.getRequest.mockClear();
    props('preferences')['onUpdate:modelValue']([{ dataIndex: 'number' }]);
    await settle();
    expect(api.getRequest).toHaveBeenCalledExactlyOnceWith(path, expect.objectContaining({
      pageNum: 1, headerFilters: [keep], extensionFilter, headerSort: undefined,
    }));
    props('preferences')['onUpdate:modelValue']([{ dataIndex: 'number', width: 250 }]);
    await settle();
    expect(api.getRequest).toHaveBeenCalledTimes(1);
  });

  it('收回查看和审核授权后，列偏好回写不能恢复禁看列，审核按钮不可见', async () => {
    api.denied.add('supplySubject.category');
    api.denied.add('supply:subject:approve');
    const { props, root } = await mount();
    expect(content(root)).not.toContain('审核');
    const next = [{ dataIndex: 'category' }, { dataIndex: 'id' }, { dataIndex: 'number' }];
    props('preferences')['onUpdate:modelValue'](next);
    await settle();
    expect(props('table').columns).toEqual([{ dataIndex: 'number' }]);
  });

  it('个人仅保留动态列时，公司设计仍可找回原授权列', async () => {
    const { props } = await mount();
    const original = props('table').columns;
    props('preferences')['onUpdate:modelValue'](rememberDefaults([], original));
    await settle();
    expect(props('table').columns).toHaveLength(0);
    expect(designColumns(props('table').columns)).toEqual(original);
  });

  it('无编号查看权限时不展示编号搜索，保存过的关键字也不得带入请求', async () => {
    api.denied.add('supplySubject.number');
    const { props, root } = await mount();
    expect(all(root).some((item) => item.type === 'a-input')).toBe(false);
    props('filters').onApplyDefaults({ keyword: 'K001', status: 'APPROVED' });
    await settle();
    const request = api.getRequest.mock.calls.at(-1)?.[1];
    expect(request.status).toBe('APPROVED');
    expect(request.keyword).toBeUndefined();
  });

  it('入库切换库存使用独立偏好并清空单据条件，仓库权限控制台账列', async () => {
    api.denied.add('basic:warehouse:query');
    const { props, root } = await mount('Inbound');
    props('filters').onApplyDefaults({ status: 'POSTED' }, '{"extra":["A"]}');
    await settle();
    expect(props('preferences')['table-id']).toBe(supplyTableIds.Inbound);
    await click(root, '库存台账');
    expect(props('preferences')['table-id']).toBe(supplyTableIds.Inventory);
    expect(props('filters').module).toBe('supplyInventory');
    expect(props('table').columns.map((column: { dataIndex: string }) => column.dataIndex))
      .toEqual(['materialId', 'balance', 'available', 'unit', 'batch', 'spec', 'color']);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/Inbound/inventory', {
      pageNum: 1, pageSize: props('table').query.pageSize, extensionFilter: undefined, headerSort: undefined, headerFilters: undefined,
    });
    await click(root, '返回入库单');
    expect(props('filters').module).toBe('supplyInbound');
  });

  it('无库存查询权限时不调用台账', async () => {
    api.denied.add('supply:inbound:inventory');
    const { props } = await mount('Inbound', true);
    expect(props('a-result').status).toBe('403');
    expect(api.getRequest).not.toHaveBeenCalled();
  });

  it('多选不能直接审核或查看详情，单选详情使用原始长整型文本并显示页内位置', async () => {
    const other = { ...row, id: '9007199254740993001' };
    api.getRequest.mockResolvedValueOnce({ data: { list: [row, other], total: 2 } }).mockResolvedValueOnce({ data: other });
    const { props, root } = await mount();
    const disabled = (name: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === name)?.props.disabled;
    props('table').rowSelection.onChange([row.id, other.id]);
    await settle();
    expect(disabled('详情')).toBe(true);
    expect(disabled('审核')).toBe(true);
    props('table').rowSelection.onChange([other.id]);
    await settle();
    expect(disabled('审核')).toBe(false);
    await click(root, '详情');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/Subject/' + other.id);
    expect(props('panel').navigation.position).toBe('2 / 2');
  });

  it('切换筛选后加载失败时移除旧表格，刷新可恢复', async () => {
    const { props, root } = await mount();
    api.getRequest.mockRejectedValueOnce(new Error('load'));
    props('table').onQueryChange();
    await settle();
    expect(all(root).some((item) => item.type === 'table')).toBe(false);
    expect(props('a-alert').type).toBe('error');
    await props('preferences').refresh();
    await settle();
    expect(props('table')['data-source']).toEqual([row]);
  });
});
