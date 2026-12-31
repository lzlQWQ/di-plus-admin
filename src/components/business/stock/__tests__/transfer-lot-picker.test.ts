import { defineComponent, h, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Line } from '/@/api/business/stock/stock-api';
import LotPicker from '../components/lot-picker.vue';
import { fromLot } from '../components/detail-lines';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), warning: vi.fn(), denied: new Set<string>(), current: true }));
const permissions = reactive({ version: 0 });
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, dynamicResources: new Set<string>(),
    get permissionVersion() { return permissions.version; },
    hasPermission: (permission: string) => permissions.version >= 0 && !api.denied.has(permission),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has(resource + '.' + key + '.edit'),
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: api.warning, info: vi.fn() },
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('quantity') }));

const first = {
  value: '9007199254740993123', label: 'P-01', lotName: 'P-01', binId: '73', binName: '甲架',
  balance: '10', available: '3.4000000001', materialId: '77', materialName: '斜纹布', materialType: 'fabric', unit: '米',
  transferId: '9111111111111111111', transferNumber: 'DB-0001', transferVersion: 7, transferSide: 'IN',
};
const ordinary = { value: '333', label: '普通批', lotName: '普通批', available: '5', materialId: '77', materialName: '斜纹布' };
let cleanup: () => void;
beforeEach(() => {
  api.getRequest.mockReset().mockResolvedValue({ data: [] });
  api.warning.mockClear();
  api.current = true;
  api.denied.clear();
});
afterEach(() => cleanup?.());

async function mount(lines: Line[] = [], previous: Line[] = []) {
  const onAppend = vi.fn();
  const context = reactive({ warehouse: '567' });
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(LotPicker, { kind: 'transfer', warehouse: context.warehouse, lines, previous, onAppend }),
  }));
  for (const tag of ['a-modal', 'a-button', 'a-space', 'a-input-search', 'a-alert', 'a-radio-group',
    'a-radio-button', 'a-pagination', 'a-table']) app.component(tag, container(tag));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).filter((item) => item.type === type);
  const change = async (side: string) => {
    find('a-radio-group')[0].props['onUpdate:value'](side);
    await settle();
  };
  const search = (number = first.transferNumber) => find('a-input-search')[0].props.onSearch(number);
  const table = () => find('a-table')[0].props;
  const select = async (...keys: string[]) => {
    (table().rowSelection ?? table()['row-selection']).onChange(keys);
    await settle();
  };
  return { context, root, onAppend, change, search, select, table };
}

