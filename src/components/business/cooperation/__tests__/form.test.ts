import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, container, content } from '/@/test-utils/renderer';
import {
  sourceChoices,
  sizeMatrix,
  fromSource,
  validQuantity,
  validConsumption,
  total,
  lineAmount,
  outputAmount,
} from '/@/components/business/cooperation/components/detail-lines';
import MaterialReceiptTrace from '/@/components/business/cooperation/components/MaterialReceiptTrace.vue';

import SizeMatrix from '/@/components/business/cooperation/components/size-matrix.vue';
import Form from '/@/components/business/cooperation/form.vue';
import { configs, type Kind } from '/@/api/business/cooperation/cooperation-api';

const permissionRevision = VueRuntime.ref(0);
const api = vi.hoisted(() => ({
  success: vi.fn(),
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  warning: vi.fn(),
  suggest: vi.fn(),
  confirm: vi.fn(),
  loadFields: vi.fn(),
  saved: vi.fn(),
  resetChanges: vi.fn(),
  restore: vi.fn(),
  current: true,
  denied: new Set<string>(),
  requiredLine: false,
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/api/business/basic/warehouse-rule/warehouse-rule-api', () => ({ recommendWarehouse: api.suggest }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: api.success }, Modal: { confirm: api.confirm } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() { return permissionRevision.value; },
    hasPermission: (permission: string) => !api.denied.has(permission),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: (resource: string) => ({
    design: {
      resource,
      schema: {},
      values: { value: {} },
      shown: () => true,
      reset: vi.fn(),
      queue: vi.fn(),
      actionConfig: () => undefined,
      rowFields: { value: api.requiredLine ? [{
        field: { anchor: 'rows.lines', code: 'lot', name: '领用批号', kind: 'TEXT', active: true, required: true },
        create: true, edit: true,
      }] : [] },
    },
    ready: { value: true },
    problem: { value: '' },
    dirty: { value: false },
    load: api.loadFields,
    validate: () => true,
    attach: (value: object) => value,
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () => {
        const columns = attrs.columns as { dimension?: string }[];
        const rows = (attrs.dataSource ?? attrs['data-source']) as object[];
        return h(
          'table',
          attrs,
          rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column })))
        );
      },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ captureScroll: () => api.restore, resetChanges: api.resetChanges });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: vi.fn() })] : []);
    },
  }),
}));
vi.mock('/@/components/business/cooperation/components/entry-field.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('field', attrs),
  }),
}));
vi.mock('/@/components/business/cooperation/components/ProcessingBomPicker.vue', () => ({
  default: defineComponent({ setup: (_, { attrs }) => () => h('processing-picker', attrs) }),
}));
vi.mock('/@/components/business/cooperation/components/price-template.vue', () => ({ default: container('price-picker') }));
vi.mock('/@/components/business/cooperation/components/source-picker.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('picker', attrs),
  }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('section', {}, slots.default?.()),
  }),
}));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: () => null, UpOutlined: () => null, ImportOutlined: () => null, PlusOutlined: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs }) =>
      () =>
        h('quantity', attrs),
  }),
}));
function renderVue(sfc: unknown, path: string) {
  const component = sfc as Record<string, unknown>;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL(path, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: filename });
    const rendered = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: filename,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', rendered.code)(VueRuntime);
  }
}
renderVue(Form, '../form.vue');
renderVue(MaterialReceiptTrace, '../components/MaterialReceiptTrace.vue');

