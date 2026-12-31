import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, type App } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import Workspace from '/@/components/business/sample/sample-workspace.vue';

const api = vi.hoisted(() => ({
  user: vi.fn(), sample: vi.fn(), detail: vi.fn(), formalize: vi.fn(), start: vi.fn(), current: vi.fn(),
  success: vi.fn(), warning: vi.fn(), report: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: api.user }));
vi.mock('/@/api/business/sample/sample-api', () => ({ sampleApi: () => ({ detail: api.sample }) }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: api.detail, formalize: api.formalize } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: api.current, isStaleSessionError: () => false, readSaveFailure: (e: unknown) => e,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: api.success } }));
vi.mock('vue-router', () => ({ useRouter: () => ({}), useRoute: () => ({ path: '/business/sample/order/list', query: {} }) }));
vi.mock('/@/api/business/quality/finished/finished-model', () => ({
  finishedAccess: () => ({ sampleVisible: () => false }), path: '/inspection',
}));
vi.mock('/@/components/business/sample/sample-stock.vue', () => ({ default: 'stock' }));
vi.mock('/@/components/business/sample/list.vue', () => ({
  default: defineComponent({
    props: { embedded: Boolean },
    setup(props, { slots, expose }) {
      expose({ locked: false });
      return () => h('samples', {}, props.embedded ? [] : slots.followup?.({ selected, disabled: selected.status !== 'APPROVED' }));
    },
  }),
}));
vi.mock('/@/components/business/order/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({ open: false, start: api.start });
      return () => h('production');
    },
  }),
}));

const id = '9223372036854775805', styleId = '9223372036854775807';
const origin = { id, styleId, version: 4, status: 'APPROVED' };
const selected = reactive({ ...origin });
const source = {
  ...origin, customerId: '12', customerName: '客户A', dueDate: '2027-02-01',
  lines: [{ itemCode: 'D001', itemName: '外套', color: '蓝', size: 'L', quantity: 4 }],
};
const item = {
  id: styleId, version: 7, code: 'D001', designFlag: true, approvedFlag: false, disabledFlag: false, splitBrandFlag: false,
  colors: [{ id: '15', disabledFlag: false }], sizes: [{ id: '16', disabledFlag: false }],
};
const after = { ...item, version: 8, designFlag: false, formalTime: '2026-12-31 09:03:00' };
const staff = reactive({
  id: '101', permissionsReady: true, sessionGeneration: 1, permissionVersion: 1,
  denied: new Set<string>(), hidden: new Set<string>(),
  hasPermission(action: string) { return !this.denied.has(action); },
  canEditField() { return true; },
  canViewField(resource: string, key: string) { return !this.hidden.has(resource + '.' + key); },
});
let app: App<TestNode>;
let root: TestNode;
const button = (label: string) => all(root).find(el => el.type === 'button' && content(el).trim() === label);
const modal = () => all(root).find(el => el.type === 'modal');
const generation = () => all(root).find(el => el.props['aria-label'] === '转产时补齐货品规格');
const alerts = () => all(root).filter(el => el.type === 'alert').map(el => el.props.message).join(' ');
const start = () => click(root, '按样单建生产单');
const confirm = () => click(root, '先转正再建单');
const original = () => click(root, '不转正，继续建单');
beforeEach(async () => {
  vi.resetAllMocks();
  Object.assign(selected, origin);
  staff.denied.clear();
  staff.hidden.clear();
  api.current.mockReturnValue(true);
  api.user.mockReturnValue(staff);
  api.sample.mockResolvedValue({ data: source });
  api.detail.mockResolvedValue({ data: item });
  api.formalize.mockResolvedValue({});
  api.start.mockResolvedValue(undefined);
  root = node('root');
  app = renderer.createApp(Workspace, { kind: 'order' });
  for (const name of ['button', 'modal', 'space', 'alert', 'checkbox']) app.component('a-' + name, container(name));
  app.mount(root);
  await settle();
});
afterEach(() => app.unmount());