describe('调拨原单选批', () => {
  it('两种方向按完整单号精确查，按当前批次可用量回加原稿、扣当前明细，确认复查后仅带入普通库存字段', async () => {
    const ui = await mount([{ lotId: first.value, quantity: '1.2' }], [{ lotId: first.value, quantity: '0.5' }]);
    for (const side of ['OUT', 'IN']) {
      await ui.change(side);
      expect(ui.table().dataSource).toHaveLength(0);
      api.getRequest.mockResolvedValueOnce({ data: [{ ...first, transferSide: side }] });
      ui.search(' DB-0001 ');
      await settle();
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/transfer/options/lotId',
        expect.objectContaining({ transferSide: side, keyword: 'DB-0001', warehouseId: '567' }));
      expect(ui.table().dataSource).toMatchObject([{ value: first.value, available: '2.7000000001' }]);
    }
    await ui.select(first.value);
    await click(ui.root, '按可用量带入');
    await ui.change('OUT');
    expect(api.warning).toHaveBeenCalled();
    api.getRequest.mockResolvedValueOnce({ data: [first] });
    await click(ui.root, '带入所选（1）');
    expect(api.getRequest).toHaveBeenCalledTimes(4);
    const row = fromLot('transfer', ui.onAppend.mock.calls[0][0][0], () => true);
    expect(row).toMatchObject({ lotId: first.value, lotName: 'P-01', quantity: '2.7000000001' });
    for (const key of ['transferId', 'transferNumber', 'transferSide', 'releaseTrack', 'scanCode']) expect(row).not.toHaveProperty(key);
  });

  it.each([{ available: '1.4' }, { transferVersion: 8 }, { transferId: '222' }, { binName: '乙架' }])(
    '确认时重新核实，属性变化不追加 %o', async (change) => {
      const ui = await mount();
      await ui.change('IN');
      api.getRequest.mockResolvedValueOnce({ data: [first] }).mockResolvedValueOnce({ data: [{ ...first, ...change }] });
      ui.search();
      await settle();
      await ui.select(first.value);
      await click(ui.root, '带入所选（1）');
      expect(ui.onAppend).not.toHaveBeenCalled();
      expect(api.warning).toHaveBeenCalled();
      expect(content(ui.root)).toContain('带入所选（0）');
    }
  );

  it('空单号不发请求，旧端忽略条件、错方向和歧义来源均不回退到普通库存', async () => {
    const ui = await mount();
    await ui.change('IN');
    ui.search('   ');
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    for (const data of [[ordinary], [{ ...first, transferSide: 'OUT' }], [first, first],
      [{ ...first, transferNumber: 'db-0001' }], [{ ...first, available: undefined }]]) {
      api.getRequest.mockResolvedValueOnce({ data });
      ui.search();
      await settle();
      expect(ui.table().dataSource).toEqual([]);
    }
    await ui.change('lot');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/stock/transfer/options/lotId',
      expect.not.objectContaining({ transferSide: expect.anything() }));
  });

  it('选批写权不足时保持原有查询方式，原单定位不显示', async () => {
    api.denied.add('stockTransfer.lines.edit');
    api.denied.add('stockTransferCreate.lotId.edit');
    const ui = await mount();
    expect(content(ui.root)).not.toContain('原调出批');
    expect(content(ui.root)).not.toContain('原调入批');
    api.getRequest.mockResolvedValueOnce({ data: [ordinary] });
    ui.search('普通批');
    await settle();
    expect(ui.table().dataSource).toMatchObject([{ value: ordinary.value }]);
  });

  it('切换方向后忽略首次查询的迟到结果，已勾选时不能误带另一张单', async () => {
    const ui = await mount();
    await ui.change('OUT');
    let finish!: () => void;
    api.getRequest.mockImplementationOnce(() => new Promise((resolve) => {
      finish = () => resolve({ data: [{ ...first, transferSide: 'OUT', value: '19' }] });
    }));
    ui.search();
    await ui.change('IN');
    api.getRequest.mockResolvedValueOnce({ data: [first] });
    ui.search();
    await settle();
    finish();
    await settle();
    expect(ui.table().dataSource).toMatchObject([{ value: first.value }]);
    await ui.select(first.value);
    ui.search('DB-0002');
    expect(api.getRequest).toHaveBeenCalledTimes(3);
    api.getRequest.mockRejectedValueOnce(new Error('expired'));
    await click(ui.root, '带入所选（1）');
    expect(ui.onAppend).not.toHaveBeenCalled();
    expect(ui.table().dataSource).toEqual([]);
  });

  it.each(['换仓', '撤权', '会话失效'])('%s 后忽略确认请求迟到响应', async (action) => {
    const ui = await mount();
    await ui.change('IN');
    let finish!: () => void;
    api.getRequest.mockResolvedValueOnce({ data: [first] })
      .mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ data: [first] }); }));
    ui.search();
    await settle();
    await ui.select(first.value);
    await click(ui.root, '带入所选（1）');
    if (action === '换仓') ui.context.warehouse = '222';
    if (action === '撤权') {
      api.denied.add('stockTransfer.number');
      permissions.version++;
    }
    if (action === '会话失效') api.current = false;
    await settle();
    finish();
    await settle();
    expect(ui.onAppend).not.toHaveBeenCalled();
    if (action !== '会话失效') expect(ui.table().dataSource).toHaveLength(0);
    if (action === '撤权') expect(content(ui.root)).not.toContain('原调入批');
  });
});
