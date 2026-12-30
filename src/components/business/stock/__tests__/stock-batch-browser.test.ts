import { defineComponent, h, reactive, type Component } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import CountPicker from '../components/count-picker.vue';
import LotPicker from '../components/lot-picker.vue';
import { previewLabels, rollLabels } from '../roll-label';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(), warning: vi.fn(), denied: new Set<string>(), sources: new Set<string>(), current: true,
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: api.sources,
    hasPermission: (permission: string) => !api.denied.has(permission),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { warning: api.warning, info: vi.fn() },
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('quantity') }));

const first = {
  value: '9007199254740993123', label: 'P-01', lotName: 'P-01', binId: '73', binName: '甲架',
  eventMark: '0', balance: '0.0000000001', available: '3.4000000001',
  materialId: '77', materialName: '斜纹布', unit: '米',
};
const second = { ...first, value: '9007199254740993124', label: 'P-02', lotName: 'P-02', balance: '0', binName: '乙架' };
const third = { ...second, value: '9007199254740993125', label: 'P-03', lotName: 'P-03', balance: '7.11' };
const cleanups: Array<() => void> = [];
beforeEach(() => {
  api.getRequest.mockReset();
  api.warning.mockClear();
  api.current = true;
  api.denied.clear();
  api.sources.clear();
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

function mount(component: Component, options: Record<string, unknown> = {}) {
  const onAppend = vi.fn();
  const app = renderer.createApp(component, { warehouse: '567', lines: [], onAppend, ...options });
  for (const tag of ['a-modal', 'a-button', 'a-space', 'a-input-search', 'a-alert', 'a-radio-group', 'a-radio-button', 'a-form',
    'a-form-item', 'a-input', 'a-textarea', 'a-select', 'a-pagination']) app.component(tag, container(tag));
  // 保留真实 RecordTable 处理全量筛选、排序和分页，替代需要浏览器 DOM 的表格外壳。
  app.component('a-table', defineComponent({
    setup(_, { attrs, slots }) {
      return () => {
        const columns = attrs.columns as object[];
        const rows = attrs.dataSource as object[];
        return h('table', attrs, [
          ...columns.map((column) => slots.headerCell?.({ column })),
          ...rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ column, record }))),
        ]);
      };
    },
  }));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  const find = (type: string) => all(root).filter((item) => item.type === type);
  const table = () => find('table')[0].props;
  const selection = () => table().rowSelection ?? table()['row-selection'];
  const button = (label: string) => find('a-button').find((item) => content(item).trim() === label)?.props;
  const submit = () => find('a-form')[0].props.onSubmit();
  const filter = async (field: string, text: string) => {
    find('header').find((item) => item.props.field === field)!.props.onFilter(text);
    await settle();
  };
  const check = async (...keys: string[]) => {
    selection().onChange(keys);
    await settle();
  };
  return { root, onAppend, find, table, selection, button, submit, filter, check };
}

async function collection(data: object[], lines: object[] = []) {
  api.getRequest.mockResolvedValueOnce({ data });
  const browser = mount(CountPicker, { lines, disabled: false });
  await click(browser.root, '按条件建盘');
  await browser.submit();
  await settle();
  return browser;
}

async function lots(data: object[], extra: Record<string, unknown> = {}) {
  api.getRequest.mockResolvedValueOnce({ data });
  const browser = mount(LotPicker, { kind: 'count', previous: [], ...extra });
  await settle();
  return browser;
}

