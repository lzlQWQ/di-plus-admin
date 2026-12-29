import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import OrderForm from '../../../form.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), pick: vi.fn(), warning: vi.fn() }));
const opening = vi.hoisted(() => ({ choices: false, production: false, current: true }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => opening.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (p: string) =>
      (opening.production && ['order:productionorder:query', 'basic:country:query', 'basic:transport:query'].includes(p)) ||
      (opening.choices && ['basic:contractTitle:query', 'basic:covenant:query'].includes(p)) ||
      ['order:fabricpurchase:query', 'order:fabricpurchase:update', 'srm:selection:select', 'material:item:query', 'partner:supplier:query'].includes(
        p
      ),
    canEditField: () => true,
    canViewField: (r: string, k: string) =>
      r.startsWith('productionOrder') ? ['countryName', 'transportName'].includes(k) :
      (opening.choices && ['covenantId', 'contractTitleId'].includes(k)) ||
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
  opening.current = true;
  opening.choices = false;
  opening.production = false;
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
async function open(referenceOnly = false, options?: (url: string) => Promise<unknown>, kind: 'fabricPurchase' | 'productionOrder' = 'fabricPurchase') {
  vi.useFakeTimers();
  opening.choices = !!options;
  opening.production = kind === 'productionOrder';
  const root = node('root');
  const lines = choice.lines.map(({ itemId }) => ({ id: itemId, itemId, itemCode: 'ML' + itemId, price: '8.1', quantity: '3' }));
  api.get.mockImplementation(async (url: string) => {
    if (options && url.startsWith('/admin/basic/')) return options(url);
    return { data: url.endsWith('/selection/status') ? true : { id: '90', version: 1, status: 'DRAFT', partyId: '7', partyName: '乙', lines } };
  });
  api.post.mockResolvedValue({ data: { enabled: true, candidates: [choice], conflicts: [] } });
  const app = renderer.createApp(OrderForm, { kind, referenceOnly });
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
  return { root, props, select, save: () => props('panel')['save-changes']() };
}
describe('订单打开时的候选加载', () => {
  it('生产订单国家候选慢且失败时不阻塞运输方式或主单', async () => {
    let fail!: (reason: Error) => void;
    const country = new Promise((_, reject) => { fail = reject; });
    const options = vi.fn(async (url: string) => (url.endsWith('/country/options') ? country : { data: [] }));
    const { props } = await open(false, options, 'productionOrder');
    expect(props('panel').open).toBe(true);
    const requested = options.mock.calls.map(([url]) => url);
    fail(new Error('国家候选不可用'));
    await settle();
    expect(requested).toEqual(['/admin/basic/country/options', '/admin/basic/transport/options']);
    expect(props('panel').open).toBe(true);
  });
  it('合同抬头请求未结束时已并行读取条款，一项失败仍保留另一项', async () => {
    let reject!: (reason: Error) => void;
    const titles = new Promise((_, fail) => { reject = fail; });
    const options = vi.fn(async (url: string) =>
      url.endsWith('/contract-title/options') ? titles : { data: { total: 1, list: [{ id: '22', name: '采购协议' }] } }
    );
    const pending = open(false, options);
    await settle();
    const requested = options.mock.calls.map(([url]) => url);
    reject(new Error('抬头暂不可用'));
    const { root, props } = await pending;
    expect(requested).toEqual(['/admin/basic/contract-title/options', '/admin/basic/covenant/page']);
    expect(props('panel').open).toBe(true);
    Object.assign(all(root).find((n) => n.type === 'section')!, { closest: () => null });
    props('a-tabs')['onUpdate:activeKey']('terms');
    await settle();
    expect(props('a-select').options).toContainEqual({ value: '22', label: '采购协议' });
  });
  it('候选返回时会话失效，不再翻页或打开旧单', async () => {
    const options = vi.fn(async (url: string) => {
      if (url.endsWith('/contract-title/options')) return { data: [] };
      opening.current = false;
      return { data: { total: 2, list: [{ id: '22', name: '采购协议' }] } };
    });
    const { props } = await open(false, options);
    expect(options).toHaveBeenCalledTimes(2);
    expect(props('panel').open).toBe(false);
  });
});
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
