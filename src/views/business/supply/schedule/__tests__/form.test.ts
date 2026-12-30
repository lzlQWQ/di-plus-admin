import { describe, it, expect, vi, afterEach } from 'vitest';
import { defineComponent, h, reactive, ssrContextKey } from 'vue';
import { all, click, content, container, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';
import Capacity from '../components/capacity-calendar.vue';
import Board from '../components/schedule-board.vue';
import MacroPlan from '/@/views/business/supply/schedule/components/macro-plan.vue';

const api = vi.hoisted(() => ({
  detail: vi.fn(),
  preview: vi.fn(),
  split: vi.fn(),
  shift: vi.fn(),
  capacities: vi.fn(),
  macroPlans: vi.fn(),
  saveCapacity: vi.fn(),
  previewCross: vi.fn(),
  move: vi.fn(),
  splitCross: vi.fn(),
}));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/supply/schedule/schedule-api', () => ({ scheduleApi: api }));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: () => true,
    canEditField: (name: string, key: string) => !denied.has(name + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    validate: () => true,
    load: vi.fn(),
    attach: (body: object) => ({ ...body, extensions: { memo: ['测试'] } }),
    patch: { value: {} },
    dirty: { value: false },
    design: { schema: { value: undefined }, shown: () => true, actionConfig: vi.fn(), queue: vi.fn() },
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/value-rule', () => ({ mainViolation: () => undefined }));
vi.mock('/@/components/business/mps/source-picker.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/mps/order/access', () => ({ useMpsAccess: () => ({ canPickExecution: () => true }) }));
vi.mock('/@/components/business/workday/suggestion.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('selector') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('amount') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('grid') }));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null, ReloadOutlined: () => null }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: attrs.onClose })] : []),
  }),
}));