describe('按条件建盘浏览框', () => {
  it('建盘和选批均只显示一份已含颜色尺码的规格，未含色码的旧标签保留独立属性', async () => {
    const item = {
      ...first, materialId: undefined, styleId: '91', styleName: '工装夹克', skuId: '92',
      skuName: '春山 · 藏青 · S', color: '藏青', size: 'S',
    };
    const legacy = { ...item, value: '94', skuName: '秋岚', color: '紫红', size: 'M' };
    for (const browser of [await collection([item, legacy]), await lots([item, legacy])]) {
      const text = content(browser.root);
      expect(text.match(/藏青/g)).toHaveLength(1);
      expect(text).toContain('春山 · 藏青 · S');
      expect(text).toContain('秋岚 · 颜色 紫红 · 尺码 M');
    }
  });

  it('查询只读且默认空选，排除已有批次，跨页勾选后按筛选范围复核', async () => {
    const more = Array.from({ length: PAGE_SIZE }, (_, i) => ({ ...third, value: String(i + 1) }));
    const { root, table, find, check, filter, selection, button, onAppend } = await collection(
      [first, ...more, second, third], [{ lotId: third.value }]
    );
    expect(api.getRequest).toHaveBeenCalledWith('/admin/stock/count/collection', expect.objectContaining({ warehouseId: '567' }));
    expect(selection().selectedRowKeys).toEqual([]);
    expect(table().dataSource).toHaveLength(PAGE_SIZE);
    expect(content(root)).toContain('已排除本单已有 1 批');
    expect(content(root)).toContain('斜纹布');
    expect(content(root)).toContain('0.0000000001');
    expect(button('带入所选（0）')?.disabled).toBe(true);
    await check(first.value);
    find('a-pagination')[0].props.onChange(2, PAGE_SIZE);
    await settle();
    expect(table().dataSource).toEqual([more.at(-1), second]);
    await check(first.value, second.value, third.value);
    expect(selection().selectedRowKeys).toEqual([first.value, second.value]);
    await filter('lotName', 'P-02');
    expect(selection().selectedRowKeys).toEqual([second.value]);
    expect(onAppend).not.toHaveBeenCalled();
    await click(root, '带入所选（1）');
    expect(onAppend).toHaveBeenCalledWith([second]);
  });

  it('只有显式全选才勾选本段，切段清空，整单上限按当前剩余行数计算', async () => {
    const lines = reactive(Array.from({ length: 498 }, (_, i) => ({ lotId: String(i + 1) })));
    const { root, selection, find, button, check, onAppend } = await collection([first, second, third], lines);
    const part = () => find('a-select').find((item) => item.props['aria-label'] === '选择批次范围')!.props;
    await click(root, '全选本段（2）');
    expect(selection().selectedRowKeys).toEqual([first.value, second.value]);
    part().onChange(1);
    await settle();
    expect(selection().selectedRowKeys).toEqual([]);
    await click(root, '全选本段（1）');
    expect(selection().selectedRowKeys).toEqual([third.value]);
    part().onChange(-1);
    await settle();
    await check(first.value, second.value, third.value);
    expect(selection().selectedRowKeys).toEqual([]);
    await check(first.value, third.value);
    const confirm = button('带入所选（2）')!;
    lines.push({ lotId: '999' });
    confirm.onClick();
    expect(onAppend).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('盘点明细已变化'));
  });

  it('已有批次在确认前发生变化时不带入已勾选的其余行', async () => {
    const lines = reactive<{ lotId: string }[]>([]);
    const { root, button, onAppend } = await collection([first, second], lines);
    await click(root, '全选本段（2）');
    const confirm = button('带入所选（2）')!;
    lines.push({ lotId: first.value });
    await settle();
    expect(content(root)).toContain('带入所选（0）');
    confirm.onClick();
    expect(onAppend).not.toHaveBeenCalled();
  });

  it('查询条件修改清空旧勾选，迟到的结果不能回写到重开的浏览框', async () => {
    const { root, submit, find, check, selection, table, onAppend } = await collection([first]);
    await check(first.value);
    find('a-input')[0].props.onChange();
    await settle();
    expect(selection().selectedRowKeys).toEqual([]);
    let finish!: (data: object) => void;
    api.getRequest.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = submit();
    await click(root, '取消');
    await click(root, '按条件建盘');
    finish({ data: [first] });
    await pending;
    await settle();
    expect(table().dataSource).toEqual([]);
    expect(onAppend).not.toHaveBeenCalled();
  });

  it('缺失快照、重复批次或会话失效后不能带入，也不展示无权实存', async () => {
    api.denied.add('supplyInbound.balance');
    const { root, submit, table, find, check, onAppend } = await collection([first, first]);
    expect(find('a-alert')[0].props.message).toContain('批次重复');
    api.getRequest.mockResolvedValueOnce({ data: [{ ...first, eventMark: undefined }] });
    await submit();
    await settle();
    expect(table().dataSource).toEqual([]);
    api.getRequest.mockResolvedValueOnce({ data: [first] });
    await submit();
    await settle();
    expect(content(root)).not.toContain('0.0000000001');
    await check(first.value);
    api.current = false;
    await click(root, '带入所选（1）');
    expect(onAppend).not.toHaveBeenCalled();
  });
});

