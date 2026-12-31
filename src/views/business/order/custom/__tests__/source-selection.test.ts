import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));

const api = vi.hoisted(() => ({
  transition: vi.fn(), confirm: vi.fn(), detail: vi.fn(), sales: vi.fn(), page: vi.fn(), save: vi.fn(), load: vi.fn(), reset: vi.fn(), restore: vi.fn(), reload: vi.fn(), preview: vi.fn(), cooperation: vi.fn(), denied: new Set<string>(),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: api.reset, captureScroll: () => api.restore });
      return () => h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: vi.fn() }) ?? [])]);
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('number') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/business/archive-browse-field.vue', () => ({
  default: defineComponent({ setup(_, { attrs, slots }) { return () => h('archive', attrs, slots.default?.({ browsing: false })); } }),
}));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('factory') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/business/cooperation/form.vue', () => ({
  default: defineComponent({ setup(_, { expose }) { expose({ open: api.cooperation }); return () => h('cooperation'); } }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    ready: ref(true), problem: ref(''), dirty: ref(false), design: { values: ref({}), shown: () => true },
    load: api.load, validate: () => true, attach: (value: object) => value,
  }),
}));
vi.mock('/@/views/business/sales/order/access', () => ({
  customerParams: {}, skuParams: {}, useSalesAccess: () => ({ view: (field: string) => !api.denied.has('sale.' + field), can: () => true }), numberIssue: () => '',
}));
vi.mock('/@/api/business/order/order-api', () => ({ previewProductionTransfer: api.preview }));
vi.mock('/@/api/business/order/custom/custom-api', () => ({ customApi: { detail: api.detail, save: api.save, transition: api.transition } }));
vi.mock('/@/api/business/sales/order/order-api', () => ({ salesApi: { detail: api.sales, page: api.page } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: (error: { code?: number }) => error }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, hasPermission: (key: string) => !api.denied.has(key),
    canEditField: () => true, canViewField: (_resource: string, field: string) => !api.denied.has(field),
  }),
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() },
  Modal: { confirm: api.confirm },
}));
const TestTable = defineComponent({
  setup: (_, { attrs, slots }) => () => {
    const columns = attrs.columns as {dataIndex: string}[];
    return h('table', attrs, [
      ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
      ...(attrs.dataSource as object[]).map((record) => h('tr', columns.map((column) =>
        h('td', slots.bodyCell?.({ column, record, text: Reflect.get(record, column.dataIndex) }))))),
    ]);
  },
});
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

const ids = ['9007199254740992', '9007199254740993'];
const lines = ids.map((id, n) => ({ id, lineClosed: 'false', skuId: '20', skuLabel: '蓝色中码', quantity: '2', po: 'PO' + n }));
const sale = { id: '11', version: 2, number: 'SO11', customerId: '30', dueDate: '2026-12-31', status: 'APPROVED', lines };
const production = { id: '7', version: 4, orderNo: 'MO7', status: 'APPROVED', lines: ids.map((id) => ({ id, itemId: '20' })) };
const produced = {
  id: '500', kind: 'NOTICE', version: 3, status: 'PRODUCED',
  lines: ids.map((id, index) => ({ id, productionId: '7', productionNo: 'MO7', productionVersion: 4, productionLineId: id, skuLabel: index ? '蓝色' : '红色' })),
};
const technicalData = [
  {
    itemCode: '款甲', version: 3,
    measurements: [{ position: '胸围', sizeCode: '001', length: '10.00' }, { position: '胸围', sizeCode: '001', length: '2.000', tolerance: '0' }],
    crafts: [{ position: '袖口', instruction: '双线加固' }], operations: [], attachmentFiles: [{fileName: '款甲纸样'}],
  },
  {
    itemCode: '款乙', version: 12, measurements: [{ position: '腰围', sizeCode: '002', length: '21.0' }],
    crafts: [], operations: [{ name: '刺绣', quantity: '1.0005', remark: '花纹居中' }], attachmentFiles: [],
  },
];
async function mount(mode: 'CUSTOM' | 'NOTICE' | 'PRODUCED' = 'NOTICE', denied: string[] = [], document: object = produced) {
  const root = node('root');
  api.denied.clear();
  denied.forEach((key) => api.denied.add(key));
  api.detail.mockResolvedValue({ data: { ...document, technicalData } });
  api.sales.mockResolvedValue({ data: sale });
  api.page.mockResolvedValue({ data: { list: [sale], total: 40 } });
  api.preview.mockResolvedValue({ data: production });
  api.save.mockResolvedValue({ data: '500' });
  const app = renderer.createApp(Form, { onReloadList: api.reload });
  app.component('a-table', TestTable);
  for (const tag of ['alert', 'tag', 'button', 'space', 'form', 'form-item', 'date-picker', 'textarea', 'tabs', 'tab-pane', 'select', 'typography-text', 'empty',
    'list', 'list-item', 'list-item-meta', 'input', 'input-search', 'pagination', 'modal', 'spin'])
    app.component('a-' + tag, container(tag));
  const instance = app.mount(root) as unknown as { showModal: (id?: string, kind?: string) => Promise<void> };
  unmount = () => app.unmount();
  await instance.showModal(mode === 'PRODUCED' ? '500' : undefined, mode);
  await settle();
  const find = (kind: string, index = 0) => all(root).filter((item) => item.type === kind)[index].props;
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const selection = () => find('table', 1)['row-selection'];
  return { root, find, header, selection };
}

