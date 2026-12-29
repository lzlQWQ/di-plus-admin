import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import OrderForm from '../../../form.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), pick: vi.fn(), warning: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (p: string) =>
      ['order:fabricpurchase:query', 'order:fabricpurchase:update', 'srm:selection:select', 'material:item:query', 'partner:supplier:query'].includes(
        p
      ),
    canEditField: () => true,
    canViewField: (r: string, k: string) =>
      !r.startsWith('fabricPurchase') ||
      ['partyId', 'lines', 'itemId', 'itemCode', 'price', 'quantity', 'selectionConfirmed', 'selectionReason'].includes(k),
  }),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: api.warning, info: vi.fn() },
}));
vi.mock('/@/components/business/design/page-design', () => ({
  designKey: Symbol(),
  fieldIssue: () => undefined,
  provideDesign: () => ({
    fields: ref([]),
    schema: ref(),
    rights: ref({}),
    values: ref({}),
    patch: ref({}),
    reset: vi.fn(),
    initial: ref({}),
    opened: vi.fn(),
    actionConfig: vi.fn(),
  }),
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({ columns: () => [], missing: vi.fn(), patch: vi.fn() }),
}));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/components/archive-fill.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/components/requisition-picker.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/components/transfer-dialog.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/srm/supplier-picker.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs }) {
      expose({ showModal: api.pick });
      return () => h('supplier', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs, slots }) {
      expose({ resetChanges: vi.fn() });
      return () => h('panel', attrs, attrs.open ? slots.default?.() : []);
    },
  }),
}));

let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
  vi.useRealTimers();
});
const choice = {
  archiveId: '7',
  name: '乙',
  grade: 'C',
  warning: true,
  confirmed: true,
  stamp: 'all',
  lines: ['10', '12'].map((itemId, i) => ({ itemId, grade: i ? 'C' : 'A', state: 'FORMAL', categoryName: i ? '绒布' : '网纱', stamp: itemId })),
};
async function open(referenceOnly = false) {
  vi.useFakeTimers();
  const root = node('root');
  const lines = choice.lines.map(({ itemId }) => ({ id: itemId, itemId, itemCode: 'ML' + itemId, price: '8.1', quantity: '3' }));
  api.get.mockImplementation(async (url: string) => ({
    data: url.endsWith('/selection/status') ? true : { id: '90', version: 1, status: 'DRAFT', partyId: '7', partyName: '乙', lines },
  }));
  api.post.mockResolvedValue({ data: { enabled: true, candidates: [choice], conflicts: [] } });
  const app = renderer.createApp(OrderForm, { kind: 'fabricPurchase', referenceOnly });
  app.directive('privilege', {});
  for (const name of [
    'a-form',
    'a-form-item',
    'a-space',
    'a-tag',
    'a-checkbox',
    'a-select',
    'a-input',
    'a-button',
    'a-tabs',
    'a-tab-pane',
    'a-modal',
    'a-radio-group',
    'a-radio-button',
    'a-input-number',
    'a-alert',
    'a-auto-complete',
    'a-date-picker',
    'a-textarea',
    'a-tooltip',
  ])
    app.component(name, container(name));
  const editor = app.mount(root) as unknown as { start: (row: { id: string }) => Promise<void> };
  unmount = () => app.unmount();
  await editor.start({ id: '90' });
  await vi.advanceTimersByTimeAsync(200);
  await settle();
  const props = (name: string) => all(root).find((n) => n.type === name)!.props;
  const select = async () => {
    await click(root, '复核当前供应商');
    props('supplier').onSelect(choice);
    await settle();
  };
  return { props, select, save: () => props('panel')['save-changes']() };
}
describe('采购单选商复核', () => {
  it('供货物料回查只读，即使原单草稿可编辑也不加载候选或提供保存', async () => {
    const { props } = await open(true);
    expect(props('panel').draft.partyId).toBe('7');
    expect(props('panel')['save-changes']).toBeUndefined();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.post).not.toHaveBeenCalled();
  });
  it('两条明细按行顺序求交集，变价后必须重新确认，单独复核只提交单头版本与确认', async () => {
    const { props, select, save } = await open();
    expect(api.post).toHaveBeenCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', archiveId: '7', itemIds: ['10', '12'] });
    await select();
    expect(api.pick).toHaveBeenCalledWith(expect.objectContaining({ archiveId: '7', itemIds: '10,12' }));
    props('panel').draft.lines[1].price = '7.95';
    await save();
    expect(api.put).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('8.1 → 7.95'));
    props('panel').draft.lines[1].price = '8.1';
    await select();
    await save();
    expect(api.put).toHaveBeenCalledWith('/admin/order/fabric-purchase', { id: '90', version: 1, selectionStamp: 'all', selectionConfirmed: true });
  });
  it('复核后供方暂停时保留原单，不能发写请求', async () => {
    const { props, select, save } = await open();
    await select();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第 2 行已暂停合作'] } });
    await save();
    await settle();
    expect(api.put).not.toHaveBeenCalled();
    expect(props('panel').draft.partyId).toBe('7');
    expect(props('a-alert').message).toContain('第 2 行已暂停合作');
  });
  it('新增物料行作废旧确认，不替换原供方，重新求交集并提示冲突', async () => {
    const { props, select, save } = await open();
    await select();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第 3 行无供货关系'] } });
    props('panel').draft.lines.push({ itemId: '15', quantity: '8', price: '9' });
    await vi.advanceTimersByTimeAsync(200);
    await settle();
    expect(api.post).toHaveBeenLastCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', archiveId: '7', itemIds: ['10', '12', '15'] });
    expect(props('a-alert').message).toContain('第 3 行无供货关系');
    expect(props('panel').draft.reviewedSupplier).toBeUndefined();
    expect(props('panel').draft.partyId).toBe('7');
    await save();
    expect(api.put).not.toHaveBeenCalled();
  });
});