describe('样单转生产前核对款号', () => {
  it('选中已审样单时按真实主键读取设计款，提示转正独立生效，取消不做任何写入', async () => {
    await start();
    expect(api.sample).toHaveBeenCalledWith(id, true);
    expect(api.detail).toHaveBeenCalledWith(styleId);
    expect(modal()?.props.title).toBe('确认转为正式款？');
    expect(content(root)).toContain('D001');
    expect(alerts()).toContain('即使取消生产单草稿');
    expect(generation()?.props.checked).toBe(false);
    await click(root, '取消');
    expect(api.formalize).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
    expect(modal()).toBeUndefined();
  });
  it('不转正先复核原版再打开已有生产单草稿入口，原配码、客户、交期均保留', async () => {
    await start();
    await original();
    expect(api.sample).toHaveBeenCalledTimes(2);
    expect(api.formalize).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledWith(undefined, false, {
      sample: { sampleOrderId: id, sampleOrderVersion: 4 },
      source: { partyId: '12', partyName: '客户A', deliveryDate: '2027-02-01' },
      lines: [{ itemId: styleId, itemCode: 'D001', itemName: '外套', color: '蓝', sizeName: 'L', quantity: '4' }],
    });
  });
  it.each([false, true])('转正只提交主档原版本，回读成功才一次打开草稿，补规格=%s', async (withSkus) => {
    await start();
    if (withSkus) {
      generation()!.props['onUpdate:checked'](true);
      await settle();
      expect(button('不转正，继续建单')?.props.disabled).toBe(true);
    }
    api.detail.mockResolvedValueOnce({ data: { ...after, skus: [{ id: '9', itemColorId: '15', itemSizeId: '16' }] } });
    const trigger = button('先转正再建单')!;
    await Promise.all([trigger.props.onClick(), trigger.props.onClick()]);
    await settle();
    expect(api.formalize).toHaveBeenCalledOnce();
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: styleId, version: 7 }], ...(withSkus ? { generateSkus: true } : {}) });
    expect(api.detail).toHaveBeenCalledTimes(2);
    expect(api.sample).toHaveBeenCalledTimes(3);
    expect(api.start).toHaveBeenCalledOnce();
    expect(api.start.mock.calls[0][2].sample).toEqual({ sampleOrderId: id, sampleOrderVersion: 4 });
    expect(modal()).toBeUndefined();
  });
  it.each(['formalize', 'queryFormalItem', 'designFlag', 'approvedFlag'])('缺少 %s 不提示款类也不额外读取款号，原转产入口仍可使用', async key => {
    if (key.endsWith('Flag')) staff.hidden.add('productItem.' + key);
    else staff.denied.add('product:item:' + key);
    await settle();
    await start();
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.formalize).not.toHaveBeenCalled();
    expect(modal()).toBeUndefined();
    expect(api.start).toHaveBeenCalledOnce();
  });
  it('正式款直接建单，单设计撤权后无阶段查询权即隐藏原入口', async () => {
    api.detail.mockResolvedValueOnce({ data: after });
    await start();
    expect(api.start).toHaveBeenCalledOnce();
    expect(api.formalize).not.toHaveBeenCalled();
    staff.denied.add('product:item:queryFormalItem');
    staff.denied.add('product:item:queryDesignItem');
    await settle();
    expect(button('按样单建生产单')).toBeUndefined();
  });
  it.each([{ productionBlocked: true }, { version: 5 }, { styleId: '77' }, { lines: [] }, { status: 'DRAFT' }])(
    '来源不合格时不取主档、不转正也不建单 %o', async change => {
      api.sample.mockResolvedValueOnce({ data: { ...source, ...change } });
      await start();
      expect(api.warning).toHaveBeenCalledOnce();
      expect(api.detail).not.toHaveBeenCalled();
      expect(api.start).not.toHaveBeenCalled();
    });
  it('主档同码异 ID 时停止，已审设计款明确提示先反审，不能强行点确认', async () => {
    api.detail.mockResolvedValueOnce({ data: { ...item, id: '42' } });
    await start();
    expect(api.warning).toHaveBeenCalledOnce();
    expect(modal()).toBeUndefined();
    api.detail.mockResolvedValueOnce({ data: { ...item, approvedFlag: true } });
    await start();
    expect(alerts()).toContain('反审核');
    const trigger = button('先转正再建单')!;
    expect(trigger.props.disabled).toBe(true);
    await trigger.props.onClick();
    expect(api.formalize).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
  });
  it('缺色码时可放弃补规格，明确业务拒绝保留窗口再按原流程建单', async () => {
    api.detail.mockResolvedValueOnce({ data: { ...item, colors: [], sizes: [] } });
    await start();
    generation()!.props['onUpdate:checked'](true);
    await settle();
    expect(content(root)).toContain('启用至少一个款色');
    expect(content(root)).toContain('启用至少一个款码');
    expect(button('先转正再建单')?.props.disabled).toBe(true);
    generation()!.props['onUpdate:checked'](false);
    await settle();
    api.formalize.mockRejectedValueOnce({ code: 30001, msg: '原款号已被锁定' });
    await confirm();
    expect(alerts()).toContain('原款号已被锁定');
    expect(api.start).not.toHaveBeenCalled();
    await original();
    expect(api.start).toHaveBeenCalledOnce();
  });
  it.each([{ version: 5 }, { styleId: '42' }, { customerId: '13' }, { productionBlocked: true }])('确认前来源变化不转正 %o', async change => {
    await start();
    api.sample.mockResolvedValueOnce({ data: { ...source, ...change } });
    await confirm();
    expect(alerts()).toContain('重新查询');
    expect(api.formalize).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
  });
  it.each(['时间缺失', '版本跳变', '同码不同主键', '原号变化', '样单已占用', '样单换款', '网络未知'])('转正结果为 %s 不重复写入也不打开生产草稿', async type => {
    await start();
    const trigger = button('先转正再建单')!;
    api.sample.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: { ...source,
      productionBlocked: type === '样单已占用', styleId: type === '样单换款' ? '109' : styleId,
    } });
    api.detail.mockResolvedValueOnce({ data: { ...after,
      formalTime: type === '时间缺失' ? null : after.formalTime, version: type === '版本跳变' ? 9 : 8,
      id: type === '同码不同主键' ? '903' : styleId, code: type === '原号变化' ? 'Z99' : item.code,
    } });
    if (type === '网络未知') api.formalize.mockRejectedValueOnce(new Error('timeout'));
    await confirm();
    expect(alerts()).toContain('重新查询');
    expect(button('先转正再建单')).toBeUndefined();
    await trigger.props.onClick();
    expect(api.formalize).toHaveBeenCalledOnce();
    expect(api.start).not.toHaveBeenCalled();
    await click(root, '关闭');
  });
  it('选中样单变化或撤权，过期的详情和旧确认操作均不再有效', async () => {
    let release!: (result: unknown) => void;
    api.detail.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const request = start();
    await settle();
    selected.version++;
    await settle();
    release({ data: item });
    await request;
    expect(modal()).toBeUndefined();
    selected.version--;
    await settle();
    await start();
    const trigger = button('先转正再建单')!;
    staff.hidden.add('productItem.designFlag');
    await settle();
    expect(modal()).toBeUndefined();
    expect(content(root)).not.toContain('D001');
    await trigger.props.onClick();
    expect(api.formalize).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
  });
});