describe('定制与生产通知明细', () => {
  it('通知新增后重读已占用的销售来源和动态字段，留在技术资料页签，二次保存只携带已持久化的行键', async () => {
    const doc = {
      ...produced, status: 'DRAFT', salesId: sale.id, salesNumber: sale.number, customerId: sale.customerId, dueDate: sale.dueDate,
      extensions: { ext_1: ['蓝色'] }, lines: [{ id: '781', salesLineId: ids[0], skuId: '20', quantity: '2', skuLabel: 'M' }],
    };
    const { root, find, selection } = await mount('NOTICE', [], doc);
    await click(root, '引入销售明细');
    await find('select').onChange('11');
    await settle();
    selection().onChange([ids[0]]);
    await settle();
    find('modal').onOk();
    await settle();
    api.sales.mockResolvedValueOnce({ data: { ...sale, version: 6 } });
    await click(root, '保存草稿');
    expect(api.detail).toHaveBeenCalledWith('500');
    expect(api.load).toHaveBeenLastCalledWith('500', 3, false, expect.objectContaining({ extensions: doc.extensions }), true);
    expect(find('panel')).toMatchObject({ open: true, dirty: false, draft: { id: '500', version: 3, salesVersion: 6 } });
    expect(find('panel').draft.lines).toEqual(doc.lines);
    expect(api.reset).toHaveBeenCalledOnce();
    expect(api.restore).toHaveBeenCalledOnce();
    expect(api.reload).toHaveBeenCalledOnce();
    find('tabs')['onUpdate:activeKey']('technical');
    await settle();
    find('form').model.remark = '新版要求';
    await settle();
    api.detail.mockResolvedValueOnce({ data: { ...doc, technicalData, version: 5, remark: '新版要求' } });
    await click(root, '保存草稿');
    expect(api.save).toHaveBeenLastCalledWith(expect.objectContaining({
      id: '500', version: 3, remark: '新版要求', salesVersion: 6, lines: [{ id: '781', lineRemark: '' }],
    }));
    expect(find('panel')).toMatchObject({ open: true, dirty: false, draft: { version: 5 } });
    expect(find('tabs').activeKey ?? find('tabs')['active-key']).toBe('technical');
    expect(api.reset).toHaveBeenCalledTimes(2);
  });
  it('定制单保存后已无修改权时只读回显，原回调也不能重复新增', async () => {
    const { root, find } = await mount('CUSTOM', ['order:custom:update']);
    const doc = { kind: 'CUSTOM', customerId: '30', dueDate: sale.dueDate, lines: [{ skuId: '20', quantity: '2' }] };
    Object.assign(find('form').model, doc);
    await settle();
    const save = find('panel')['save-changes'];
    api.detail.mockResolvedValueOnce({ data: { ...doc, id: '500', status: 'DRAFT', version: 0, lines: [{ ...doc.lines[0], id: '123' }] } });
    await click(root, '保存草稿');
    expect(find('panel')).toMatchObject({ open: true, dirty: false, draft: { id: '500', version: 0 } });
    expect(find('panel')['save-changes']).toBeUndefined();
    await save();
    expect(api.save).toHaveBeenCalledOnce();
  });
  it('定制单写入成功但详情未返回有效主键时留窗并锁定，不能重发', async () => {
    const { root, find } = await mount('CUSTOM');
    Object.assign(find('form').model, { customerId: '30', dueDate: sale.dueDate, lines: [{ skuId: '20', quantity: '2' }] });
    await settle();
    const save = find('panel')['save-changes'];
    api.detail.mockRejectedValueOnce({ response: { status: 403 } });
    await click(root, '保存草稿');
    expect(find('panel')).toMatchObject({ open: true, dirty: false });
    expect(find('alert').message).toContain('已保存');
    expect(find('panel')['save-changes']).toBeUndefined();
    await save();
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.reload).toHaveBeenCalledOnce();
  });
  it('重开来源固定显示销售单号，不显示主键，件数按精度展示，同款同色按销售行 PO 区分', async () => {
    const { root, find, selection, header } = await mount();
    const order = {
      ...sale, id: '2138130485476327425', number: 'SO2612301230067554',
      lines: lines.map((line, index) => ({ ...line, quantity: index ? '1.00000000' : '3.00000000' })),
    };
    api.sales.mockResolvedValue({ data: order });
    api.page.mockResolvedValue({ data: { list: [order], total: 1 } });
    await click(root, '引入销售明细');
    expect(find('select').options).toEqual([{label: order.number, value: order.id}]);
    await find('select').onChange(order.id);
    await settle();
    const tableText = (at: number) => content(all(root).filter((item) => item.type === 'table')[at]);
    expect(tableText(1)).toContain('PO03');
    expect(tableText(1)).not.toContain('.00000000');
    selection().onChange([ids[0]]);
    await settle();
    find('modal').onOk();
    await settle();
    expect(tableText(0)).toContain('PO03');
    await click(root, '引入销售明细');
    const dialog = all(root).find((item) => item.type === 'modal')!;
    expect(content(dialog)).toContain(order.number);
    expect(content(dialog)).not.toContain(order.id);
    expect(all(dialog).some((item) => item.type === 'select' || item.type === 'input-search')).toBe(false);
    expect(find('table', 1).dataSource).toEqual([expect.objectContaining({ id: ids[1] })]);
    selection().onChange([ids[1]]);
    await settle();
    find('modal').onOk();
    await settle();
    header('salesPo').onFilter('PO1');
    await settle();
    expect(find('table').dataSource).toEqual([expect.objectContaining({ salesLineId: ids[1] })]);
    expect(tableText(0)).not.toContain('PO0');
    expect(tableText(0)).toContain('PO11');
    await click(root, '保存草稿');
    expect(api.save.mock.calls[0][0].lines).toEqual(ids.map((salesLineId) => ({ salesLineId, lineRemark: '' })));
  });
  it('销售 PO 无权查看时来源与草稿均无值和列，仍能按原有权限引入', async () => {
    const { root, find, selection } = await mount('NOTICE', ['sale.po']);
    await click(root, '引入销售明细');
    await find('select').onChange('11');
    await settle();
    expect(find('table', 1).dataSource[0]).not.toHaveProperty('po');
    expect(content(root)).not.toContain('PO0');
    selection().onChange(ids);
    await settle();
    find('modal').onOk();
    await settle();
    expect(find('table').dataSource).toHaveLength(2);
    expect(content(root)).not.toContain('PO0');
    expect(all(root).some((item) => item.type === 'header' && ['po', 'salesPo'].includes(item.props.field))).toBe(false);
  });
  it.each(['DRAFT', 'PRODUCED'])('已保存的 %s 通知重开后，按行主键而非顺序或规格映射 PO，不触发变更', async (status) => {
    const { root, find } = await mount('PRODUCED', [], {
      ...produced, status, salesId: sale.id, salesNumber: sale.number,
      lines: ids.slice().reverse().map((salesLineId, n) => ({ id: '20' + n, salesLineId, skuId: '20', skuLabel: '蓝色中码', quantity: '2' })),
    });
    expect(api.sales).toHaveBeenCalledTimes(1);
    expect(content(root).indexOf('PO1')).toBeGreaterThan(-1);
    expect(content(root).indexOf('PO1')).toBeLessThan(content(root).indexOf('PO0'));
    expect(find('panel').dirty).toBe(false);
    expect(find('panel').draft.lines[0]).not.toHaveProperty('salesPo');
  });
  it.each(['sale.po', 'sale.lines', 'salesLineId', 'salesId'])('只读通知缺少 %s 权限时不另查销售详情', async (permission) => {
    const { root } = await mount('PRODUCED', [permission], { ...produced, salesId: sale.id, salesNumber: sale.number });
    expect(api.sales).not.toHaveBeenCalled();
    expect(all(root).some((item) => item.type === 'header' && item.props.field === 'salesPo')).toBe(false);
  });
  it('可编辑款色码选择框和候选保留完整款色、尺码与条码，无需更改表单值', async () => {
    const { find } = await mount('CUSTOM');
    const label = 'DEMO-O16-K01 · DEMO · 春山工装夹克 · 藏青 · M · DEMO-O16-SKU-M';
    const line = find('form').model.lines[0];
    line.skuId = '20';
    line.skuLabel = label;
    await settle();
    const select = find('reference', 1);
    expect(select['historical-labels']).toEqual({ '20': label });
    expect(select.class).toContain('custom-sku');
    expect(select['popup-class-name']).toBe('custom-order-sku-options');
    expect(select.virtual).toBe(false);
  });
  it('销售明细按来源键筛选和带入，隐藏的同规格另一 PO 不占用，清除查询不重新勾选', async () => {
    const { root, find, header, selection } = await mount();
    await click(root, '引入销售明细');
    await find('select').onChange('11');
    await settle();
    selection().onChange(ids);
    header('po').onFilter('PO1');
    await settle();
    selection().onChange(ids);
    await settle();
    await click(root, '清除筛选与排序');
    expect(selection().selectedRowKeys).toEqual([ids[1]]);
    expect(find('modal')['ok-text']).toBe('引入选中行（1）');
    find('modal').onOk();
    await settle();
    expect(find('table').dataSource).toEqual([expect.objectContaining({ salesLineId: ids[1] })]);
    await click(root, '保存草稿');
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ salesId: '11', lines: [expect.objectContaining({ salesLineId: ids[1] })] }));
  });
  it('翻页沿用已查关键词，销售单迟到响应不覆盖重开窗口', async () => {
    const { root, find } = await mount();
    await click(root, '引入销售明细');
    const search = find('input-search');
    search['onUpdate:value']('SO');
    await search.onSearch();
    await settle();
    search['onUpdate:value']('未应用');
    await find('pagination').onChange(2, 10);
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'SO', pageNum: 2 }));
    let finish!: (value: object) => void;
    api.sales.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = find('select').onChange('11');
    find('modal').onCancel();
    await settle();
    await click(root, '引入销售明细');
    finish({ data: sale });
    await pending;
    await settle();
    expect(find('table', 1).dataSource).toEqual([]);
    expect(find('modal')['ok-button-props'].disabled).toBe(true);
  });
  it('销售单明细响应主键不一致时不能更新单头', async () => {
    const { root, find, selection } = await mount();
    await click(root, '引入销售明细');
    api.sales.mockResolvedValueOnce({ data: { ...sale, id: '12' } });
    await find('select').onChange('11');
    await settle();
    selection().onChange(ids);
    find('modal').onOk();
    await settle();
    expect(find('table').dataSource).toEqual([]);
    expect(find('modal').open).toBe(true);
    expect(find('panel').draft.salesId).toBeUndefined();
  });
  it('按款色码名称筛选，新增行可见，校验失败也能恢复被隐藏的原行', async () => {
    const { root, find, header } = await mount('CUSTOM');
    const draft = find('form').model;
    draft.lines[0].skuId = '101';
    draft.lines[0].skuLabel = '蓝色中码';
    draft.lines[0].quantity = '2';
    draft.customerId = '30';
    draft.dueDate = '2026-12-31';
    header('skuId').onFilter('蓝色');
    await settle();
    expect(find('table').dataSource).toHaveLength(1);
    await click(root, '添加明细');
    expect(find('table').dataSource).toHaveLength(2);
    header('skuId').onFilter('蓝色');
    await settle();
    expect(find('table').dataSource).toHaveLength(1);
    await click(root, '保存草稿');
    expect(find('table').dataSource).toHaveLength(2);
    expect(api.save).not.toHaveBeenCalled();
  });
  it('转外协入口独立于单号列，一张生产单未完整显示时不能静默带入隐藏行', async () => {
    const { root, find, header } = await mount('PRODUCED');
    const transfer = () => all(root).find((item) => item.type === 'button' && content(item).trim() === '整单转外协')!.props;
    expect(transfer().disabled).toBe(false);
    expect(content(root)).toContain('MO7（2 行）');
    header('skuId').onFilter('蓝色');
    await settle();
    expect(find('table').dataSource).toHaveLength(1);
    expect(transfer().disabled).toBe(true);
    await transfer().onClick();
    expect(api.preview).not.toHaveBeenCalled();
    await click(root, '清除筛选与排序');
    await click(root, '整单转外协');
    expect(api.cooperation).toHaveBeenCalledWith(expect.objectContaining({ production: expect.objectContaining({ lines: ids, number: 'MO7' }) }));
  });
  it('同一通知对应多张生产单时须选生产单，完整可见的组可独立转出，不带其他组', async () => {
    const second = { ...produced.lines[1], productionId: '8', productionNo: 'MO8' };
    const { root, find, header } = await mount('PRODUCED', [], { ...produced, lines: [produced.lines[0], second] });
    const transfer = () => all(root).find((item) => item.type === 'button' && content(item).trim() === '整单转外协')!.props;
    expect(transfer().disabled).toBe(true);
    header('skuId').onFilter('蓝色');
    await settle();
    expect(find('select').options).toEqual([
      expect.objectContaining({ value: '7', disabled: true }),
      expect.objectContaining({ value: '8', disabled: false }),
    ]);
    find('select')['onUpdate:value']('8');
    await settle();
    api.preview.mockResolvedValueOnce({ data: { ...production, id: '8', orderNo: 'MO8', lines: [production.lines[1]] } });
    await click(root, '整单转外协');
    expect(api.preview).toHaveBeenCalledWith('8', 4, 'cooperation');
    expect(api.cooperation).toHaveBeenCalledWith(expect.objectContaining({ production: expect.objectContaining({ lines: [ids[1]], number: 'MO8' }) }));
  });
  it('转外协预览返回前筛掉部分行或生产单版本变化时取消转出', async () => {
    const { root, header } = await mount('PRODUCED');
    let finish!: (value: object) => void;
    api.preview.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const preview = click(root, '整单转外协');
    header('skuId').onFilter('红色');
    await settle();
    finish({ data: production });
    await preview;
    expect(api.cooperation).not.toHaveBeenCalled();
    await click(root, '清除筛选与排序');
    api.preview.mockResolvedValueOnce({ data: { ...production, version: 5 } });
    await click(root, '整单转外协');
    expect(api.cooperation).not.toHaveBeenCalled();
  });
  it('无生产单字段权限时不渲染外协操作和生产单号', async () => {
    const { root } = await mount('PRODUCED', ['productionId']);
    expect(content(root)).not.toContain('整单转外协');
    expect(content(root)).not.toContain('MO7');
  });
});

