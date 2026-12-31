import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '/@/views/business/srm/migration/form.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), resolve: vi.fn(), importBatch: vi.fn(), precheck: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/srm/migration/migration-api', () => ({ migrationApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (module: string, key: string) => !denied.has(module + '.' + key),
    canEditField: (module: string, key: string) => !denied.has(module + '.' + key + '.edit'),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({ code: 30004 }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(),
    ready: { value: true },
    problem: { value: '' },
    dirty: { value: false },
    validate: () => true,
    attach: (body: object) => ({ ...body, extensions: { memo: ['核对'] } }),
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('fields') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: container('tag') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: { ...container('grid'), methods: { reset: vi.fn() } },
}));

const id = '9007199254740993001';
const failed = { id: '111', lineNo: 4, result: 'FAILED', source: { sourceId: 'X', name: '原档案' }, difference: '映射冲突' };
const saved = {
  id,
  batchNo: 'M-1',
  version: 2,
  state: 'CHECKED',
  objectType: 'SCORE',
  totalCount: 2,
  successCount: 0,
  skipCount: 1,
  failCount: 1,
  lines: [failed, { id: '222', lineNo: 9, result: 'SKIPPED' }],
};
let dispose: () => void;
afterEach(() => {
  dispose();
  denied.clear();
});
async function mount(data?: object) {
  api.detail.mockResolvedValue({ data });
  const root = node('root');
  const app = renderer.createApp(Form);
  app.component('CopyOutlined', container('copy'));
  for (const key of [
    'skeleton',
    'form',
    'form-item',
    'input',
    'button',
    'space',
    'alert',
    'tabs',
    'tab-pane',
    'pagination',
    'modal',
    'date-picker',
    'empty',
    'textarea',
  ])
    app.component('a-' + key, container(key));
  const vm = app.mount(root) as InstanceType<typeof Form>;
  dispose = () => app.unmount();
  await vm.showModal(data ? id : undefined);
  await settle();
  return {
    root,
    by: (type: string) => all(root).filter((item) => item.type === type),
    button: (text: string) => all(root).find((item) => item.type === 'button' && content(item).trim() === text),
  };
}
describe('批次详情授权和状态流转', () => {
  it('预检前拒绝缺少必填列新增授权', async () => {
    denied.add('srmMigrationCreate.sourceTime.edit');
    const { by } = await mount();
    expect(by('panel')[0].props.open).toBe(false);
    expect(api.precheck).not.toHaveBeenCalled();
  });
  it('按来源模板预检，保留公司动态列和低于整档粒度的标记', async () => {
    const { by, root } = await mount();
    api.precheck.mockResolvedValue({ data: { ...saved, objectType: 'RECONCILE' } });
    by('input')[0].props['onUpdate:value']('M-1');
    by('enum')[0].props['onUpdate:value']('YIZHI');
    by('enum')[1].props['onUpdate:value']('RECONCILE');
    by('date-picker')[0].props['onUpdate:value']('2026-12-29 12:00:00');
    await settle();
    by('textarea')[0].props['onUpdate:value']('源业务键\t源更新时间\t仅整档状态\t原分类别名\n0001\t2026-12-29 10:00:00\t是\t网纱');
    await click(root, '预检并查看差异');
    expect(api.precheck).toHaveBeenCalledWith({
      batchNo: 'M-1',
      sourceSystem: 'YIZHI',
      objectType: 'RECONCILE',
      templateVersion: 'SRM-1',
      cutoffTime: '2026-12-29 12:00:00',
      lines: [{ sourceId: '0001', sourceTime: '2026-12-29 10:00:00', wholeOnly: true, categoryAlias: '网纱' }],
      extensions: { memo: ['核对'] },
    });
    expect(by('tab-pane').map((item) => item.props.tab)).toContain('待同步');
    expect(api.importBatch).not.toHaveBeenCalled();
  });
  it('预检登记批次后回填版本异常时停留并阻止重发', async () => {
    const { by, button } = await mount();
    api.precheck.mockClear().mockResolvedValueOnce({ data: { ...saved, objectType: 'RECONCILE', version: undefined } });
    by('input')[0].props['onUpdate:value']('M-1');
    by('enum')[0].props['onUpdate:value']('YIZHI');
    by('enum')[1].props['onUpdate:value']('RECONCILE');
    by('date-picker')[0].props['onUpdate:value']('2026-12-29 12:00:00');
    await settle();
    by('textarea')[0].props['onUpdate:value']('源业务键\t源更新时间\t仅整档状态\t原分类别名\n0001\t2026-12-29 10:00:00\t是\t网纱');
    await settle();
    expect(by('panel')[0].props['save-changes']).toBeUndefined();
    const submit = button('预检并查看差异')!.props.onClick;
    expect(await submit()).toBe(false);
    await settle();
    expect(by('panel')[0].props.open).toBe(true);
    expect(by('alert')[0].props.message).toContain('批次已登记');
    await submit();
    expect(api.precheck).toHaveBeenCalledTimes(1);
  });
  it('旧衣智对账只在对应来源下可选，粘贴数据后不能误切来源或对象', async () => {
    const { by } = await mount();
    const source = () => by('enum')[0].props;
    const object = () => by('enum')[1].props;
    expect(object()['hidden-option']).toContain('RECONCILE');
    source()['onUpdate:value']('YIZHI');
    object()['onUpdate:value']('RECONCILE');
    await settle();
    expect(object()['hidden-option']).toEqual([]);
    by('textarea')[0].props['onUpdate:value']('源业务键');
    await settle();
    expect(source().disabled).toBe(true);
    expect(object().disabled).toBe(true);
    by('textarea')[0].props['onUpdate:value']('');
    await settle();
    source()['onUpdate:value']('WEAVER');
    source().onChange('WEAVER');
    await settle();
    expect(object().value).toBeUndefined();
    expect(object()['hidden-option']).toContain('RECONCILE');
  });
  it('异常清单按可见原因分组，切换筛选保留原行键', async () => {
    const other = { ...failed, id: '112', difference: '缺少源编号或更新时间' };
    const { root, by } = await mount({ ...saved, lines: [...saved.lines, other], failCount: 2 });
    by('tabs')[0].props['onUpdate:activeKey']('failed');
    await settle();
    await click(root, '映射冲突（1）');
    expect(by('grid')[0].props['data-source']).toEqual([failed]);
    await click(root, '重置筛选');
    expect(by('grid')[0].props['data-source']).toEqual([failed, other]);
    denied.add('srmMigration.difference');
    await settle();
    expect(content(root)).not.toContain('映射冲突');
  });
  it('异常定位到选中业务行，更新后沿用新版本并再次检查评分免审权', async () => {
    denied.add('srmMigration.name');
    const { root, button, by } = await mount(saved);
    expect(button('确认导入')?.props.disabled).toBe(true);
    const grid = by('grid')[0];
    expect(grid.props.columns.map((c: { dataIndex: string }) => c.dataIndex)).not.toContain('name');
    grid.props.onRowsChange(saved.lines);
    await settle();
    by('grid')[0].props.rowSelection.onChange([failed.id]);
    await settle();
    await click(root, '跳过异常行');
    const result = { ...saved, version: 3, skipCount: 2, failCount: 0, lines: [] };
    api.resolve.mockResolvedValue({ data: result });
    by('textarea')[0].props['onUpdate:value'](' 证据不足 ');
    await settle();
    await click(root, '确定');
    expect(api.resolve).toHaveBeenCalledWith(saved, failed.id, '证据不足');
    await click(root, '确认导入');
    denied.add('srm:migration:exempt');
    await click(root, '确定');
    expect(api.importBatch).not.toHaveBeenCalled();
    denied.clear();
    api.importBatch.mockResolvedValue({ data: { ...result, state: 'IMPORTED' } });
    await click(root, '确定');
    expect(api.importBatch).toHaveBeenCalledWith(result);
    expect(button('确认导入')).toBeUndefined();
  });
});