describe('选批快填与跨单核对', () => {
  it('空选点击不会改量或勾选，筛选隐藏的已选行不会被快填，确认前查看完整清单', async () => {
    const { root, find, button, selection, check, filter, onAppend } = await lots([first, second, third]);
    const fill = '按账面带入实盘数';
    expect(button(fill)?.disabled).toBe(true);
    button(fill)!.onClick();
    await settle();
    expect(selection().selectedRowKeys).toEqual([]);
    expect(find('quantity').map((item) => item.props.value)).toEqual([undefined, undefined, undefined]);
    await check(first.value, second.value);
    const confirm = button('带入所选（2）')!;
    await filter('lotName', 'P-02');
    await click(root, fill);
    expect(find('quantity')[0].props.value).toBe('0');
    confirm.onClick();
    expect(onAppend).not.toHaveBeenCalled();
    await click(root, '核对全部已选（2）');
    expect(find('quantity').map((item) => item.props.value)).toEqual([undefined, '0']);
    await click(root, fill);
    await click(root, '带入所选（2）');
    expect(onAppend.mock.calls[0][0]).toMatchObject([{ value: first.value, take: '0.0000000001' }, { value: second.value, take: '0' }]);
  });

  it('配货只分配当前勾选空白行，隐藏手填量仍占用销售额度，隐藏空白行不参与', async () => {
    const rows = [first, second, third].map((row) => ({ ...row, materialId: undefined, styleId: '21', styleName: '皮衣', skuId: '18' }));
    const { root, find, check, filter, onAppend } = await lots(rows, { kind: 'allocate', skuId: '18', quota: '2.3000000001' });
    find('quantity')[0].props['onUpdate:value']('1.2');
    await check(first.value, second.value, third.value);
    await filter('lotName', 'P-03');
    await click(root, '按剩余可配量带入');
    await click(root, '核对全部已选（3）');
    await click(root, '带入所选（3）');
    expect(onAppend.mock.calls[0][0]).toMatchObject([{ take: '1.2' }, { take: undefined }, { take: '1.1000000001' }]);
  });

  it('跨配货单勾选保留原有顺序，重查只更新命中行，确认清单可以移除一单', async () => {
    const a = { ...first, materialId: undefined, styleId: '21', sourceLineName: 'PH-01#1', lotId: '37' };
    const b = { ...second, materialId: undefined, styleId: '21', sourceLineName: 'PH-02#3', lotId: '38' };
    const { root, find, check, onAppend, table } = await lots([a], { kind: 'sale', sourceLine: true, partyId: '9' });
    const search = find('a-input-search')[0].props.onSearch;
    await check(a.value);
    api.getRequest.mockResolvedValueOnce({ data: [b] });
    search('PH-02#3');
    await settle();
    expect(table().dataSource).toHaveLength(1);
    await click(root, '按可出库量带入');
    await click(root, '核对全部已选（2）');
    expect(table().dataSource).toMatchObject([{ value: a.value, take: undefined }, { value: b.value, take: b.available }]);
    await check(b.value);
    await click(root, '带入所选（1）');
    expect(onAppend.mock.calls[0][0]).toMatchObject([{ value: b.value, take: b.available }]);
  });
});