describe('生产通知按厂分外协草稿', () => {
  const lines = ['7', '8', '9', '10'].map((productionId, index) => ({
    id: String(index + 90), productionId, productionNo: 'MO' + productionId, productionVersion: 4, productionLineId: String(index + 100),
    skuLabel: index === 0 ? '红色' : '蓝色', productionFactoryId: index < 2 ? '16' : '17', productionFactoryName: '同名厂',
  }));
  const notice = { ...produced, lines };
  const target = (index: number) => ({ data: { id: lines[index].productionId, status: 'APPROVED', version: 4,
    orderNo: lines[index].productionNo, lines: [{ id: lines[index].productionLineId, itemId: '20' }] } });
  it('同名工厂按主键区分，预览只使用已选来源，切换加工厂清空旧选择', async () => {
    const { root, find } = await mount('PRODUCED', [], notice);
    expect(find('select').options.map((row: { value: string }) => row.value)).toEqual(['16', '17']);
    find('select')['onUpdate:value']('16');
    await settle();
    expect(find('select', 1).options.map((row: { value: string }) => row.value)).toEqual(['7', '8']);
    find('select', 1)['onUpdate:value'](['7', '8']);
    await settle();
    find('select')['onUpdate:value']('17');
    await settle();
    expect(find('select', 1).value).toEqual([]);
    find('select', 1)['onUpdate:value'](['10', '9']);
    await settle();
    api.preview.mockResolvedValueOnce(target(2)).mockResolvedValueOnce(target(3));
    await click(root, '同厂分单（2 张）');
    expect(api.preview.mock.calls).toEqual([['9', 4, 'cooperation'], ['10', 4, 'cooperation']]);
    expect(api.cooperation).toHaveBeenCalledWith({ productionBatch: {
      id: '500', version: 3, factoryId: '17', factoryName: '同名厂',
      orders: [expect.objectContaining({ id: '9', factoryId: '17', lines: ['102'] }),
        expect.objectContaining({ id: '10', factoryId: '17', lines: ['103'] })],
    } });
  });
  it('待转组中某张被筛掉时停止本批预览，清除筛选后不复用旧选择', async () => {
    const { root, find, header } = await mount('PRODUCED', [], notice);
    find('select')['onUpdate:value']('16');
    await settle();
    find('select', 1)['onUpdate:value'](['7', '8']);
    await settle();
    let finish!: (value: object) => void;
    api.preview.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const work = click(root, '同厂分单（2 张）');
    await settle();
    header('skuId').onFilter('蓝色');
    await settle();
    finish(target(0));
    await work;
    expect(api.cooperation).not.toHaveBeenCalled();
    expect(api.preview).toHaveBeenCalledOnce();
    await click(root, '清除筛选与排序');
    expect(find('select', 1).value).toEqual([]);
  });
  it('加工厂字段失权时保留原逐单外协入口，不显示同厂操作', async () => {
    const { root } = await mount('PRODUCED', ['factoryId'], notice);
    expect(content(root)).not.toContain('同厂分单');
    expect(content(root)).toContain('整单转外协');
  });
});