renderVue(SizeMatrix, '../components/size-matrix.vue');
const cleanups: (() => void)[] = [];
function mount(kind: Kind) {
  const app = renderer.createApp(Form, { kind, onSaved: api.saved });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-spin',
    'a-modal',
    'a-upload',
    'PlusOutlined',
    'upload-outlined',
    'a-space',
    'a-tag',
    'a-alert',
    'a-tabs',
    'a-tab-pane',
    'a-dropdown',
    'a-menu',
    'a-menu-item',
    'a-form',
    'a-form-item',
    'a-input-number',
    'a-input-search',
    'a-select',
    'a-date-picker',
    'a-descriptions',
    'a-descriptions-item',
    'a-textarea',
  ]) {
    app.component(
      tag,
      defineComponent({
        setup:
          (_, { attrs, slots }) =>
          () =>
            h(tag, attrs, slots.default?.()),
      })
    );
  }
  const root = node('root');
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanups.push(() => app.unmount());
  const panel = () => all(root).find((el) => el.type === 'panel')!.props;
  return { editor, root, panel };
}
beforeEach(() => {
  api.current = true;
  api.denied.clear();
  api.requiredLine = false;
  vi.clearAllMocks();
});
afterEach(() => {
  cleanups.splice(0).forEach((unmount) => unmount());
});
const item = {
  value: '999999999999999901',
  label: '订单 · 第1行',
  available: '0.00000031',
  price: '12',
  po: '0010',
  styleId: '999999999999999902',
  styleName: '短袖',
};
describe('外协单据明细', () => {
  it.each(['material', 'fabricin', 'accessoryin'] as const)('%s 从已保存原单核对，不预载或借用外购收退', async (kind) => {
    const { editor, root } = mount(kind);
    const receipt = { id: '123', version: 3, number: 'MT-01', status: 'APPROVED',
      lines: [{ lineType: 'OUTPUT', materialId: '801', quantity: '2' }] };
    api.getRequest.mockResolvedValueOnce({ data: receipt });
    await editor.open({ id: receipt.id, readOnly: true });
    await settle();
    expect(content(root)).toContain('入库核对');
    expect(content(root)).not.toContain('收退核对');
    expect(api.getRequest.mock.calls.some(([url]) => String(url).includes('/material-receipt-trace'))).toBe(false);
  });

  it('未保存修改时隐藏入库核对，恢复原值后重新显示', async () => {
    const { editor, root, panel } = mount('fabricin');
    const receipt = { id: '123', version: 1, number: 'FI-01', status: 'DRAFT',
      lines: [{ lineType: 'OUTPUT', materialId: '801', quantity: '2' }] };
    api.getRequest.mockResolvedValueOnce({ data: receipt });
    await editor.open({ id: receipt.id });
    await settle();
    expect(content(root)).toContain('入库核对');
    panel().draft.lines[0].quantity = '3';
    await settle();
    expect(content(root)).not.toContain('入库核对');
    panel().draft.lines[0].quantity = '2';
    await settle();
    expect(content(root)).toContain('入库核对');
    expect(api.postRequest).not.toHaveBeenCalled();
  });

  it('已审加工单的空用料页不渲染孤立行号，返回单行产出后仍能查看明细', async () => {
    const { editor, root } = mount('process');
    api.getRequest.mockResolvedValueOnce({ data: { id: '123', status: 'APPROVED', lines: [{ lineType: 'OUTPUT', quantity: '2' }] } });
    await editor.open({ id: '123' });
    await settle();
    const switchTab = async (name: string) => {
      all(root).find((el) => el.type === 'a-tabs')!.props['onUpdate:activeKey'](name);
      await settle();
    };
    await switchTab('BOM');
    expect(all(root).some((el) => el.props.role === 'status' && el.text.includes('暂无用料明细'))).toBe(true);
    expect(all(root).some((el) => el.type === 'table')).toBe(false);
    await switchTab('OUTPUT');
    const table = all(root).find((el) => el.type === 'table')!;
    expect(table.props.scroll.y).toBeUndefined();
    expect(all(root).some((el) => el.props.field === 'quantity' && el.props.readonly)).toBe(true);
  });
  it('可录入的空用料页保留表头和添加入口，多行恢复独立表体滚动', async () => {
    const { editor, root } = mount('process');
    await editor.open();
    await settle();
    all(root).find((el) => el.type === 'a-tabs')!.props['onUpdate:activeKey']('BOM');
    await settle();
    const table = () => all(root).find((el) => el.type === 'table')!;
    expect(table().props.scroll.y).toBeUndefined();
    await click(root, '添加明细');
    await click(root, '添加明细');
    expect(table().props.scroll.y).toBeDefined();
  });
  it('加工单用料带入保留产出工价，提交不含物料标签和订单占用键', async () => {
    const { editor, root, panel } = mount('material');
    await editor.open();
    await settle();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('factoryId').onChange('16', { value: '16', label: '示例工厂' });
    field('dueDate').onChange('2099-12-31');
    await click(root, '添加明细');
    Object.assign(panel().draft.lines[0], { materialId: '20', quantity: '4', price: '3.5' });
    all(root).find((el) => el.type === 'a-tabs')!.props['onUpdate:activeKey']('BOM');
    await settle();
    await click(root, '带入订单 BOM');
    const incoming = { lineType: 'BOM', materialId: '900719925474099311', quantity: '8.00000001', spec: '150cm' };
    all(root).find((el) => el.type === 'processing-picker')!.props.onAppend([{ ...incoming, materialName: '涤棉' }]);
    await settle();
    expect(panel().draft.lines).toHaveLength(2);
    api.postRequest.mockResolvedValueOnce({ data: '987' });
    api.getRequest.mockResolvedValueOnce({ data: {
      id: '987', number: 'WL-01', version: 0, status: 'DRAFT',
      lines: [{ id: '89', lineType: 'OUTPUT', materialId: '20', quantity: '4', price: '3.5' }, { ...incoming, id: '90' }],
    } });
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0]?.[1].lines).toEqual([
      { lineType: 'OUTPUT', materialId: '20', quantity: '4', price: '3.5' },
      incoming,
    ]);
    expect(editor.visible).toBe(true);
    expect(panel().draft.lines[1].id).toBe('90');
    expect(all(root).find((el) => el.type === 'a-tabs')!.props.activeKey).toBe('BOM');
  });
  const line = {
    id: '1',
    styleId: item.styleId,
    styleName: '工装',
    po: '官方',
    color: '蓝',
    size: 'S',
    price: '12',
    lineType: 'OUTPUT',
    quantity: '1.00000001',
  };
  const sized = [line, { ...line, id: '2', price: '12.000000', size: 'L' }, { ...line, id: '3', quantity: '3' }];
  const order = { id: '123', date: '2026-12-28', dueDate: '2026-12-29', supplierId: '6', version: 0, status: 'DRAFT', lines: sized };
  it('横向配码仅合并同款同色、同 PO 和同价的不同尺码，重复同码保留原行', () => {
    const rows = [
      ...sized,
      { ...line, id: '4', styleId: '9' },
      { ...line, id: '5', po: '海外' },
      { ...line, id: '6', price: '20' },
      { ...line, id: '7', color: '白' },
      { ...line, id: '8', size: '' },
      { ...line, id: '9', lineType: 'BOM' },
    ];
    const grid = sizeMatrix(rows, (row) => row.id!);
    expect(grid.groups.map((group) => group.key)).toEqual(['1', '3', '4', '5', '6', '7']);
    expect(grid.groups[0].bySize.get('S')).toBe(line);
    expect(grid.groups[0].bySize.get('L')).toBe(sized[1]);
    expect(grid.groups[1].bySize.has('L')).toBe(false);
    expect(grid.groups[1].bySize.get('S')).toBe(sized[2]);
    expect(total(grid.groups[0].lines, 'quantity')).toBe('2.00000002');
    expect(total(grid.sizes.get('S')!, 'quantity')).toBe('8.00000005');
  });
  it('横向编辑第二个同码仅更新对应行，空格不创建明细，保存沿用原行键', async () => {
    const { editor, root, panel } = mount('buy');
    api.getRequest.mockResolvedValueOnce({ data: order });
    await editor.open({ id: '123' });
    await settle();
    all(root)
      .find((el) => el.type === 'a-tabs')!
      .props['onUpdate:activeKey']('matrix');
    await settle();
    const cells = all(root).filter((el) => el.type === 'quantity');
    expect(cells).toHaveLength(3);
    cells[2].props['onUpdate:value']('5.00000001');
    await settle();
    expect(panel().draft.lines[0].quantity).toBe('1.00000001');
    expect(panel().draft.lines[2].quantity).toBe('5.00000001');
    api.putRequest.mockResolvedValueOnce({ data: order.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...order, version: 1, lines: [sized[0], sized[1], { ...sized[2], quantity: '5.00000001' }] } });
    await click(root, '保存草稿');
    expect(api.putRequest.mock.calls[0][1].lines).toEqual([{ id: '1' }, { id: '2' }, { id: '3', quantity: '5.00000001' }]);
    expect(panel().dirty).toBe(false);
    expect(all(root).find((el) => el.type === 'a-tabs')!.props.activeKey).toBe('matrix');
  });
  it('未授价格或无尺码时不显示横向配码', async () => {
    const { editor, root } = mount('buy');
    api.denied.add('cooperationBuy.price');
    api.getRequest.mockResolvedValueOnce({ data: order });
    await editor.open({ id: '123' });
    await settle();
    expect(all(root).some((el) => el.props.tab === '横向配码')).toBe(false);
  });
  it('已审单能核对横向数量，禁止编辑', async () => {
    const { editor, root } = mount('buy');
    api.getRequest.mockResolvedValueOnce({ data: { ...order, status: 'APPROVED' } });
    await editor.open({ id: '123' });
    await settle();
    expect(all(root).some((el) => el.props.tab === '横向配码')).toBe(true);
    all(root)
      .find((el) => el.type === 'a-tabs')!
      .props['onUpdate:activeKey']('matrix');
    await settle();
    expect(all(root).some((el) => el.type === 'quantity')).toBe(false);
    expect(all(root).some((el) => el.type === 'table')).toBe(true);
  });
  it('逐行计算金额，缺少单价时不显示小计，用料不影响产出总计', () => {
    const source = { quantity: '0.00000001', price: '0.50' };
    expect(lineAmount(source)).toBe('0.00000001');
    expect(outputAmount([source, source, { lineType: 'BOM', price: '2', quantity: '19' }], '0.12')).toBe('0.12000002');
    expect(outputAmount([source, { quantity: '2' }])).toBeUndefined();
    expect(outputAmount([{ price: '0', quantity: '2' }])).toBe('0');
  });
  it('有库位权限时横向配码分库位，不把不同库位的尺码合并到同一行', () => {
    const rows = [
      { ...sized[0], binId: '921' },
      { ...sized[1], binId: '922' },
    ];
    expect(sizeMatrix(rows, (r) => r.id!, true).groups).toHaveLength(2);
    expect(sizeMatrix(rows, (r) => r.id!, false).groups).toHaveLength(1);
  });
  it('实耗和损耗共同占量，零实耗可单记损耗，微小量精确回冲', () => {
    expect(validConsumption('0', '0.00000031', item.available)).toBe(true);
    expect(validConsumption('0.0000001', '0.00000022', item.available)).toBe(false);
    expect(validConsumption('0', '0')).toBe(false);
    expect(validConsumption('-1', '12')).toBe(false);
    const old = { sourceLineId: item.value, quantity: '2', lossQuantity: '0.0000001' };
    const now = [{ ...old, lossQuantity: '0.00000012' }];
    expect(sourceChoices([item], now, 'sourceLineId', [old])[0].available).toBe('0.00000029');
    expect(total(now, 'quantity', 'lossQuantity')).toBe('2.00000012');
  });
  it.each(['consume', 'refund'] as const)('在外台账转 %s 重查领料来源及数量，原仓锁定，不提交批次或标签', async (kind) => {
    const { editor, panel, root } = mount(kind);
    const sourceId = '9007199254740993123';
    api.getRequest
      .mockResolvedValueOnce({ data: [{ value: sourceId, label: '原领料', sourceKind: 'fabricpick', warehouseId: '21', warehouseName: '面料仓' }] })
      .mockResolvedValueOnce({
        data: [
          { value: '8', label: '其他行', available: '4' },
          { value: '9', label: '领料第 2 行', stockId: '333', stockName: '批次 1', materialId: '55', available: '3' },
        ],
      });
    await editor.open({ sourceId, sourceName: '原领料', sourceLineId: '9' });
    await settle();
    expect(api.suggest).not.toHaveBeenCalled();
    expect(panel().draft.warehouseId).toBe('21');
    expect(all(root).find((el) => el.props.field === 'warehouseId')?.props.readonly).toBe(true);
    expect(panel().draft.lines).toHaveLength(1);
    expect(panel().draft.lines[0]).toMatchObject({ sourceLineId: '9', stockName: '批次 1', quantity: '3' });
    if (kind === 'consume') {
      panel().draft.lines[0].quantity = '0';
      await click(root, '保存草稿');
      expect(api.postRequest).not.toHaveBeenCalled();
      panel().draft.lines[0].lossQuantity = '0.00000001';
    }
    await click(root, '保存草稿');
    const posted = api.postRequest.mock.calls[0][1];
    expect(posted.lines).toEqual([
      {
        sourceLineId: '9',
        lineType: 'OUTPUT',
        materialId: '55',
        ...(kind === 'consume' ? { quantity: '0', lossQuantity: '0.00000001' } : { quantity: '3' }),
      },
    ]);
  });
  it('在外台账只读回查原单时不提供过账或冲销操作', async () => {
    const { editor, panel, root } = mount('fabricpick');
    api.getRequest.mockResolvedValueOnce({ data: { ...order, status: 'POSTED' } });
    await editor.open({ id: order.id, readOnly: true });
    await settle();
    expect(panel().open).toBe(true);
    expect(all(root).some((el) => el.props['data-design-key'] === 'reverse')).toBe(false);
  });
  it.each(['buyin', 'processin', 'settle', 'fabricpick', 'accessorypick', 'fabricissue', 'accessoryissue', 'fabricin', 'accessoryin'] as const)(
    '%s 转单时原单已失效或只剩同名其他单据，不展示草稿或空选单',
    async (kind) => {
      const { editor, root } = mount(kind);
      api.getRequest.mockResolvedValueOnce({ data: [{ value: '301', label: '上游' }] });
      await editor.open({ sourceId: '300', sourceName: '上游' });
      await settle();
      expect(api.getRequest).toHaveBeenCalledWith('/admin/cooperation/' + kind + '/options/sourceId', expect.objectContaining({ keyword: '上游' }));
      expect(editor.visible).toBe(false);
      expect(all(root).some((el) => el.type === 'picker')).toBe(false);
      expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('来源单据不可用'));
      expect(api.postRequest).not.toHaveBeenCalled();
    }
  );
  it('来源候选返回时当前会话已失效，不能带回旧来源', async () => {
    const { editor } = mount('processin');
    api.getRequest.mockImplementationOnce(async () => {
      api.current = false;
      return { data: [{ value: '300', label: '上游' }] };
    });
    await editor.open({ sourceId: '300', sourceName: '上游' });
    expect(editor.visible).toBe(false);
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('在外领料真实类别失权，不能沿用其他类别的领料权限', async () => {
    api.denied.add('cooperation:fabricpick:query');
    const { editor } = mount('consume');
    api.getRequest.mockResolvedValueOnce({ data: [{ value: '300', label: '原领料', sourceKind: 'fabricpick', warehouseId: '20' }] });
    await editor.open({ sourceId: '300', sourceName: '原领料' });
    expect(editor.visible).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('来源单据不可用'));
  });
  it('默认仓库生效后可改，换仓须确认并清空库位，重新选库位才随明细提交', async () => {
    const { editor, panel, root } = mount('buyin');
    api.suggest.mockResolvedValueOnce({ id: '9', label: '推荐仓' });
    api.getRequest.mockResolvedValueOnce({ data: [{ value: '300', label: '本次可选单号' }] });
    await editor.open({ sourceId: '300', sourceName: '上游' });
    expect(panel().draft.sourceName).toBe('本次可选单号');
    await settle();
    expect(panel().draft.warehouseId).toBe('9');
    expect(panel().dirty).toBe(false);
    all(root)
      .find((el) => el.type === 'picker')!
      .props.onAppend([{ ...item, take: '1' }]);
    const row = panel().draft.lines[0];
    row.binId = '91';
    row.binName = '旧库位';
    all(root)
      .find((el) => el.props.field === 'warehouseId')!
      .props.onChange('10', { value: '10', label: '新仓' });
    expect(row.binId).toBe('91');
    api.confirm.mock.calls[0][0].onOk();
    expect(row.binId).toBeUndefined();
    expect(row.binName).toBeUndefined();
    row.binId = '101';
    row.skuId = '901';
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1]).toMatchObject({ warehouseId: '10', lines: [{ binId: '101' }] });
  });
  it('仓库推荐延迟返回不可冲掉手动选择', async () => {
    let done!: (value: object) => void;
    api.suggest.mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve;
      })
    );
    const { editor, root, panel } = mount('fabricin');
    await editor.open();
    await settle();
    all(root)
      .find((el) => el.props.field === 'warehouseId')!
      .props.onChange('20', { value: '20', label: '手选仓' });
    done({ id: '44', label: '推荐仓' });
    await settle();
    expect(panel().draft.warehouseId).toBe('20');
  });
  it('单一物料重查分类推荐，选定批次后不再覆盖仓库', async () => {
    const { editor, root, panel } = mount('fabricpick');
    api.suggest.mockResolvedValueOnce({ id: '9', label: '默认仓' }).mockResolvedValueOnce({ id: '99', label: '物料仓' });
    api.getRequest.mockResolvedValueOnce({ data: [{ value: '600', label: '加工单' }] });
    await editor.open({ sourceId: '600', sourceName: '加工单' });
    await settle();
    all(root)
      .find((el) => el.type === 'picker')!
      .props.onAppend([{ value: '900', label: '行1', take: '8', materialId: '101' }]);
    await settle();
    expect(api.suggest).toHaveBeenLastCalledWith('cooperation', 'fabricpick', { field: 'warehouseId', materialId: '101' });
    expect(panel().draft.warehouseId).toBe('99');
    Object.assign(panel().draft.lines[0], { stockId: '888', materialId: '109' });
    await settle();
    expect(api.suggest).toHaveBeenCalledTimes(2);
    expect(panel().draft.warehouseId).toBe('99');
  });
  it('无新增仓库权限不调用推荐，转单时领料余额已被占完也不打开空草稿', async () => {
    api.denied.add('cooperationProcessinCreate.warehouseId');
    const receipt = mount('processin');
    await receipt.editor.open();
    expect(receipt.editor.visible).toBe(false);
    expect(api.suggest).not.toHaveBeenCalled();
    const { editor } = mount('consume');
    api.getRequest
      .mockResolvedValueOnce({ data: [{ value: '123', label: '上游', sourceKind: 'fabricpick', warehouseId: '20' }] })
      .mockResolvedValueOnce({ data: [{ value: '1', label: '行1', available: '0' }] });
    await editor.open({ sourceId: '123', sourceName: '上游', sourceLineId: '1' });
    expect(editor.visible).toBe(false);
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringContaining('不可用'));
  });
  it('手动选择领料单只接受具备来源授权的类型，未授权损耗不允许带入或提交', async () => {
    api.denied.add('cooperation:fabricpick:query');
    api.denied.add('cooperationConsume.lossQuantity');
    const { editor, root, panel } = mount('consume');
    await editor.open();
    await settle();
    const source = all(root).find((el) => el.props.field === 'sourceId')!.props;
    const entry = { value: '10', label: '领料', warehouseId: '21', warehouseName: '仓' };
    source.onChange('10', { ...entry, sourceKind: 'fabricpick' });
    expect(panel().draft.sourceId).toBeUndefined();
    source.onChange('10', { ...entry, sourceKind: 'accessoryissue' });
    await settle();
    expect(panel().draft.warehouseId).toBe('21');
    await click(root, '从领料单带入');
    const picker = all(root).find((el) => el.type === 'picker')!.props;
    expect(picker['with-loss']).toBe(false);
    picker.onAppend([{ value: '5', label: '行1', materialId: '33', take: '1', lossQuantity: '8' }]);
    expect(panel().draft.lines[0]).not.toHaveProperty('lossQuantity');
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines[0]).not.toHaveProperty('lossQuantity');
  });
  it('按生产订单加工挂真实用料键，物料行仍由源单独立计量', async () => {
    const { editor, root, panel } = mount('material');
    await editor.open();
    await settle();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('factoryId').onChange('16', { value: '16', label: '示例工厂' });
    field('dueDate').onChange('2099-12-31');
    await click(root, '按订单加工');
    const output = { lineType: 'OUTPUT', sourceBomId: '900719925474099312', materialId: '20', quantity: '3.025', spec: '150cm' };
    all(root).find((el) => el.type === 'processing-picker')!.props.onAppend([output], { value: '89', label: 'MO-01' });
    await settle();
    expect(panel().draft.productionId).toBe('89');
    api.postRequest.mockResolvedValueOnce({ data: '11' });
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1]).toMatchObject({ productionId: '89', lines: [output] });
  });
  it('仅可勾选产出后浏览工价，取消、隐藏行和过期核对均不覆盖草稿', async () => {
    const { editor, root, panel } = mount('process');
    await editor.open();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('factoryId').onChange('16', { value: '16', label: '示例工厂' });
    field('processId').onChange('91', { value: '91', label: '绣花' });
    await click(root, '添加明细');
    await click(root, '添加明细');
    const [first, second] = panel().draft.lines;
    Object.assign(first, { styleId: '88', styleName: '款一', color: '蓝', size: 'L', price: '2' });
    Object.assign(second, { styleId: '88', styleName: '款一', color: '蓝', size: 'L', price: '1' });
    await settle();
    const table = () => all(root).find((el) => el.type === 'table')!.props;
    const picker = () => all(root).find((el) => el.type === 'price-picker')!.props;
    const button = () => all(root).find((el) => el.type === 'a-button' && content(el).trim() === '套用工价')!.props;
    expect(button().disabled).toBe(true);
    button().onClick();
    await settle();
    expect(all(root).some((el) => el.type === 'price-picker')).toBe(false);
    const [one, two] = [first, second].map(table()['row-key']);
    table()['row-selection'].onChange([one, two]);
    table().onLocalRows([second]);
    await settle();
    expect(table()['row-selection'].selectedRowKeys).toEqual([two]);
    await click(root, '套用工价');
    expect(picker().targets).toMatchObject([{ lineNo: 2, key: two, styleName: '款一', price: '1' }]);
    picker().onClose();
    await settle();
    expect(second.price).toBe('1');
    await click(root, '套用工价');
    second.price = '2.1';
    picker().onApply([{ key: two, price: '3.5' }]);
    await settle();
    expect(second.price).toBe('2.1');
    await click(root, '套用工价');
    picker().onApply([{ key: two, price: '0' }]);
    await settle();
    expect(first.price).toBe('2');
    expect(second.price).toBe('0');
  });

  it('确认移除时重新校验可见勾选，编辑后隐藏的明细不被误删', async () => {
    const { editor, root, panel } = mount('process');
    await editor.open();
    await click(root, '添加明细');
    await click(root, '添加明细');
    const table = () => all(root).find((el) => el.type === 'table')!.props;
    const [first, second] = panel().draft.lines;
    const keys = [first, second].map(table()['row-key']);
    table()['row-selection'].onChange(keys);
    await settle();
    await click(root, '移除所选');
    table().onLocalRows([first]);
    api.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(panel().draft.lines).toHaveLength(2);
    expect(table()['row-selection'].selectedRowKeys).toEqual([keys[0]]);
    table().onLocalRows([]);
    await settle();
    expect(table()['row-selection'].selectedRowKeys).toEqual([]);
  });

  const sample = {
    id: '9007199254740998', version: 1, number: 'YP22', styleId: '9', styleName: '演示款',
    factoryId: '16', factoryName: '示例工厂', dueDate: '2099-12-20',
    lines: [{ id: '9007199254740999', version: 0, color: '灰', size: 'M', quantity: '2' }],
  };
  async function openSample() {
    const context = mount('process');
    api.getRequest.mockResolvedValueOnce({ data: sample });
    await context.editor.open({ sample: { id: sample.id, version: sample.version } });
    await settle();
    const field = (key: string) => all(context.root).find(el => el.type === 'field' && el.props.field === key)!.props;
    return { ...context, field };
  }

  it('样单转入固定工厂和产出，选工序并逐项回读后保留当前草稿', async () => {
    const { field, root, panel } = await openSample();
    expect(api.getRequest.mock.calls[0][0]).toBe('/admin/sample/order/' + sample.id + '/processing-source');
    expect(field('factoryId').readonly).toBe(true);
    expect(field('quantity').readonly).toBe(true);
    expect(content(root)).not.toContain('加入批次并继续分配');
    expect(content(root)).not.toContain('添加明细');
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    field('processId').onChange('30', { value: '30', label: '印花' });
    await settle();
    const values = {
      date: panel().draft.date, dueDate: sample.dueDate, factoryId: '16', processId: '30',
      lines: [{ lineType: 'OUTPUT', styleId: '9', color: '灰', size: 'M', quantity: '2' }],
    };
    api.postRequest.mockResolvedValueOnce({ data: '600' });
    api.getRequest.mockResolvedValueOnce({ data: {
      ...values, id: '600', version: 0, status: 'DRAFT', sampleOrderId: sample.id, sampleOrderName: sample.number,
      lines: [{ ...values.lines[0], id: '700', quantity: '2.00000000' }],
    } });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.postRequest.mock.calls[0].slice(0, 2)).toEqual(['/admin/sample/order/processing-drafts', {
      id: sample.id, version: 1, lines: [{ id: sample.lines[0].id, version: 0 }], draft: values,
    }]);
    expect(api.getRequest.mock.calls.at(-1)?.[0]).toBe('/admin/cooperation/process/600');
    expect(api.success).toHaveBeenCalledWith('已保存草稿');
    expect(panel().draft).toMatchObject({ id: '600', version: 0, sampleOrderId: sample.id });
    expect(panel().dirty).toBe(false);
    expect(field('processId').readonly).toBe(true);
  });

  it('样单配码被改动、权限撤回时不能切回普通开单', async () => {
    const { editor, field, panel, root } = await openSample();
    field('processId').onChange('30', { value: '30', label: '印花' });
    panel().draft.lines[0].quantity = '3';
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    api.denied.add('sample:order:transferProcess');
    permissionRevision.value++;
    await settle();
    expect(editor.visible).toBe(false);
    expect(api.postRequest).not.toHaveBeenCalled();
  });

  it('加工草稿回读缺失来源时锁住原转单，不宣告成功或重新发送', async () => {
    const { field, root } = await openSample();
    field('processId').onChange('30', { value: '30', label: '印花' });
    api.postRequest.mockResolvedValueOnce({ data: '600' });
    api.getRequest.mockResolvedValueOnce({ data: { id: '600', version: 0, status: 'DRAFT' } });
    await click(root, '保存草稿');
    expect(api.success).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('勿重复提交'));
    expect(content(root)).not.toContain('保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
  });

  it('预览期间来源版本变化或目标新增权限撤销，均不能打开来源表单', async () => {
    const { editor } = mount('process');
    api.getRequest.mockResolvedValueOnce({ data: { ...sample, version: 2 } });
    await editor.open({ sample: { id: sample.id, version: sample.version } });
    expect(editor.visible).toBe(false);
    api.denied.add('cooperationProcessCreate.size');
    await editor.open({ sample: { id: sample.id, version: sample.version } });
    expect(api.getRequest).toHaveBeenCalledOnce();
    expect(api.postRequest).not.toHaveBeenCalled();
  });

  const batch = {
    id: '800', version: 8, factoryId: '16', factoryName: 'F16 · 甲厂',
    orders: ['80', '81'].map((id, index) => ({ id, version: 2 + index, number: 'MO' + id, factoryId: '16',
      lines: [String(90 + index)], dueDate: '2099-12-' + (21 + index) })),
  };
  async function openBatch() {
    const context = mount('process');
    api.getRequest.mockResolvedValueOnce({ data: [{ value: '16', label: batch.factoryName }] });
    for (const [index, order] of batch.orders.entries()) {
      api.getRequest.mockResolvedValueOnce({ data: [{ value: order.id, label: order.number }] });
      api.getRequest.mockResolvedValueOnce({ data: [{ value: order.lines[0], label: order.number + ' · 行1',
        styleId: String(index + 7), available: String(index + 2), po: 'PO' + order.id }] });
    }
    await context.editor.open({ productionBatch: batch });
    await settle();
    const field = (key: string) => all(context.root).find(el => el.type === 'field' && el.props.field === key)!.props;
    return { ...context, field };
  }
  async function beforeBatchSave() {
    const context = await openBatch();
    const { field, root, panel } = context;
    expect(panel().draft).toMatchObject({ productionId: '80', factoryId: '16', dueDate: '2099-12-21' });
    expect(field('factoryId').readonly).toBe(true);
    expect(field('productionId').readonly).toBe(true);
    field('processId').onChange('30', { value: '30', label: '绣花' });
    Object.assign(panel().draft.lines[0], { quantity: '1.050', price: '1.8' });
    await settle();
    await click(root, '确认本单并带入下一张');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(panel().draft).toMatchObject({ productionId: '81', factoryId: '16', dueDate: '2099-12-22' });
    expect(panel().draft.processId).toBeUndefined();
    expect(panel().draft.lines[0].price).toBeUndefined();
    field('processId').onChange('31', { value: '31', label: '印花' });
    Object.assign(panel().draft.lines[0], { quantity: '2', price: '2.2' });
    await settle();
    return context;
  }
  const readBatch = (index: number) => ({ data: {
    id: String(index + 600), version: 0, status: 'DRAFT', factoryId: '16', productionId: String(80 + index), processId: String(30 + index),
    lines: [{ id: String(index + 400), lineType: 'OUTPUT', productionLineId: String(90 + index),
      styleId: String(index + 7), quantity: index ? '2.000' : '1.05' }],
  } });
  it('单张转外协核对原厂后保留可调整工厂的普通入口', async () => {
    const { editor, panel, root } = mount('process');
    api.getRequest.mockResolvedValueOnce({ data: [{ value: '16', label: batch.factoryName }] })
      .mockResolvedValueOnce({ data: [{ value: '80', label: 'MO80' }] })
      .mockResolvedValueOnce({ data: [{ value: '90', label: '原行', styleId: '7', available: '2', po: 'PO80' }] });
    await editor.open({ production: { ...batch.orders[0], factoryName: batch.factoryName } });
    await settle();
    expect(panel().draft).toMatchObject({ productionId: '80', factoryId: '16', dueDate: '2099-12-21',
      lines: [{ productionLineId: '90' }], allocations: [] });
    const factory = all(root).find(el => el.type === 'field' && el.props.field === 'factoryId')!;
    expect(factory.props.readonly).toBe(false);
    expect(content(root)).not.toContain('确认本单并带入下一张');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('所选生产单的工厂不一致时不加载来源，不允许部分打开', async () => {
    const { editor, panel } = mount('process');
    const [first, second] = batch.orders;
    await editor.open({ productionBatch: { ...batch, orders: [first, { ...second, factoryId: '18' }] } });
    await settle();
    expect(panel().open).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('通知版本'));
    expect(api.getRequest).not.toHaveBeenCalled();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('本单来源行被替换时留在原草稿且不冻结错误行', async () => {
    const { panel, field, root } = await openBatch();
    field('processId').onChange('30', { value: '30', label: '绣花' });
    Object.assign(panel().draft.lines[0], { quantity: '1.050', price: '1.8', productionLineId: '91' });
    await settle();
    await click(root, '确认本单并带入下一张');
    expect(panel().draft).toMatchObject({ productionId: '80', allocations: [] });
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('原始行'));
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('通知按厂分单，逐张独立填写后一次提交并逐单核对回执原行', async () => {
    const { root, panel } = await beforeBatchSave();
    api.postRequest.mockResolvedValueOnce({ data: ['600', '601'] });
    api.getRequest.mockResolvedValueOnce(readBatch(0)).mockResolvedValueOnce(readBatch(1));
    await click(root, '批量保存草稿（2 张）');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.postRequest.mock.calls[0][1]).toMatchObject({
      notice: { id: '800', version: 8, factoryId: '16', productions: [{ id: '80', version: 2 }, { id: '81', version: 3 }] },
      drafts: [
        { productionId: '80', factoryId: '16', processId: '30', lines: [{ productionLineId: '90', quantity: '1.050', price: '1.8' }] },
        { productionId: '81', factoryId: '16', processId: '31', lines: [{ productionLineId: '91', quantity: '2', price: '2.2' }] },
      ],
    });
    expect(api.getRequest.mock.calls.slice(-2).map(call => call[0])).toEqual(['/admin/cooperation/process/600', '/admin/cooperation/process/601']);
    expect(api.success).toHaveBeenCalledWith('已保存 2 张外协草稿');
    expect(panel().draft).toMatchObject({ id: '601', version: 0, allocations: [] });
    expect(panel().dirty).toBe(false);
  });
  it('批量回执缺主键或重复时锁住提交，不显示保存成功', async () => {
    const { root, panel } = await beforeBatchSave();
    api.postRequest.mockResolvedValueOnce({ data: ['600', '600'] });
    await click(root, '批量保存草稿（2 张）');
    expect(api.success).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('勿重复提交'));
    expect(panel().draft.allocations).toEqual([]);
    expect(content(root)).not.toContain('批量保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
  });
  it('第二张读回中断时不宣告全成功，也不重投新建请求', async () => {
    const { root } = await beforeBatchSave();
    api.postRequest.mockResolvedValueOnce({ data: ['600', '601'] });
    api.getRequest.mockResolvedValueOnce(readBatch(0)).mockRejectedValueOnce(new Error('模拟中断'));
    await click(root, '批量保存草稿（2 张）');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('逐单核对未完成'));
  });
  it('第一张生产行错配时停止后续读回，不能把另一张单据当作成功回执', async () => {
    const { root } = await beforeBatchSave();
    api.postRequest.mockResolvedValueOnce({ data: ['600', '601'] });
    const wrong = readBatch(0);
    wrong.data.lines[0].productionLineId = '91';
    api.getRequest.mockResolvedValueOnce(wrong);
    await click(root, '批量保存草稿（2 张）');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.getRequest).not.toHaveBeenCalledWith('/admin/cooperation/process/601');
    expect(api.success).not.toHaveBeenCalled();
  });
  it('确认下一张后撤权清空当前与冻结来源，重新开单不带入旧批次', async () => {
    const { editor, panel } = await beforeBatchSave();
    api.denied.add('orderCustom.productionId');
    permissionRevision.value++;
    await settle();
    expect(panel().open).toBe(false);
    expect(panel().draft.allocations).toEqual([]);
    expect(panel().draft.productionId).toBeUndefined();
    api.denied.clear();
    permissionRevision.value++;
    await editor.open();
    await settle();
    expect(panel().draft.factoryId).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });

  it('两厂按同工序分配只发一笔，第二厂修改工价不覆盖已加入的草稿', async () => {
    const { editor, root, panel } = mount('process');
    await editor.open();
    await settle();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('factoryId').onChange('16', { value: '16', label: '示例工厂' });
    field('productionId').onChange('80', { value: '80', label: 'MO-01' });
    field('processId').onChange('91', { value: '91', label: '绣花' });
    field('dueDate').onChange('2099-12-31');
    await settle();
    await click(root, '从生产订单带入');
    all(root).find((el) => el.type === 'picker')!.props.onAppend([{ value: '90', label: '行1', take: '2', styleId: '5', price: '1.8' }]);
    await settle();
    await click(root, '加入批次并继续分配');
    expect(api.postRequest).not.toHaveBeenCalled();
    field('factoryId').onChange('17', { value: '17', label: '第二厂' });
    Object.assign(panel().draft.lines[0], { quantity: '3', price: '2.1' });
    await settle();
    api.postRequest.mockResolvedValueOnce({ data: ['1', '2'] });
    api.getRequest.mockResolvedValueOnce({ data: {
      id: '2', version: 0, status: 'DRAFT', factoryId: '17', productionId: '80', processId: '91',
      lines: [{ id: '20', lineType: 'OUTPUT', styleId: '5', productionLineId: '90', quantity: '3', price: '2.1' }],
    } });
    await click(root, '批量保存草稿（2 张）');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.postRequest.mock.calls[0][0]).toBe('/admin/cooperation/process/allocations');
    expect(api.postRequest.mock.calls[0][1].drafts).toMatchObject([
      { factoryId: '16', lines: [{ quantity: '2', price: '1.8' }] },
      { factoryId: '17', lines: [{ quantity: '3', price: '2.1' }] },
    ]);
    expect(api.getRequest).toHaveBeenCalledWith('/admin/cooperation/process/2');
    expect(panel().draft).toMatchObject({ id: '2', version: 0, factoryId: '17', allocations: [] });
    expect(panel().navigation.position).toBe('2 / 2');
    expect(panel().dirty).toBe(false);
    expect(content(root)).not.toContain('加入批次并继续分配');
  });
  it('加工单按生产单限定制单，切换生产单时同步清除制单，带入时以制单限制分码', async () => {
    const { editor, root, panel } = mount('process');
    await editor.open();
    await settle();
    const input = (field: string) => all(root).find((el) => el.props.field === field)!.props;
    input('productionId').onChange('80', { value: '80', label: 'MO-01' });
    input('mpsId').onChange('91', { value: '91', label: 'MPS-01' });
    await settle();
    expect(panel().draft.mpsId).toBe('91');
    await click(root, '从生产制单带入');
    const picker = all(root).find((el) => el.type === 'picker')!.props;
    expect(picker.source).toBe('80');
    expect(picker['mps-id']).toBe('91');
    picker.onClose();
    input('productionId').onChange('82', { value: '82', label: 'MO-02' });
    await settle();
    expect(panel().draft.mpsId).toBeUndefined();
    expect(panel().draft.mpsName).toBeUndefined();
  });
  it('无制单号查看权时仅保留原生产订单入口', async () => {
    api.denied.add('mpsOrder.number');
    const { editor, root } = mount('process');
    await editor.open();
    await settle();
    expect(all(root).some((el) => el.props.field === 'mpsId')).toBe(false);
    expect(all(root).some((el) => el.props.field === 'productionId')).toBe(true);
  });
  it('分批带入扣除临时拆分量，已保存占用不重复扣，保留微小数量', () => {
    const pending = [
      { sourceLineId: item.value, quantity: '0.0000002' },
      { sourceLineId: item.value, quantity: '100', id: '1' },
    ];
    const previous = [pending[1]];
    const options = sourceChoices([item], pending, 'sourceLineId', previous);
    expect(options[0].take).toBe('0.00000011');
    expect(validQuantity('0.00000012', options[0].available)).toBe(false);
    expect(validQuantity('1.1E-7', options[0].available)).toBe(true);
    expect(validQuantity('0')).toBe(false);
    expect(total(pending, 'quantity')).toBe('100.0000002');
    expect(sourceChoices([item], [...pending, { sourceLineId: item.value, quantity: '0.00000011' }], 'sourceLineId', previous)).toEqual([]);
  });
  it('冲回原有草稿占用，减量、删行与跨批次拆分可立即再次带入', () => {
    const old = { id: '8', sourceLineId: item.value, quantity: '10' };
    const source = { ...item, available: '0' };
    expect(sourceChoices([source], [{ ...old, quantity: '5' }], 'sourceLineId', [old])[0].take).toBe('5');
    expect(sourceChoices([source], [], 'sourceLineId', [old])[0].take).toBe('10');
    expect(
      sourceChoices(
        [source],
        [
          { ...old, quantity: '5' },
          { sourceLineId: item.value, quantity: '2' },
        ],
        'sourceLineId',
        [old]
      )[0].take
    ).toBe('3');
    expect(sourceChoices([source], [{ ...old, quantity: '5' }], 'sourceLineId', [])).toEqual([]);
  });
  it('只读单价不得带入新增草稿', () => {
    expect(
      fromSource(
        item,
        'sourceLineId',
        (key) => key !== 'price',
        () => true
      )
    ).not.toHaveProperty('price');
  });
  it('外协入库按子款制单带入原规格，缺少规格查看或填写权时不复制', () => {
    const source = { ...item, skuId: '981234567812345678', skuName: '子款二 · 蓝 M' };
    const allow = () => true;
    const deny = (key: string) => key !== 'skuId';
    expect(fromSource(source, 'sourceLineId', allow, allow)).toMatchObject({ skuId: source.skuId, skuName: source.skuName });
    for (const blocked of [fromSource(source, 'sourceLineId', deny, allow), fromSource(source, 'sourceLineId', allow, deny)]) {
      expect(blocked).not.toHaveProperty('skuId');
      expect(blocked).not.toHaveProperty('skuName');
    }
  });
  it('生产来源保留字符串标识及历史 PO，屏蔽无权价格与不可见余量', () => {
    const [choice] = sourceChoices([{ ...item, available: undefined }], [], 'productionLineId');
    expect(choice.take).toBeUndefined();
    const row = fromSource(
      { ...choice, take: '1' },
      'productionLineId',
      () => true,
      (k) => k !== 'price'
    );
    expect(row).toEqual({
      productionLineId: item.value,
      productionLineName: item.label,
      styleId: item.styleId,
      styleName: item.styleName,
      po: '0010',
      quantity: '1',
      lineType: 'OUTPUT',
    });
  });
  it.each(Object.keys(configs) as Kind[])('%s 可以在空列表新建，并阻止空头保存', async (kind) => {
    const { editor, root } = mount(kind);
    await editor.open();
    await settle();
    expect(editor.visible).toBe(true);
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalled();
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(editor.busy).toBe(false);
  });
  it('缺少行类型查看权时禁止新增、复制，已有加工单隐藏全部混合明细', async () => {
    api.denied.add('cooperationProcess.lineType');
    const { editor, root } = mount('process');
    await editor.open();
    await editor.open({ id: '123', copy: true });
    expect(api.getRequest).not.toHaveBeenCalled();
    expect(editor.visible).toBe(false);
    api.getRequest.mockResolvedValueOnce({ data: { id: '123', status: 'DRAFT', version: 1, lines: [{ id: '3', materialId: '10' }] } });
    await editor.open({ id: '123' });
    await settle();
    expect(all(root).some((el) => el.type === 'table')).toBe(false);
  });
  it('按来源转入多行，隐藏单价不回填，保存不带来源标签及单据号', async () => {
    api.denied.add('cooperationBuyin.price');
    const { editor, root, panel } = mount('buyin');
    api.getRequest.mockResolvedValueOnce({ data: [{ value: '300', label: '演示单' }] });
    await editor.open({ sourceId: '300', sourceName: '演示单' });
    await settle();
    all(root)
      .find((el) => el.type === 'field' && el.props.field === 'warehouseId')!
      .props.onChange('20', { label: '成品仓', value: '20' });
    all(root)
      .find((el) => el.type === 'picker')!
      .props.onAppend([
        { ...item, take: '0.00000021' },
        { ...item, value: '8000', take: '2' },
      ]);
    await settle();
    expect(content(root)).not.toContain('收退核对');
    expect(panel().draft.warehouseId).toBe('20');
    expect(panel().draft.lines[0].price).toBeUndefined();
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    const skuFields = all(root).filter((el) => el.type === 'field' && el.props.field === 'skuId');
    skuFields[0].props.onChange('901', { label: '品牌甲' });
    skuFields[1].props.onChange('902', { label: '品牌乙' });
    await settle();
    const table = () => all(root).find((el) => el.type === 'table')!.props;
    table()['row-selection'].onChange([table()['row-key'](panel().draft.lines[1])]);
    const receipt = {
      id: '880000000000000101', version: 0, number: 'WR-01', status: 'DRAFT', sourceId: '300', warehouseId: '20',
      date: '2026-12-30', lines: [
        { id: '101', lineType: 'OUTPUT', styleId: item.styleId, po: '0010', skuId: '901', sourceLineId: item.value, quantity: '0.00000021' },
        { id: '102', lineType: 'OUTPUT', styleId: item.styleId, po: '0010', skuId: '902', sourceLineId: '8000', quantity: '2' },
      ],
    };
    api.postRequest.mockResolvedValueOnce({ data: receipt.id });
    api.getRequest.mockResolvedValueOnce({ data: receipt });
    await click(root, '保存草稿');
    const posted = api.postRequest.mock.calls[0][1];
    expect(posted.lines).toEqual(
      [item.value, '8000'].map((id, i) => ({
        lineType: 'OUTPUT',
        quantity: i ? '2' : '0.00000021',
        sourceLineId: id,
        skuId: i ? '902' : '901',
        styleId: item.styleId,
        po: '0010',
      }))
    );
    expect(posted).not.toHaveProperty('sourceName');
    expect(posted).not.toHaveProperty('number');
    expect(posted.sourceId).toBe('300');
    expect(editor.visible).toBe(true);
    expect(panel().draft).toMatchObject(receipt);
    expect(content(root)).toContain('收退核对');
    expect(api.getRequest.mock.calls.some(([url]) => String(url).includes('/buy-receipt-trace'))).toBe(false);
    expect(panel().title).toContain('WR-01');
    expect(panel().dirty).toBe(false);
    expect(table()['row-selection'].selectedRowKeys).toEqual(['102']);
    expect(all(root).some((el) => el.type === 'picker')).toBe(false);
    expect(api.loadFields).toHaveBeenLastCalledWith(receipt.id, 0);
    panel().draft.lines[1].quantity = '1';
    await settle();
    api.putRequest.mockResolvedValueOnce({ data: receipt.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...receipt, version: 1, lines: [receipt.lines[0], { ...receipt.lines[1], quantity: '1' }] } });
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/cooperation/buyin', {
      id: receipt.id, version: 0, lines: [{ id: '101' }, { id: '102', quantity: '1' }],
    }, undefined);
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(panel().draft.version).toBe(1);
    expect(table()['row-selection'].selectedRowKeys).toEqual(['102']);
    expect(api.saved).toHaveBeenCalledTimes(2);
    expect(api.restore).toHaveBeenCalledTimes(2);
    expect(api.resetChanges).toHaveBeenCalledTimes(2);
  });
  it('没有转单操作权时禁止打开子单新建入口', async () => {
    api.denied.add('cooperation:buyin:transfer');
    const { editor } = mount('buyin');
    await editor.open({ sourceId: '300' });
    expect(editor.visible).toBe(false);
  });
  it('加工单动态列缺失时跳转用料页签，提示用料组内行号而非混排位置', async () => {
    api.requiredLine = true;
    const { editor, root, panel } = mount('process');
    await editor.open();
    await settle();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('factoryId').onChange('8', { value: '8', label: '示例工厂' });
    field('dueDate').onChange('2099-01-01');
    await click(root, '添加明细');
    Object.assign(panel().draft.lines[0], { styleId: item.styleId, quantity: '1', rowExtensions: { lot: ['A'] } });
    panel().draft.lines.push(
      { lineType: 'BOM', materialId: '300', quantity: '2', rowExtensions: { lot: ['B'] } },
      { lineType: 'BOM', materialId: '300', quantity: '3' }
    );
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith('用料 BOM 第 2 行，请填写「领用批号」');
    expect(all(root).find((el) => el.type === 'a-tabs')!.props.activeKey).toBe('BOM');
  });

  it('加工单手填产出与用料切页，分组录入后原子保存', async () => {
    const { editor, root, panel } = mount('process');
    await editor.open();
    await settle();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('factoryId').onChange('8', { value: '8', label: '示例工厂' });
    field('dueDate').onChange('2099-01-01');
    await click(root, '添加明细');
    Object.assign(panel().draft.lines[0], { styleId: item.styleId, quantity: '1' });
    all(root)
      .find((el) => el.type === 'a-tabs')!
      .props['onUpdate:activeKey']('BOM');
    await settle();
    await click(root, '添加明细');
    Object.assign(panel().draft.lines[1], { materialId: '300', quantity: '3' });
    await click(root, '保存草稿');
    expect(api.postRequest.mock.calls[0][1].lines).toEqual([
      { lineType: 'OUTPUT', styleId: item.styleId, quantity: '1' },
      { lineType: 'BOM', materialId: '300', quantity: '3' },
    ]);
  });
  it('草稿仅提交变更及稳定明细主键，保留导航并回读最新版本', async () => {
    const { editor, root, panel } = mount('buy');
    api.getRequest.mockResolvedValueOnce({
      data: {
        id: '123',
        status: 'DRAFT',
        version: 1,
        date: '2026-09-09',
        dueDate: '2026-09-19',
        supplierId: '45',
        lines: [{ id: '3', styleId: item.styleId, lineType: 'OUTPUT', quantity: '5', price: '9' }],
      },
    });
    await editor.open({ id: '123', ids: ['122', '123', '124'] });
    await settle();
    panel().draft.lines[0].quantity = '9';
    api.putRequest.mockResolvedValueOnce({ data: '123' });
    api.getRequest.mockResolvedValueOnce({ data: { ...order, version: 4, lines: [{ ...line, id: '3', quantity: '9' }] } });
    await settle();
    await click(root, '保存草稿');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/cooperation/buy', { id: '123', version: 1, lines: [{ id: '3', quantity: '9' }] }, undefined);
    expect(editor.visible).toBe(true);
    expect(panel().draft.version).toBe(4);
    expect(panel().dirty).toBe(false);
    expect(panel().navigation.position).toBe('2 / 3');
    expect(api.loadFields).toHaveBeenLastCalledWith('123', 4);
    expect(api.resetChanges).toHaveBeenCalledOnce();
  });
  it('复制后只新增一张，按新主键和最新授权显示只读草稿', async () => {
    const { editor, root, panel } = mount('buy');
    api.denied.add('cooperation:buy:update');
    api.getRequest.mockResolvedValueOnce({ data: { ...order, dueDate: '2099-12-31' } });
    await editor.open({ id: order.id, copy: true });
    await settle();
    const copy = { ...order, id: '456', number: 'WB-456', lines: [{ ...line, id: '789' }] };
    api.postRequest.mockResolvedValueOnce({ data: copy.id });
    api.getRequest.mockResolvedValueOnce({ data: copy });
    await click(root, '保存草稿');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.postRequest.mock.calls[0][1]).not.toHaveProperty('id');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/cooperation/buy/456');
    expect(panel().draft.id).toBe(copy.id);
    expect(panel().dirty).toBe(false);
    expect(content(root)).not.toContain('保存草稿');
    expect(panel()['save-changes']).toBeUndefined();
  });
  it.each(['stale', 'different', 'unavailable', 'extensions'] as const)('保存成功但回读异常 %s 时阻断再次提交', async (caseName) => {
    const { editor, panel } = mount('buy');
    api.getRequest.mockResolvedValueOnce({ data: order });
    await editor.open({ id: order.id });
    await settle();
    panel().draft.lines[0].quantity = '2';
    api.putRequest.mockResolvedValueOnce({ data: order.id });
    if (caseName === 'unavailable') api.getRequest.mockRejectedValueOnce(new Error('权限已变化'));
    else api.getRequest.mockResolvedValueOnce({ data: {
      ...order, id: caseName === 'different' ? '456' : order.id, version: caseName === 'stale' ? order.version : 1,
    } });
    if (caseName === 'extensions') api.loadFields.mockRejectedValueOnce(new Error('动态字段过期'));
    await settle();
    const save = panel()['save-changes'];
    expect(await save()).toBe(false);
    await settle();
    expect(editor.visible).toBe(true);
    expect(panel()['save-changes']).toBeUndefined();
    expect(panel().dirty).toBe(false);
    expect(panel().draft.lines).toBeUndefined();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已保存草稿'));
    expect(api.resetChanges).not.toHaveBeenCalled();
    await save();
    expect(api.putRequest).toHaveBeenCalledOnce();
    expect(api.saved).toHaveBeenCalledOnce();
  });
  it('新建成功缺少返回主键时不尝试猜单，保留提示并阻止二次新增', async () => {
    const { root, editor, panel } = mount('buy');
    await editor.open();
    await settle();
    const field = (key: string) => all(root).find((el) => el.type === 'field' && el.props.field === key)!.props;
    field('supplierId').onChange('12', { value: '12', label: '演示供应商' });
    field('dueDate').onChange('2099-12-31');
    await click(root, '添加明细');
    Object.assign(panel().draft.lines[0], { styleId: item.styleId, quantity: '2' });
    api.postRequest.mockResolvedValueOnce({ data: null });
    const save = panel()['save-changes'];
    await Promise.all([save(), save()]);
    await settle();
    expect(editor.visible).toBe(true);
    expect(api.getRequest).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已保存草稿'));
    expect(panel()['save-changes']).toBeUndefined();
    await save();
    expect(api.postRequest).toHaveBeenCalledOnce();
  });
  it('业务校验失败保留输入，修正后工作流已推进时不保留编辑入口', async () => {
    const { editor, root, panel } = mount('buy');
    api.getRequest.mockResolvedValueOnce({ data: order });
    await editor.open({ id: order.id });
    await settle();
    panel().draft.lines[0].quantity = '2';
    api.putRequest.mockRejectedValueOnce({ data: { code: 40001 } });
    await settle();
    await click(root, '保存草稿');
    expect(panel().dirty).toBe(true);
    expect(panel().draft.lines[0].quantity).toBe('2');
    expect(api.saved).not.toHaveBeenCalled();
    api.putRequest.mockResolvedValueOnce({ data: order.id });
    api.getRequest.mockResolvedValueOnce({ data: { ...order, version: 2, status: 'APPROVED' } });
    await click(root, '保存草稿');
    expect(editor.visible).toBe(true);
    expect(panel().draft.status).toBe('APPROVED');
    expect(panel()['save-changes']).toBeUndefined();
    expect(api.putRequest).toHaveBeenCalledTimes(2);
  });
  it('回读期间会话失效时丢弃迟到的详情，不复位其他会话的基线', async () => {
    const { editor, panel } = mount('buy');
    api.getRequest.mockResolvedValueOnce({ data: order });
    await editor.open({ id: order.id });
    await settle();
    panel().draft.lines[0].quantity = '2';
    api.putRequest.mockResolvedValueOnce({ data: order.id });
    api.getRequest.mockImplementationOnce(async () => {
      api.current = false;
      return { data: { ...order, version: 2, number: '迟到的单号' } };
    });
    expect(await panel()['save-changes']()).toBe(false);
    await settle();
    expect(panel().draft.number).toBeUndefined();
    expect(api.resetChanges).not.toHaveBeenCalled();
    expect(api.restore).not.toHaveBeenCalled();
  });
});
