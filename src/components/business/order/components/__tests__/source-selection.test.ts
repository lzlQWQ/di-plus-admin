import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import BomPicker from '../bom-picker.vue';

const api = vi.hoisted(() => ({ material: vi.fn(), item: vi.fn(), append: vi.fn(), order: vi.fn() }));
vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { queryDetail: api.material }, materialAccessoryApi: { queryDetail: api.material },
}));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: api.item } }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: () => ({ detail: api.order }) }));
vi.mock('/@/api/business/order/material-plan/material-plan-api', () => ({ queryPlan: vi.fn() }));
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: {} }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => [
      'product:item:query', 'product:item:queryFormalItem', 'material:item:query', 'order:fabricpurchase:query',
      'order:productionorder:query', 'order:materialplan:query', 'order:materialplan:transfer',
    ].includes(code),
    canEditField: () => true,
    canViewField: () => true,
  }),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [{ id: '9', dataLabel: '米' }] }) }));
vi.mock('/@/lib/axios', async () => {
  const blocked = await import('/@/test-utils/no-http');
  const sources: Record<string, string> = {
    '/admin/pageFields/productItem/references': '5',
    '/admin/pageFields/materialItem/references': '10',
    '/admin/pageFields/productionOrder/references': '2138130485476327425',
  };
  return {
    ...blocked,
    getRequest: (path: string, params?: { view: string; ids?: string }) => {
      if (sources[path] && params && ['list', 'detail'].includes(params.view) &&
        (params.ids === undefined || params.ids === sources[path])) {
        return Promise.resolve({ data: { columns: [], rows: [] } });
      }
      return blocked.getRequest();
    },
  };
});
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('item') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() },
  Modal: { confirm: vi.fn() },
}));
const TestTable = defineComponent({
  setup: (_, { attrs, slots }) => () => {
    const columns = attrs.columns as object[];
    return h('table', attrs, [
      ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
      ...(attrs.dataSource as object[]).map((record) => h('tr', columns.map((column) => h('td', slots.bodyCell?.({ column, record }))))),
    ]);
  },
});
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

const ids = ['9007199254740992', '9007199254740993', '9007199254740994'];
async function mount(quantities: (string | undefined)[] = ['4', '2.00000001', undefined], orderOnly = false) {
  const root = node('root');
  const materials = ['领口', '袖口', '下摆'].map((usageName, index) => ({
    id: ids[index], materialId: '10', quantity: quantities[index], usageName,
    snapshot: { accessory: false, processUnit: '米', purchaseUnit: '米', code: 'WL', name: '布' },
  }));
  api.item.mockResolvedValue({ data: { id: '5', code: 'KH', name: '款号', designFlag: false, disabledFlag: false, version: 7, materials } });
  api.material.mockResolvedValue({ data: { id: '10', code: 'WL', name: '布', processUnitId: '9', purchaseUnitId: '9' } });
  const app = renderer.createApp(BomPicker, { kind: 'fabricPurchase', styleOnly: !orderOnly, orderOnly, remaining: 2, onAppend: api.append });
  app.component('a-table', TestTable);
  for (const tag of ['modal', 'radio-group', 'radio-button', 'checkbox', 'select', 'input-number', 'button', 'alert', 'spin'])
    app.component('a-' + tag, container(tag));
  const picker = app.mount(root) as unknown as { open: () => void };
  unmount = () => app.unmount();
  const find = (type: string) => all(root).find((item) => item.type === type)!.props;
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const select = () => find('table')['row-selection'];
  picker.open();
  await settle();
  if (!orderOnly) await find('item').onPick('5');
  await settle();
  return { root, find, header, select };
}

describe('款 BOM 试算行筛选', () => {
  it('远程生产单候选清空时，选定来源仍按最新生产单号显示', async () => {
    const id = '2138130485476327425';
    const { find } = await mount([], true);
    expect(find('select').options).toEqual([]);
    api.order.mockResolvedValueOnce({ data: { id, orderNo: 'MO-8', status: 'APPROVED', lines: [] } });
    await find('select').onSelect(id);
    await settle();
    expect(find('select').options).toEqual([{ value: id, label: 'MO-8' }]);
  });
  it('按采购量显示的计量单位筛选，单耗和采购量都按小数值排序', async () => {
    const { find, header } = await mount(['1.1', '1.02', undefined]);
    header('quantity').onFilter('米');
    await settle();
    expect(find('table').dataSource).toHaveLength(2);
    for (const column of ['usage', 'quantity']) {
      header(column).onSort();
      await settle();
      expect(find('table').dataSource.map((row: {part: string}) => row.part)).toEqual(['袖口', '领口']);
    }
  });
  it('同一物料不同部位按原始行键区分，筛选后不再汇总或带入隐藏行', async () => {
    const { root, find, select, header } = await mount();
    expect(api.material).toHaveBeenCalledOnce();
    expect(find('table').dataSource.map((row: {key: string}) => row.key)).toEqual(ids);
    select().onChange(ids);
    await settle();
    expect(content(root)).toContain('6.00000001 米');
    expect(select().selectedRowKeys).toEqual(ids.slice(0, 2));
    header('part').onFilter('袖口');
    await settle();
    select().onChange(ids);
    await settle();
    expect(select().selectedRowKeys).toEqual([ids[1]]);
    expect(content(root)).toContain('2.00000001 米');
    await click(root, '清除筛选与排序');
    expect(find('modal')['ok-text']).toBe('添加选中行（1）');
    await find('modal').onOk();
    expect(api.item).toHaveBeenCalledTimes(2);
    expect(api.item).toHaveBeenLastCalledWith('5');
    expect(api.append).toHaveBeenCalledOnce();
    expect(api.append).toHaveBeenCalledWith([expect.objectContaining({ itemId: '10', part: '袖口', quantity: '2.00000001' })]);
  });

  it.each([
    { reason: '原款版本变化', change: { version: 8 } },
    { reason: '已变为无权查询的设计款', change: { designFlag: true } },
    { reason: '已被停用', change: { disabledFlag: true } },
  ])('确认时$reason，重新核实原款并拒绝追加旧试算行', async ({ change }) => {
    const { find, select } = await mount();
    select().onChange([ids[1]]);
    await settle();
    expect(select().selectedRowKeys).toEqual([ids[1]]);
    api.item.mockResolvedValueOnce({ data: { id: '5', designFlag: false, disabledFlag: false, version: 7, ...change } });
    await find('modal').onOk();
    await settle();
    expect(api.item).toHaveBeenCalledTimes(2);
    expect(api.item).toHaveBeenLastCalledWith('5');
    expect(api.append).not.toHaveBeenCalled();
    expect(select().selectedRowKeys).toEqual([]);
    expect(find('table').dataSource).toEqual([]);
  });

  it('排序不丢勾选，空结果后重新试算不会复用旧勾选', async () => {
    const { root, find, select, header } = await mount();
    select().onChange([ids[1], ids[0]]);
    header('quantity').onSort();
    await settle();
    expect(select().selectedRowKeys).toEqual([ids[1], ids[0]]);
    header('material').onFilter('无匹配');
    await settle();
    expect(select().selectedRowKeys).toEqual([]);
    await find('modal').onOk();
    expect(api.item).toHaveBeenCalledOnce();
    expect(api.append).not.toHaveBeenCalled();
    await click(root, '清除筛选与排序');
    await click(root, '重新试算');
    expect(select().selectedRowKeys).toEqual([]);
    expect(find('table').dataSource).toHaveLength(3);
  });
});