const days = [
  { bizDate: '2026-12-28', quantity: '5', capacity: '5' },
  { bizDate: '2026-12-30', quantity: '10', capacity: '10' },
];
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  denied.clear();
  vi.clearAllMocks();
});
async function mount() {
  const root = node('root');
  const app = renderer.createApp(Form);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of ['form', 'form-item', 'date-picker', 'space', 'select', 'button', 'input', 'alert', 'descriptions', 'descriptions-item', 'spin'])
    app.component('a-' + tag, container(tag));
  const view = app.mount(root) as InstanceType<typeof Form>;
  dispose = () => app.unmount();
  api.preview.mockResolvedValue({ data: days });
  api.split.mockResolvedValue({ data: ['701', '702'] });
  api.shift.mockResolvedValue({ data: '2026-12-31' });
  await settle();
  const draft = () => all(root).find((el) => el.type === 'panel')!.props.draft;
  return { root, view, draft };
}
const params = { productionId: '90071992547409990', factoryId: '2', lineId: '3', quantity: '15', capacity: '10', bizDate: '2026-12-28' };
describe('拆分排期表单', () => {
  it('宏观计划按所选产线整月查询，重置清表，撤权后丢弃迟到响应', async () => {
    const root = node('root');
    const app = renderer.createApp(MacroPlan);
    for (const tag of [
      'form',
      'row',
      'form-item',
      'button',
      'range-picker',
      'radio-group',
      'radio-button',
      'empty',
      'alert',
      'space',
      'spin',
      'tag',
      'pagination',
    ])
      app.component('a-' + tag, container(tag));
    const report = app.mount(root) as InstanceType<typeof MacroPlan>;
    dispose = () => app.unmount();
    const row = { ...params, id: '100', version: 1, number: 'PC1', status: 'DRAFT', lineId: '90071992547409973' };
    const data = [{ startDate: '2026-12-01', endDate: '2026-12-06', occupied: '512.005', plans: [] }];
    api.macroPlans.mockResolvedValueOnce({ data });
    report.showModal(row);
    await settle();
    expect(api.macroPlans).toHaveBeenCalledWith({
      factoryId: '2',
      lineId: row.lineId,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      period: 'WEEK',
    });
    expect(content(root)).toContain('全线产能与负载');
    await click(root, '重置');
    expect(content(root)).not.toContain('全线产能与负载');
    await click(root, '关闭');
    let finish!: () => void;
    api.macroPlans.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve({ data }))));
    report.showModal(row);
    await settle();
    denied.add('supply:schedule:capacityQuery');
    await settle();
    finish();
    await settle();
    expect(report.visible).toBe(false);
    expect(content(root)).not.toContain('全线产能与负载');
  });
  it('甘特调整须显式确认，不能移动已锁排记录，提交保留原单版本及目标日期', async () => {
    const rows = [
      { ...params, number: 'PC01', id: '51', version: 4, status: 'DRAFT', scheduleLocked: false },
      { ...params, number: 'PC02', id: '52', version: 7, status: 'DRAFT', scheduleLocked: true },
    ];
    const root = node('root');
    const currentRows = reactive(rows);
    const refresh = vi.fn(async () => {
      currentRows[0] = { ...currentRows[0], version: 6, bizDate: '2026-12-29' };
      return true;
    });
    const app = renderer.createApp(Board, { rows: currentRows, refresh });
    for (const tag of ['date-picker', 'button', 'alert', 'space']) app.component('a-' + tag, container(tag));
    const board = app.mount(root) as InstanceType<typeof Board>;
    dispose = () => app.unmount();
    api.move.mockResolvedValue({ data: '51' });
    board.showModal();
    await settle();
    const buttons = all(root).filter((el) => el.type === 'button' && content(el).includes('PC0'));
    expect(buttons[1].props.disabled).toBe(true);
    buttons[0].props.onDragstart();
    await settle();
    await click(root, '移至此处');
    expect(api.move).not.toHaveBeenCalled();
    await click(root, '确认调整');
    expect(api.move).toHaveBeenCalledWith({ id: '51', version: 4, factoryId: '2', lineId: '3', bizDate: '2026-12-29' });
    expect(board.visible).toBe(true);
    expect(refresh).toHaveBeenCalledWith('51');
    expect(all(root).find(el => el.type === 'panel')!.props.dirty).toBe(false);
    expect(content(root)).toContain('已选 PC01');
    await click(root, '移至此处');
    await click(root, '确认调整');
    expect(api.move).toHaveBeenLastCalledWith({ id: '51', version: 6, factoryId: '2', lineId: '3', bizDate: '2026-12-28' });
    expect(board.visible).toBe(true);
    expect(all(root).some(el => String(el.props.message).includes('已保存'))).toBe(true);
  });
  it('跨线预览拒绝重复产线，确认保留各线身份及原扩展字段', async () => {
    const { root, view, draft } = await mount();
    await view.showModal();
    Object.assign(draft(), params);
    await settle();
    await click(root, '增加候选线');
    draft().alternatives[0].lineId = params.lineId;
    await click(root, '试排');
    expect(api.previewCross).not.toHaveBeenCalled();
    draft().alternatives[0].lineId = '9';
    const placements = days.map((day, i) => ({ ...day, factoryId: '2', lineId: i ? '9' : '3', occupied: '0' }));
    api.previewCross.mockResolvedValue({ data: placements });
    api.splitCross.mockResolvedValue({ data: ['1', '2'] });
    await click(root, '试排');
    await click(root, '生成 2 张草稿');
    expect(api.splitCross).toHaveBeenCalledWith(
      {
        plan: { ...params, extensions: { memo: ['测试'] } },
        alternatives: [{ factoryId: '2', lineId: '9', capacity: '10' }],
        days: placements,
      },
      undefined
    );
    expect(api.split).not.toHaveBeenCalled();
  });
  it('产能按工厂和产线加载，批量停产跳过已有排产并保留更新版本', async () => {
    const root = node('root');
    const app = renderer.createApp(Capacity);
    for (const tag of ['form', 'form-item', 'button', 'range-picker', 'empty', 'alert', 'tag', 'space', 'modal', 'input-number'])
      app.component('a-' + tag, container(tag));
    const view = app.mount(root) as InstanceType<typeof Capacity>;
    dispose = () => app.unmount();
    view.showModal();
    await settle();
    const selects = all(root).filter((el) => el.type === 'selector');
    selects[0].props['onUpdate:value']('11');
    await settle();
    selects[1].props['onUpdate:value']('22');
    await settle();
    const form = all(root).find((el) => el.type === 'form')!;
    expect(form.props.model).toMatchObject({ factoryId: '11', lineId: '22' });
    const [startDate, endDate] = form.props.model.dates;
    api.capacities.mockResolvedValue({
      data: [
        { bizDate: startDate, occupied: '1', capacity: '8', working: true },
        { bizDate: endDate, occupied: '0', capacity: '5', id: '98', version: 7, working: true },
      ],
    });
    api.saveCapacity.mockResolvedValue({ data: 1 });
    await form.props.onFinish();
    await settle();
    expect(api.capacities).toHaveBeenCalledWith({ factoryId: '11', lineId: '22', startDate, endDate });
    const grid = all(root).find((el) => el.type === 'grid')!;
    grid.props.onLocalRows(grid.props['data-source']);
    grid.props['row-selection'].onChange([startDate, endDate]);
    all(root)
      .find((el) => el.type === 'amount')!
      .props['onUpdate:value']('0');
    await settle();
    await click(root, '填入所选（1）');
    api.capacities.mockResolvedValueOnce({ data: [
      { bizDate: startDate, occupied: '1', capacity: '8', working: true },
      { bizDate: endDate, occupied: '0', capacity: '0', id: '98', version: 8, working: true },
    ] });
    await click(root, '保存（1 天）');
    expect(api.saveCapacity).toHaveBeenCalledWith({
      factoryId: '11',
      lineId: '22',
      days: [{ bizDate: endDate, capacity: '0', id: '98', version: 7 }],
    });
  });
  it('从订单带入独立行，试排后原样提交每日结果和可写扩展值', async () => {
    const { root, view, draft } = await mount();
    await view.showModal(undefined, params.productionId);
    await settle();
    expect(draft().productionId).toBe(params.productionId);
    Object.assign(draft(), params);
    await settle();
    const form = all(root).find((el) => el.type === 'form')!;
    expect(form.props.model).toBe(draft());
    for (const field of all(form).filter((el) => el.type === 'form-item' && el.props.required !== undefined && el.props.required !== false)) {
      expect(form.props.model[field.props.name]).toBeTruthy();
    }
    await click(root, '试排');
    expect(api.split).not.toHaveBeenCalled();
    expect(content(root)).toContain('合计 15');
    await click(root, '生成 2 张草稿');
    expect(api.split).toHaveBeenCalledWith({ ...params, extensions: { memo: ['测试'] }, days }, undefined);
    expect(view.visible).toBe(true);
    expect(content(root)).toContain('已保存 2 张单据');
    expect(all(root).find(el => el.type === 'panel')!.props.dirty).toBe(false);
    expect(content(root)).not.toContain('生成 2 张草稿');
  });
  it('改产能使试排过期，新增权限撤回后不能提交', async () => {
    const { root, view, draft } = await mount();
    await view.showModal();
    await settle();
    Object.assign(draft(), params);
    await settle();
    await click(root, '试排');
    draft().capacity = '9';
    await settle();
    expect(content(root)).not.toContain('合计 15');
    expect(all(root).find((el) => el.type === 'button' && content(el) === '生成草稿')?.props.disabled).toBe(true);
    await click(root, '试排');
    denied.add('supplyScheduleCreate.capacity');
    await click(root, '生成 2 张草稿');
    expect(api.split).not.toHaveBeenCalled();
  });
  it('后到的旧试排请求不能覆盖已修改的排产量', async () => {
    const { root, view, draft } = await mount();
    await view.showModal();
    Object.assign(draft(), params);
    await settle();
    let resolve!: (result: { data: typeof days }) => void;
    api.preview.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    const wait = click(root, '试排');
    draft().quantity = '8';
    resolve({ data: days });
    await wait;
    expect(content(root)).not.toContain('合计 15');
    expect(all(root).find((el) => el.type === 'button' && content(el) === '生成草稿')?.props.disabled).toBe(true);
  });
  it('顺延拒绝锁定和同一天，只提交定位信息及目标日期', async () => {
    const { root, view, draft } = await mount();
    const record = { id: '9', version: 2, number: 'P-1', status: 'DRAFT', bizDate: '2026-12-28', scheduleLocked: false };
    expect(await view.showModal({ ...record, scheduleLocked: true })).toBe(false);
    await view.showModal(record);
    await settle();
    expect(all(root).find((el) => el.type === 'form')!.props.model).toBe(draft());
    draft().bizDate = record.bizDate;
    await settle();
    const blocked = all(root).find(el => el.type === 'button' && content(el) === '确认顺延')!;
    expect(blocked.props.disabled).toBe(true);
    await blocked.props.onClick();
    expect(api.shift).not.toHaveBeenCalled();
    draft().bizDate = '2026-12-30';
    api.detail.mockResolvedValueOnce({ data: { ...record, version: 4, bizDate: '2026-12-31' } });
    await settle();
    await click(root, '确认顺延');
    expect(api.shift).toHaveBeenCalledWith({ id: '9', version: 2, bizDate: '2026-12-30' });
    expect(api.detail).toHaveBeenCalledWith('9');
    expect(view.visible).toBe(true);
    expect(draft().bizDate).toBe('2026-12-31');
    expect(all(root).find(el => el.type === 'panel')!.props.dirty).toBe(false);
    draft().bizDate = '2027-01-02';
    api.shift.mockResolvedValueOnce({ data: '2027-01-03' });
    api.detail.mockResolvedValueOnce({ data: { ...record, version: 5, bizDate: '2027-01-03' } });
    await settle();
    await click(root, '确认顺延');
    expect(api.shift).toHaveBeenLastCalledWith({ id: '9', version: 4, bizDate: '2027-01-02' });
    expect(draft().bizDate).toBe('2027-01-03');
  });
});