describe('生产通知分组转产', () => {
  const draft = {
    ...produced, status: 'FINANCED', productionGroups: true, salesId: sale.id, salesNumber: sale.number, salesVersion: 2,
    lines: ids.map((id, i) => ({ id, salesLineId: id, itemId: String(90 + i), itemCode: 'ST-' + i,
      skuId: '20', skuLabel: i ? '蓝色' : '红色', quantity: '2' })),
  };
  const partial = { ...draft, version: 4, status: 'PART_PRODUCED', salesVersion: 3,
    lines: [{ ...draft.lines[0], productionId: '600', productionNo: 'MO600', targetVersion: 0, reversible: true }, draft.lines[1]] };
  it('按款选择后明确带入厂和周期，确认一次并重开原通知，撤销只传同一生产单的行和版本', async () => {
    const { root, find } = await mount('PRODUCED', [], draft);
    find('select').onChange('90');
    find('archive').onChoose({ id: '40', name: '厂甲' });
    find('reference')['onUpdate:value']('50');
    await settle();
    await click(root, '选中 1 行按款转生产');
    expect(api.confirm).toHaveBeenCalledOnce();
    api.detail.mockResolvedValueOnce({ data: partial });
    api.transition.mockResolvedValue({ data: draft.id });
    await api.confirm.mock.lastCall?.[0].onOk();
    await settle();
    expect(api.transition).toHaveBeenCalledTimes(1);
    expect(api.transition).toHaveBeenCalledWith('produce', expect.objectContaining({ version: 3 }), {
      rows: [{ id: ids[0] }], salesVersion: 2, factoryId: '40', periodId: '50',
    });
    expect(find('panel').draft).toMatchObject({ id: draft.id, status: 'PART_PRODUCED' });
    expect(find('factory').value).toBeUndefined();
    expect(find('reference').value).toBeUndefined();
    find('select', 1)['onUpdate:value']('600');
    await settle();
    await click(root, '撤销该组转产');
    api.detail.mockResolvedValueOnce({ data: { ...draft, version: 5, salesVersion: 4 } });
    await api.confirm.mock.lastCall?.[0].onOk();
    await settle();
    expect(api.transition).toHaveBeenLastCalledWith('reverse', expect.objectContaining({ version: 4 }), {
      rows: [{ id: ids[0] }], salesVersion: 3, targetVersion: 0,
    });
    expect(find('panel').draft.status).toBe('FINANCED');
  });
  it('弹层确认前原行被筛掉时不提交，不因新筛选重新组单', async () => {
    const { root, find, header } = await mount('PRODUCED', [], draft);
    find('select').onChange('90');
    await settle();
    await click(root, '选中 1 行按款转生产');
    header('skuId').onFilter('蓝色');
    await settle();
    await api.confirm.mock.lastCall?.[0].onOk();
    expect(api.transition).not.toHaveBeenCalled();
  });
  it('撤销分组权限即隐藏操作，不能通过生产单号或行复原', async () => {
    const { root } = await mount('PRODUCED', ['productionId'], partial);
    expect(content(root)).not.toContain('按款转生产');
    expect(content(root)).not.toContain('撤销该组转产');
  });
});

