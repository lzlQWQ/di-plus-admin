import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import OrderForm from '../../../form.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), pick: vi.fn(), warning: vi.fn(), queue: vi.fn() }));
const opening = vi.hoisted(() => ({ choices: false, production: false, current: true, adjust: false }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => opening.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (p: string) =>
      (opening.adjust && p === 'material:pricing:adjust') ||
      (opening.production && ['order:productionorder:query', 'basic:country:query', 'basic:transport:query'].includes(p)) ||
      (opening.choices && ['basic:contractTitle:query', 'basic:covenant:query'].includes(p)) ||
      ['order:fabricpurchase:query', 'order:fabricpurchase:update', 'srm:selection:select', 'material:item:query', 'partner:supplier:query'].includes(
        p
      ),
    canEditField: () => true,
    canViewField: (r: string, k: string) =>
      r.startsWith('productionOrder') ? ['countryName', 'transportName'].includes(k) :
      (opening.adjust && ['unitRate', 'supplierQty', 'supplierPrice'].includes(k)) ||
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
    queue: api.queue,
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
  opening.adjust = false;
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
    'a-spin',
    'a-pagination',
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
describe('采购草稿按范围更新档案价', () => {
  async function preview(preselect: boolean) {
    opening.adjust = true;
    const { root, props } = await open();
    const draft = props('panel').draft;
    const table = props('table');
    table.onLocalRows(preselect ? draft.lines : [draft.lines[1]]);
    if (preselect) table['row-selection'].onChange(['12']);
    await settle();
    api.get.mockClear().mockImplementation(async (url: string) => ({
      data: url.endsWith('/material/item/12') ? { id: '12', version: 8, purchasePrice: '13.0500' }
        : { id: '90', version: 1, status: 'DRAFT' },
    }));
    await click(root, '更新单价');
    const mode = all(root).find((n) => n.type === 'a-radio-group' && n.props.onChange)!;
    mode.props.onChange({ target: { value: true } });
    await settle();
    const review = all(root).find((n) => n.type === 'table' && n.props['row-key'] === 'key')!.props;
    expect(review['data-source'].map((line: { position: number }) => line.position)).toEqual([2]);
    review['row-selection'].onChange(['10', '12']);
    await settle();
    return { root, draft };
  }
  it.each([false, true])('仅写回筛选或勾选行，只有确认后才登记保存联动，原表勾选为 %s', async (preselect) => {
    const { root, draft } = await preview(preselect);
    expect(api.queue).not.toHaveBeenCalled();
    await click(root, '更新所选单价（1）');
    expect(draft.lines.map((line: { price: string }) => line.price)).toEqual(['8.1', '13.05']);
    expect(api.get.mock.calls.filter(([url]) => url.includes('/material/item/')).map(([url]) => url))
      .toEqual(['/admin/material/item/12', '/admin/material/item/12']);
    expect(api.queue).toHaveBeenCalledOnce();
    expect(api.queue).toHaveBeenCalledWith('详情·更新单价');
    expect(api.put).not.toHaveBeenCalled();
  });
  it('来源版本变动时不将原预览应用到新来源，也不触发联动', async () => {
    const { root, draft } = await preview(false);
    draft.lines[1].sourceOrderVersion = 3;
    await click(root, '更新所选单价（1）');
    expect(draft.lines[1].price).toBe('8.1');
    expect(api.queue).not.toHaveBeenCalled();
    expect(api.get).toHaveBeenCalledOnce();
  });
  it('原单已被其他人修改时连同全部所选行停止写入', async () => {
    const { root, draft } = await preview(true);
    api.get.mockResolvedValueOnce({ data: { id: '12', version: 8, purchasePrice: '13.0500' } })
      .mockResolvedValueOnce({ data: { id: '90', version: 2, status: 'DRAFT' } });
    await click(root, '更新所选单价（1）');
    expect(draft.lines[1].price).toBe('8.1');
    expect(api.get).toHaveBeenCalledTimes(3);
    expect(api.queue).not.toHaveBeenCalled();
  });
  it('换算可从原表勾选起步，取消保留草稿，确认只换算勾选行数量和单价', async () => {
    opening.adjust = true;
    const { root, props } = await open();
    const draft = props('panel').draft;
    for (const line of draft.lines) line.unitRate = '2';
    const groups = all(root).find((n) => n.type === 'a-radio-group' && n.props.class === 'line-groups')!;
    groups.props['onUpdate:value']('supply');
    await settle();
    props('table').onLocalRows(draft.lines);
    props('table')['row-selection'].onChange(['12']);
    await settle();
    await click(root, '按采购量换算');
    all(root).find((n) => n.type === 'a-modal' && n.props.title?.startsWith('按采购量换算'))!.props.onCancel();
    await settle();
    expect(draft.lines[1].supplierQty).toBeUndefined();
    expect(draft.lines[1].supplierPrice).toBeUndefined();
    await click(root, '按采购量换算');
    await click(root, '换算所选（1）');
    expect(draft.lines[1]).toMatchObject({ quantity: '3', price: '8.1', supplierQty: '1.5', supplierPrice: '16.2' });
    expect(draft.lines[0].supplierQty).toBeUndefined();
    expect(draft.lines[0].supplierPrice).toBeUndefined();
    expect(api.queue).not.toHaveBeenCalled();
  });
});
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
  it('供方返回的组内行号按实际请求次序还原，跳过空行并区分重复物料', async () => {
    const { props } = await open();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第1行暂停合作', '第 2 行无供货关系'] } });
    props('panel').draft.lines.splice(0, 2, {}, { itemId: '10' }, {}, { itemId: '10' });
    await vi.advanceTimersByTimeAsync(200);
    await settle();
    expect(api.post).toHaveBeenLastCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', archiveId: '7', itemIds: ['10', '10'] });
    expect(props('a-alert').message).toContain('原单第 2 行暂停合作；原单第 4 行无供货关系');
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
