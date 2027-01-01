import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, type App } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import Workspace from '/@/components/business/sample/sample-workspace.vue';

const api = vi.hoisted(() => ({
  user: vi.fn(), sample: vi.fn(), detail: vi.fn(), formalize: vi.fn(), start: vi.fn(), current: vi.fn(),
  success: vi.fn(), warning: vi.fn(), report: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [{ dataLabel: 'cm' }] }) }));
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
// 本组只操作转生产窗口，外协加工的编辑器另有独立用例。
vi.mock('/@/components/business/cooperation/form.vue', () => ({ default: 'cooperation-form' }));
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
  canEditField(resource: string, key: string) { return !this.hidden.has(resource + '.' + key); },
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
  app.directive('privilege', {});
  for (const name of ['button', 'modal', 'space', 'alert', 'checkbox', 'auto-complete', 'input']) app.component('a-' + name, container(name));
  app.mount(root);
  await settle();
});
afterEach(() => app.unmount());

describe('样单转生产前核对款号', () => {
  const bom = { itemId: styleId, materialId: '6001', materialLabel: 'M01 · 牛仔布', usageName: '前片', quantity: '1.35', lossRate: '2.5' };
  const size = { itemId: styleId, position: '胸围', sizeCode: 'XL', value: '106', tolerance: '0.5' };
  const preview = { ...source, sampleTechnical: {
    productionBom: [{ ...bom, id: '76', price: '158', rowExtensions: { ext_a: '不带' } }],
    measurements: [{ ...size, actualValue: '100', method: '不带' }],
  } };
  const option = (key: string) => all(root).find(el => el.props['aria-label'] === key);
  async function choose(key: string, flag = true) {
    option(key)!.props['onUpdate:checked'](flag);
    await settle();
  }
  async function setUnit(value: string) {
    option('样单转产尺寸单位')!.props['onUpdate:value'](value);
    await settle();
  }
  it('无转正权限的设计款仍可按原授权带两组资料，数量可关，尺寸单位必须明确确认且不默认换算', async () => {
    staff.denied.add('product:item:formalize');
    staff.denied.add('product:item:queryFormalItem');
    api.sample.mockResolvedValue({ data: preview });
    await settle();
    await start();
    expect(modal()?.props.title).toBe('按样单建生产单');
    expect(button('先转正再建单')).toBeUndefined();
    expect(option('带入样单数量')?.props.checked).toBe(true);
    expect(option('用料带入订单 BOM')?.props.checked).toBe(false);
    expect(option('标准尺寸带入分码尺寸')?.props.checked).toBe(false);
    expect(content(root)).toContain('实测尺寸和样单动态字段不带入');
    await choose('带入样单数量', false);
    expect(content(root)).toContain('正整数件数');
    await choose('标准尺寸带入分码尺寸');
    await choose('用料带入订单 BOM');
    expect(content(root)).toContain('M01 · 牛仔布');
    expect(content(root)).toContain('单耗 1.35');
    expect(content(root)).toContain('标准尺寸 106');
    expect(option('样单转产尺寸单位')?.props.value).toBe('');
    for (const invalid of ['   ', 'x'.repeat(51)]) {
      await setUnit(invalid);
      const trigger = button('继续建生产单')!;
      expect(trigger.props.disabled).toBe(true);
      await trigger.props.onClick();
      expect(api.start).not.toHaveBeenCalled();
    }
    await setUnit(' 英寸  ');
    await click(root, '继续建生产单');
    const seed = api.start.mock.calls[0][2];
    expect(seed.sample).toEqual({ sampleOrderId: id, sampleOrderVersion: 4, sampleSections: 'productionBom,measurements' });
    expect(seed.source).toMatchObject({ sizeUnit: '英寸' });
    expect(seed.source.measurements).toEqual([size]);
    expect(seed.source.productionBom).toEqual([bom]);
    expect(seed.lines[0]).not.toHaveProperty('quantity');
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.formalize).not.toHaveBeenCalled();
  });
  it('未勾技术资料时不带原值，也不提交额外参数，重开窗口恢复默认选择', async () => {
    api.sample.mockResolvedValue({ data: preview });
    await start();
    await choose('标准尺寸带入分码尺寸');
    await setUnit('cm');
    await choose('带入样单数量', false);
    await click(root, '取消');
    await start();
    expect(option('带入样单数量')?.props.checked).toBe(true);
    expect(option('标准尺寸带入分码尺寸')?.props.checked).toBe(false);
    await original();
    const seed = api.start.mock.calls[0][2];
    expect(seed.sample).toEqual({ sampleOrderId: id, sampleOrderVersion: 4 });
    expect(seed.lines[0].quantity).toBe('4');
    for (const key of ['sizeUnit', 'measurements', 'productionBom']) expect(seed.source).not.toHaveProperty(key);
  });
  it.each([
    ['sampleOrder.spec', '用料带入订单 BOM'], ['productionOrderBom.materialName', '用料带入订单 BOM'],
    ['productionOrderBomCreate.quantity', '用料带入订单 BOM'], ['productionOrderCreate.productionBom', '用料带入订单 BOM'],
    ['sampleOrder.standardValue', '标准尺寸带入分码尺寸'], ['productItemSize.disabledFlag', '标准尺寸带入分码尺寸'],
    ['productionOrderMeasurementCreate.sizeCode', '标准尺寸带入分码尺寸'], ['productionOrderCreate.sizeUnit', '标准尺寸带入分码尺寸'],
  ])('撤回 %s 不展示对应技术组，另一组权限独立', async (key, label) => {
    staff.hidden.add(key);
    api.sample.mockResolvedValue({ data: preview });
    await settle();
    await start();
    expect(option(label)).toBeUndefined();
    expect(option(label === '用料带入订单 BOM' ? '标准尺寸带入分码尺寸' : '用料带入订单 BOM')).toBeDefined();
    expect(content(root)).not.toContain('牛仔布');
    expect(content(root)).not.toContain('胸围');
  });
  it('整组含错误款号或缺少尺码映射时不猜测补齐，不展示或传递半组数据', async () => {
    api.sample.mockResolvedValue({ data: { ...source, sampleTechnical: {
      productionBom: [bom, { ...bom, itemId: '42' }], measurements: [size, { ...size, sizeCode: '' }],
    } } });
    await start();
    expect(option('用料带入订单 BOM')).toBeUndefined();
    expect(option('标准尺寸带入分码尺寸')).toBeUndefined();
    await original();
    expect(api.start.mock.calls[0][2].sample).not.toHaveProperty('sampleSections');
  });
  it.each([false, true])('确认后已选单耗发生变化，停止创建生产草稿，转正已执行=%s', async converted => {
    api.sample.mockResolvedValueOnce({ data: preview });
    await start();
    await choose('用料带入订单 BOM');
    if (converted) {
      api.sample.mockResolvedValueOnce({ data: preview });
      api.detail.mockResolvedValueOnce({ data: after });
    }
    api.sample.mockResolvedValueOnce({ data: { ...preview, sampleTechnical: { productionBom: [{ ...bom, quantity: '2' }] } } });
    await confirm();
    expect(api.formalize).toHaveBeenCalledTimes(converted ? 1 : 0);
    expect(api.start).not.toHaveBeenCalled();
    expect(alerts()).toContain('重新查询');
  });
  it('切换后仅带单独的 BOM 原值，转正写入体不夹带生产单技术组', async () => {
    api.sample.mockResolvedValue({ data: preview });
    await start();
    await choose('标准尺寸带入分码尺寸');
    await setUnit('cm');
    await choose('标准尺寸带入分码尺寸', false);
    await choose('用料带入订单 BOM');
    api.detail.mockResolvedValueOnce({ data: after });
    await confirm();
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: styleId, version: 7 }] });
    const seed = api.start.mock.calls[0][2];
    expect(seed.sample.sampleSections).toBe('productionBom');
    expect(seed.source.productionBom).toEqual([bom]);
    expect(seed.source).not.toHaveProperty('measurements');
    expect(seed.source).not.toHaveProperty('sizeUnit');
  });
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
    expect(button('先转正再建单')).toBeUndefined();
    expect(content(root)).not.toContain('设计款');
    await click(root, '继续建生产单');
    expect(api.start).toHaveBeenCalledOnce();
  });
  it('正式款只确认带入项，无阶段查询权即隐藏原入口', async () => {
    api.detail.mockResolvedValueOnce({ data: after });
    await start();
    await click(root, '继续建生产单');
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