describe('款号技术资料按款对照', () => {
  it('默认停靠能放下款号、版本与四组数量，计数单位不参与数值查排', async () => {
    const { root, find, header } = await mount('PRODUCED');
    find('tabs')['onUpdate:activeKey']('technical');
    await settle();
    const overview = find('table');
    expect(overview.columns.map((column: { title: string }) => column.title)).toEqual(['款号', '版本', '尺寸表', '工艺', '二次工艺', '附件']);
    // 1366 宽默认停靠内容区实测 735px，RecordTable 的 x 已含单选列，另保留边框和纵向滚动条。
    expect(overview.scroll.x + 20).toBeLessThanOrEqual(735);
    const first = all(root).find((item) => item.type === 'tr')!;
    expect(all(first).filter((item) => item.type === 'td').map(content)).toEqual(['款甲', '3', '2 行', '1 行', '0 行', '1 份']);
    header('version').onSort();
    await settle();
    expect(find('table').dataSource.map((row: { version: number }) => row.version)).toEqual([3, 12]);
    header('attachmentFiles').onFilter('0');
    await settle();
    expect(find('table').dataSource).toEqual([expect.objectContaining({ itemCode: '款乙', attachmentFiles: 0 })]);
    for (const group of ['measurements', 'crafts', 'operations']) {
      find('tabs', 1)['onUpdate:activeKey'](group);
      await settle();
      expect(find('table', 1).scroll.x + 20).toBeLessThanOrEqual(735);
    }
  });

  it('概览显示全部款号与各组实有行数，同尺码有独立的行键，切款后不带上款的筛选', async () => {
    const { root, find, header } = await mount('PRODUCED');
    find('tabs')['onUpdate:activeKey']('technical');
    await settle();
    const overview = find('table');
    expect(overview.dataSource).toEqual([
      expect.objectContaining({ itemCode: '款甲', measurements: 2, crafts: 1, operations: 0, attachmentFiles: 1 }),
      expect.objectContaining({ itemCode: '款乙', measurements: 1, crafts: 0, operations: 1, attachmentFiles: 0 }),
    ]);
    const rows = find('table', 1).dataSource;
    expect(rows).toEqual(technicalData[0].measurements);
    const key = find('table', 1)['row-key'];
    expect(key(rows[0])).not.toBe(key(rows[1]));
    header('length').onFilter('10');
    await settle();
    expect(find('table', 1).dataSource).toEqual([rows[0]]);
    overview['custom-row'](overview.dataSource[1], 1).onClick({ detail: 1 });
    await settle();
    expect(find('table', 1).dataSource).toEqual(technicalData[1].measurements);
    expect(content(root)).toContain('款乙 · 带入版本 12');
    find('tabs', 1)['onUpdate:activeKey']('operations');
    await settle();
    expect(content(root)).toContain('刺绣');
    expect(content(root)).toContain('1.0005');
    find('table')['row-selection'].onSelect(overview.dataSource[0]);
    await settle();
    expect(find('table', 1).dataSource).toEqual([]);
    expect(content(root)).not.toContain('刺绣');
    find('tabs', 1)['onUpdate:activeKey']('crafts');
    await settle();
    expect(content(root)).toContain('双线加固');
    expect(find('panel').dirty).toBe(false);
  });
  it('查排概览后只保留匹配款的下方资料和附件，筛空时没有旧款残影', async () => {
    const { root, find, header } = await mount('PRODUCED');
    find('tabs')['onUpdate:activeKey']('technical');
    await settle();
    find('tabs', 1)['onUpdate:activeKey']('attachmentFiles');
    await settle();
    expect(find('upload')['default-file-list']).toEqual(technicalData[0].attachmentFiles);
    header('itemCode').onFilter('乙');
    await settle();
    expect(find('table').dataSource).toHaveLength(1);
    expect(content(root)).toContain('款乙 · 带入版本 12');
    expect(all(root).some((item) => item.type === 'upload')).toBe(false);
    header('itemCode').onFilter('不存在');
    await settle();
    expect(content(root)).not.toContain('款乙');
    expect(content(root)).not.toContain('款甲');
    await click(root, '清除筛选与排序');
    expect(find('table').dataSource).toHaveLength(2);
    expect(content(root)).toContain('款甲 · 带入版本 3');
  });
  it('无可见组的数量、内容与文件预览都不下发到表格', async () => {
    const { root, find } = await mount('PRODUCED', ['support:file:query', 'measurements', 'crafts']);
    find('tabs')['onUpdate:activeKey']('technical');
    await settle();
    expect(find('table').columns.map((column: { dataIndex: string }) => column.dataIndex)).toEqual(['itemCode', 'version', 'operations']);
    expect(find('table').dataSource[0]).toEqual({ id: expect.any(String), itemCode: '款甲', version: 3, operations: 0 });
    expect(all(root).filter((item) => item.type === 'tab-pane').map((item) => item.props.tab)).not.toContain('尺寸表');
    expect(content(root)).not.toContain('胸围');
    find('tabs', 1)['onUpdate:activeKey']('attachmentFiles');
    await settle();
    expect(find('empty').description).toContain('文件查询权限');
    expect(all(root).some((item) => item.type === 'upload')).toBe(false);
  });
  it('没有款号来源字段权时隐藏整个款号技术资料页签', async () => {
    const { root } = await mount('PRODUCED', ['code']);
    expect(all(root).some((item) => item.props.tab === '款号技术资料')).toBe(false);
    expect(content(root)).not.toContain('款甲');
  });
});
