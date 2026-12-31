import { defineComponent, h } from 'vue';
import { expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer } from '/@/test-utils/renderer';
import ProductionSheets from '/@/components/business/order/components/production-sheets.vue';

const user = vi.hoisted(() => ({
  canViewField: () => true,
  canEditField: () => true,
  hasPermission: vi.fn((_permission: string) => true),
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({}) }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('ant-design-vue', () => ({ message: {}, Modal: {} }));
vi.mock('/@/components/business/design/row-columns', () => ({ useRowColumns: () => ({ columns: () => [] }) }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('cell') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    props: ['columns', 'dataSource'],
    setup(props, { slots }) {
      const cells = ['materialId', 'quantity', 'price', 'lossRate', 'position', 'sizeCode', 'value', 'method', 'remark', 'actions'];
      return () => h('table', {}, (props.columns as { dataIndex: string }[]).filter(column => cells.includes(column.dataIndex))
        .flatMap(column => (props.dataSource as object[]).map(record => h('test-cell', { field: column.dataIndex }, slots.bodyCell?.({ column, record })))));
    },
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('number') }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/material/pricing/preview.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/business/order/components/po-input.vue', () => ({ default: container('po') }));

const itemId = '9007199254740999';
it.each([
  { group: 'productionBom', title: '订单 BOM', editable: true, fabric: true, accessory: true, expected: { itemId, accessoryFlag: false } },
  { group: 'productionBom', title: '订单 BOM', editable: true, fabric: false, accessory: true, expected: { itemId, accessoryFlag: true } },
  { group: 'productionBom', title: '订单 BOM', editable: true, fabric: false, accessory: false, expected: null },
  { group: 'productionBom', title: '订单 BOM', editable: false, fabric: true, accessory: true, expected: null },
  { group: 'measurements', title: '分码尺寸', editable: true, fabric: false, accessory: false, expected: { itemId } },
  { group: 'ratioPlans', title: '配比方案', editable: true, fabric: false, accessory: false, expected: { itemId } },
  { group: 'milestones', title: '周期节点', editable: true, fabric: false, accessory: false, expected: {} },
])('生产订单首次打开 $title，按编辑权 $editable、面料权 $fabric 和辅料权 $accessory 新增行', async ({ group, title, editable, fabric, accessory, expected }) => {
  user.hasPermission.mockImplementation((permission) => {
    if (permission === 'material:item:query') return fabric;
    if (permission === 'material:accessory:query') return accessory;
    return true;
  });
  const root = node('root');
  const onChange = vi.fn();
  const app = renderer.createApp(ProductionSheets, {
    group, order: { lines: [{ itemId, itemCode: 'K12' }], sizeUnit: 'cm' }, rows: [], editable, busy: false, onChange,
  });
  for (const name of ['a-button', 'a-space', 'a-select', 'a-space-compact', 'a-input', 'a-alert', 'a-checkbox',
    'a-date-picker', 'a-input-number', 'a-auto-complete', 'a-pagination', 'a-modal', 'a-list', 'a-list-item', 'a-tag']) app.component(name, container(name));
  app.mount(root);
  try {
    expect(content(root)).toContain(title);
    if (expected === null) {
      expect(all(root).some((item) => item.type === 'a-button' && content(item) === '新增行')).toBe(false);
    } else {
      await click(root, '新增行');
      expect(onChange).toHaveBeenCalledExactlyOnceWith([expected]);
    }
  } finally {
    app.unmount();
  }
});

it('回读订单 BOM 只在命中的原生行键旁展示生效损耗', () => {
  user.hasPermission.mockReturnValue(true);
  const root = node('root');
  const rows = [{ id: '60', itemId, materialId: '81', lossRate: '2.5' }, { id: '61', itemId, materialId: '81', lossRate: '1.5' }];
  const app = renderer.createApp(ProductionSheets, {
    group: 'productionBom', order: { id: '55', lines: [{ itemId, itemCode: 'K12' }] },
    rows, editable: false, busy: false, sampleLosses: new Map([['61', '样单 2% → 生效 1.5%']]),
  });
  for (const name of ['a-button', 'a-space', 'a-select', 'a-space-compact', 'a-input', 'a-alert', 'a-checkbox',
    'a-date-picker', 'a-input-number', 'a-auto-complete', 'a-pagination', 'a-modal', 'a-list', 'a-list-item', 'a-tag']) app.component(name, container(name));
  app.mount(root);
  try {
    const cells = all(root).filter(node => node.type === 'test-cell' && node.props.field === 'lossRate');
    expect(content(cells[0])).not.toContain('生效');
    expect(content(cells[1])).toContain('样单 2% → 生效 1.5%');
  } finally {
    app.unmount();
  }
});

it.each(['productionBom', 'measurements'])('样单的 %s 来源列和行序固定，允许补齐目标专用值', async (group) => {
  user.hasPermission.mockReturnValue(true);
  const bom = group === 'productionBom';
  const root = node('root');
  const onChange = vi.fn();
  const row = bom ? { itemId, materialId: '81', materialLabel: 'M · 织带', quantity: '1.50', lossRate: '1', remark: '样单备注' }
    : { itemId, position: '胸围', sizeCode: 'XL', value: '45.0', remark: '样单备注' };
  const app = renderer.createApp(ProductionSheets, {
    group, order: { lines: [{ itemId, itemCode: 'K12' }], sizeUnit: '英寸' }, rows: [row], editable: true, sampleFixed: true, busy: false, onChange,
  });
  for (const name of ['a-button', 'a-space', 'a-select', 'a-space-compact', 'a-input', 'a-alert', 'a-checkbox',
    'a-date-picker', 'a-input-number', 'a-auto-complete', 'a-pagination', 'a-modal', 'a-list', 'a-list-item', 'a-tag']) app.component(name, container(name));
  app.mount(root);
  try {
    const cell = (key: string) => all(root).find(node => node.type === 'test-cell' && node.props.field === key);
    expect(cell('actions')).toBeUndefined();
    if (bom) expect(content(root)).toContain('命中后以阶梯为准');
    for (const label of ['新增行', '移除', '复制', '试算']) expect(content(root)).not.toContain(label);
    for (const key of bom ? ['materialId', 'quantity', 'lossRate', 'remark'] : ['position', 'sizeCode', 'value', 'remark']) {
      expect(all(cell(key)!).some(el => el.props['onUpdate:value'])).toBe(false);
    }
    expect(content(cell(bom ? 'materialId' : 'position')!)).toBe(bom ? 'M · 织带' : '胸围');
    const extra = bom ? 'price' : 'method';
    const control = all(cell(extra)!).find(el => el.props['onUpdate:value']);
    control!.props['onUpdate:value'](bom ? '71' : '水平量');
    expect(Reflect.get(row, extra)).toBe(bom ? '71' : '水平量');
    expect(onChange).not.toHaveBeenCalled();
  } finally {
    app.unmount();
  }
});
