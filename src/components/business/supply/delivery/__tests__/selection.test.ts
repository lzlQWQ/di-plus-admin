import { afterEach, describe, expect, it, vi } from 'vitest';
import { ssrContextKey } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { SupplyRow } from '/@/api/business/supply/supply-api';
import Dispatch from '../components/dispatch.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), reload: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.getRequest, postRequest: api.postRequest, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
vi.mock('/@/api/business/stock/stock-api', () => ({ stockApi: vi.fn() }));
vi.mock('/@/api/business/cooperation/cooperation-api', () => ({ cooperationApi: vi.fn() }));
vi.mock('/@/components/business/design/inline', () => ({ useInlineFields: () => ({
  load: vi.fn(), dirty: { value: false }, validate: () => true, attach: (body: object) => ({ ...body, extensions: { lot: ['01'] } }),
}) }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));

const shipment = { id: '9007199254740999', number: 'SH01', version: 3, status: 'APPROVED', signed: '部分签收', batch: 'A', quantity: '5' };
const lots = [{ value: '9007199254741000', label: 'RK01 · A · 2' }, { value: '9007199254741001', label: 'RK02 · A · 3' }];
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.resetAllMocks();
});

function mount(kind: string) {
  const root = node('root');
  const app = renderer.createApp(Dispatch, { kind, onReloadList: api.reload });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of ['button', 'form', 'form-item', 'space', 'input', 'select', 'radio', 'radio-group', 'descriptions', 'descriptions-item', 'alert', 'spin'])
    app.component('a-' + tag, container(tag));
  const panel = app.mount(root) as unknown as { show: (action: 'sign' | 'unsign' | 'split', row: SupplyRow) => Promise<void> };
  unmount = () => app.unmount();
  const find = (tag: string) => all(root).find((entry) => entry.type === tag)?.props;
  const choose = async (value: string) => {
    find('select')!['onUpdate:value'](value);
    await settle();
  };
  return { root, panel, find, choose };
}

describe.each(['FabricDelivery', 'AccessoryDelivery'])('%s 分批签收的入库单选择', (kind) => {
  const base = '/admin/supply/' + kind + '/';
  it('拆码留在原卷，按真实主键打开拆出的新草稿，原操作不能重复提交', async () => {
    const { root, panel, find } = mount(kind);
    const row = { ...shipment, status: 'DRAFT', deliveryBarcode: 'ABC123' };
    const id = '9007199254741101';
    await panel.show('split', row);
    await settle();
    const props = find('record-panel')!;
    Object.assign(props.draft, { batch: 'B', quantity: '2' });
    await settle();
    api.postRequest.mockResolvedValueOnce({ data: id });
    api.getRequest.mockResolvedValueOnce({ data: { ...row, quantity: '3', version: 6 } });
    expect(props['save-changes']).toBeUndefined();
    const submit = all(root).find((entry) => entry.type === 'button' && entry.props.type === 'primary')!.props.onClick;
    await click(root, '确定');
    expect(api.getRequest).toHaveBeenCalledWith(base + row.id);
    expect(api.postRequest).toHaveBeenCalledWith(base + 'delivery-splits', {
      id: row.id, version: row.version, quantity: '2', batch: 'B', rollNumber: undefined, extensions: { lot: ['01'] },
    });
    expect(api.reload).toHaveBeenCalledWith(row.id);
    expect(find('record-panel')!.dirty).toBe(false);
    expect(find('select')!.value).toBe(id);
    await submit();
    expect(api.postRequest).toHaveBeenCalledOnce();
  });
  it('同批号按入库单撤签，不能留空、冒用其他入库单或重复提交', async () => {
    const { root, panel, find, choose } = mount(kind);
    api.getRequest.mockResolvedValueOnce({ data: lots });
    await panel.show('unsign', shipment);
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + shipment.id + '/delivery-signatures');
    expect(find('radio-group')).toBeUndefined();
    expect(find('select')!.options).toEqual(lots);
    const submit = all(root).filter((entry) => entry.type === 'button')[1].props;
    expect(submit.disabled).toBe(true);
    await choose('888');
    await submit.onClick();
    expect(api.postRequest).not.toHaveBeenCalled();
    await choose(lots[1].value);
    await Promise.all([submit.onClick(), submit.onClick()]);
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.postRequest).toHaveBeenCalledWith(base + 'delivery-cancellations', {
      id: shipment.id, version: shipment.version, inboundId: lots[1].value,
    });
    expect(api.reload).toHaveBeenCalledOnce();
  });

  it('签收只取未签批次，业务拒绝保留输入，结果未明关闭并刷新', async () => {
    const { root, panel, find, choose } = mount(kind);
    api.getRequest.mockResolvedValueOnce({ data: lots });
    await panel.show('sign', shipment);
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(base + shipment.id + '/delivery-lots');
    await choose(lots[0].value);
    api.postRequest.mockRejectedValueOnce({ data: { code: 30002 } }).mockRejectedValueOnce({ data: { code: 30004 } });
    await click(root, '确认签收');
    expect(find('select')!.value).toBe(lots[0].value);
    expect(api.reload).not.toHaveBeenCalled();
    await click(root, '确认签收');
    expect(api.postRequest).toHaveBeenCalledTimes(2);
    expect(api.postRequest).toHaveBeenCalledWith(base + 'delivery-signatures', expect.objectContaining({ inboundId: lots[0].value }));
    expect(find('record-panel')).toBeUndefined();
    expect(api.reload).toHaveBeenCalledOnce();
  });

  it('无候选时解释原因，已关闭的签收窗口不能把迟到的未签批次带到撤签窗口', async () => {
    const { root, panel, find } = mount(kind);
    let finish!: (response: { data: typeof lots }) => void;
    api.getRequest.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce({ data: [] });
    const opening = panel.show('sign', shipment);
    await settle();
    await click(root, '取消');
    await panel.show('unsign', shipment);
    finish({ data: lots });
    await opening;
    await settle();
    expect(find('alert')!.message).toContain('暂无可撤签批次');
    expect(find('select')).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
});
