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
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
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