describe('库存候选只读引用', () => {
  function references(...sources: string[]) {
    sources.forEach(source => api.sources.add(source));
    api.getRequest.mockImplementation(async (url: string, params: { ids?: string }) => ({
      data: {
        columns: [{ code: 'ext_9', label: '归属' }],
        rows: (params.ids?.split(',') ?? []).map(id => ({ id, values: { ext_9: url.split('/')[3] + '-' + id } })),
      },
    }));
    return () => api.getRequest.mock.calls.filter(([url]) => String(url).endsWith('/references'));
  }

  it('建盘按当前页实际物料类别批读，重复料号去重，未知类别不串档，带入不含只读值', async () => {
    const reads = references('materialItem', 'materialAccessory', 'basicLocation');
    const page = Array.from({ length: PAGE_SIZE }, (_, index) => ({
      ...first, value: String(index + 1), materialType: index === 1 ? 'accessory' : index === 2 ? undefined : 'fabric',
      materialId: index === 2 ? '998' : '77',
    }));
    const { root, check, find, onAppend } = await collection([...page, { ...second, materialType: 'fabric', materialId: '99' }]);
    await settle();
    expect(reads()).toHaveLength(3);
    for (const source of ['materialItem', 'materialAccessory']) {
      expect(reads()).toContainEqual(['/admin/pageFields/' + source + '/references', { ids: '77', view: 'list' }]);
      expect(content(root)).toContain(source + '-77');
    }
    expect(content(root)).toContain('basicLocation-73');
    const linked = find('header').filter(item => String(item.props.field).startsWith('reference.'));
    expect(linked).toHaveLength(3);
    expect(linked.every(item => item.props.resizeOnly)).toBe(true);
    expect(content(root)).not.toContain('-998');
    await check('1');
    find('a-pagination')[0].props.onChange(2, PAGE_SIZE);
    await settle();
    expect(content(root)).toContain('materialItem-99');
    expect(content(root)).not.toContain('materialItem-77');
    await click(root, '带入所选（1）');
    expect(onAppend).toHaveBeenCalledWith([page[0]]);
  });

  it('未授权货位或辅料维度时只取面料，不以批次或名称猜测缺失的关联', async () => {
    const reads = references('materialItem', 'materialAccessory', 'basicLocation');
    api.denied.add('stockCount.binId');
    api.denied.add('stock:count:accessory');
    const { root } = await lots([
      { ...first, materialType: 'fabric' },
      { ...second, materialId: '88', materialType: 'accessory' },
      { ...third, materialId: undefined, materialType: 'fabric' },
    ]);
    await settle();
    expect(reads()).toEqual([['/admin/pageFields/materialItem/references', { ids: '77', view: 'list' }]]);
    expect(content(root)).toContain('materialItem-77');
  });

  it('配货行使用原单和制单头键，不使用候选行号和制单行号，报工候选使用实际报工键', async () => {
    const reads = references('stockAllocate', 'mpsOrder', 'supplyProgress');
    const row = {
      value: '998', label: '原配货单', sourceDocumentId: '123', sourceLineName: 'PH001#12',
      mpsLineId: '99', mpsId: '321', mpsLineName: '制单', styleId: '98', styleName: '外套', available: '2',
    };
    const sale = await lots([row, { ...row, value: '999', sourceDocumentId: undefined, mpsId: undefined }],
      { kind: 'sale', sourceLine: true, partyId: '88' });
    await settle();
    expect(reads()).toHaveLength(2);
    expect(content(sale.root)).toContain('stockAllocate-123');
    expect(content(sale.root)).toContain('mpsOrder-321');
    const self = await lots([{ value: '1234', label: '报工单', styleId: '98', styleName: '外套', available: '2' }], { kind: 'selfin' });
    await settle();
    expect(reads()).toHaveLength(3);
    expect(content(self.root)).toContain('supplyProgress-1234');
  });

  it('卷标预览仅挂接可见的面料主键，纸面对象不含主键、明细或动态值', () => {
    const current = { id: '61', version: 2, status: 'POSTED' };
    const line = { barcode: '000001', materialId: '71', materialType: 'fabric', materialName: '色布', rowExtensions: {} };
    const detail = { ...current, lines: [line, { ...line, barcode: '000002', materialType: 'accessory' }] };
    expect(previewLabels(detail, current).map(card => card.materialId)).toEqual(['71', undefined]);
    expect(rollLabels(detail, current)[0]).toEqual({ code: '000001', material: '色布', description: '', quantity: '' });
    api.denied.add('stockRoll.materialId');
    expect(previewLabels(detail, current).every(card => !card.materialId)).toBe(true);
  });
});
