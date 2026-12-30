import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ReviewList from '/@/views/business/srm/review/list.vue';
import { useDefaultColumnVisibility } from '/@/test-utils/reference-layout';
import ReviewForm from '/@/views/business/srm/review/form.vue';
import Retry from '/@/views/business/srm/incident/components/retry.vue';
import type { ReviewTask } from '/@/api/business/srm/review/review-model';

const mocks = vi.hoisted(() => ({
  retry: vi.fn(),
  page: vi.fn(),
  detail: vi.fn(),
  batch: vi.fn(),
  keep: vi.fn(),
  score: vi.fn(),
  application: vi.fn(),
  scan: vi.fn(),
  warning: vi.fn(),
  denied: new Set<string>(),
}));
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/business/srm/review/list', query: {} }), useRouter: () => ({}) }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  Modal: {},
  message: { success: vi.fn(), warning: mocks.warning },
}));
vi.mock('@ant-design/icons-vue', () => ({ ReloadOutlined: () => null, SearchOutlined: () => null }));
vi.mock('/@/api/business/srm/review/review-api', () => ({
  reviewApi: { queryPage: mocks.page, queryDetail: mocks.detail, batchKeep: mocks.batch, keep: mocks.keep, scan: mocks.scan },
}));
vi.mock('/@/lib/axios', () => ({ postRequest: mocks.retry, getRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: (error: unknown) => error }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canViewField: (resource: string, key: string) => !mocks.denied.has(key) && !mocks.denied.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ detail: (_id: string, show: () => void) => show() });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline') }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    dirty: ref(false),
    patch: ref({}),
    load: vi.fn(),
    ready: { value: true },
    problem: { value: '' },
    validate: () => true,
    attach: (item: object) => ({ ...item, extensions: { note: ['依据'] } }),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: container('boolean') }));
vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: container('enumTag') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('tools') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ requestClose: () => true });
      return () => (ctx.attrs.open ? h('panel', ctx.attrs, [...ctx.slots.default!(), ...ctx.slots.footer!()]) : null);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      useDefaultColumnVisibility(ctx.attrs);
      return () =>
        h(
          'table',
          ctx.attrs,
          (ctx.attrs['data-source'] as ReviewTask[]).length ? [] : ctx.slots.emptyText?.()
        );
    },
  }),
}));
vi.mock('/@/views/business/srm/score/form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ showModal: mocks.score, showApplication: mocks.application, requestClose: () => true });
      return () => null;
    },
  }),
}));

// Vitest 的服务端构建缺少浏览器 render，在内存渲染器上编译原始模板。
for (const [name, view] of Object.entries({ list: ReviewList, form: ReviewForm, '../incident/components/retry': Retry })) {
  const component = view as unknown as Record<string, unknown>;
  if (component.render || !component.ssrRender) continue;
  const filename = fileURLToPath(new URL('../' + name + '.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)(VueRuntime);
}
const task: ReviewTask = {
  id: '90071992547409931',
  relationId: '90071992547409911',
  center: 'DEV',
  status: 'PENDING',
  kind: 'PERIOD',
  version: 7,
  canKeep: true,
  canScore: true,
};
const first: ReviewTask = { ...task, id: '90071992547409932', kind: 'FIRST', version: 3, canKeep: false };
let cleanup: (() => void) | undefined;
async function mount(props = {}) {
  const app = renderer.createApp(ReviewList, props);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'form',
    'empty',
    'row',
    'form-item',
    'button',
    'radio-group',
    'radio-button',
    'tabs',
    'tab-pane',
    'tag',
    'card',
    'textarea',
    'skeleton',
    'space',
    'alert',
    'result',
    'pagination',
    'popconfirm',
  ])
    app.component('a-' + tag, container(tag));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!.props;
  const button = (name: string) => all(root).find((el) => el.type === 'button' && content(el) === name)!.props;
  const select = (ids: string[]) => find('table')['row-selection'].onChange(ids);
  return { root, find, button, select };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.denied.clear();
  mocks.page.mockResolvedValue({ data: { list: [task, first], total: 2 } });
  mocks.detail.mockResolvedValue({ data: task });
});
afterEach(() => cleanup?.());

describe('评估任务交互', () => {
  it('异常中心只重发一个待处理任务，不触发全公司补扫，超时刷新核对', async () => {
    mocks.page.mockResolvedValue({ data: { list: [{ ...task, noticeFailed: true }], total: 1 } });
    mocks.retry.mockRejectedValue({ code: 30004 });
    const { root, find, select } = await mount({ incident: 'noticeFailed' });
    expect(content(root)).not.toContain('补建任务并重发提醒');
    expect(mocks.page).toHaveBeenCalledWith(expect.objectContaining({ noticeFailed: true, status: 'PENDING' }));
    select([task.id]);
    await settle();
    const confirm = find('popconfirm').onConfirm;
    await Promise.all([confirm(), confirm()]);
    expect(mocks.retry).toHaveBeenCalledExactlyOnceWith('/admin/srm/review/retries', { id: task.id, version: task.version });
    expect(mocks.scan).not.toHaveBeenCalled();
    expect(mocks.warning).toHaveBeenCalledWith('请求结果未知，请刷新核对后再操作');
    expect(mocks.page).toHaveBeenCalledTimes(2);
  });
  it('异常中心缺少来源权限时不回退全量查询', async () => {
    mocks.denied.add('srm:review:exceptions');
    await mount({ incident: 'unclaimed' });
    expect(mocks.page).not.toHaveBeenCalled();
  });
  it('嵌入页缺少父记录查看权时不会改查全部任务', async () => {
    mocks.denied.add('relationId');
    const { find } = await mount({ relationId: task.relationId });
    expect(mocks.page).not.toHaveBeenCalled();
    expect(find('alert').message).toContain('查看权限');
  });
  it('切换配置异常依次查待认领、提醒失败，独立确认公司补扫', async () => {
    const { find } = await mount();
    await find('tabs').onChange('exception');
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith(expect.objectContaining({ unclaimed: true, status: 'PENDING' }));
    await find('radio-group').onChange({ target: { value: 'noticeFailed' } });
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith(expect.objectContaining({ noticeFailed: true, status: 'PENDING' }));
    expect(mocks.page.mock.lastCall?.[0].unclaimed).toBeUndefined();
    mocks.scan.mockResolvedValue({ data: { processed: 3, failed: 1, sent: 2 } });
    await find('popconfirm').onConfirm();
    expect(mocks.scan).toHaveBeenCalledOnce();
    expect(mocks.warning).toHaveBeenCalledWith('已处理 3 条，发送提醒 2 条，失败 1 条');
  });
  it('供货受限时保留历史评估记录，选中任务后也不能发起评估或批量保持原评分', async () => {
    const { root, select } = await mount({ archiveId: '90071992547409919', supplyBlocked: true });
    select([task.id, first.id]);
    await settle();
    expect(content(root)).toContain('详情');
    expect(content(root)).not.toMatch(/发起评估|保持原评分/);
    expect(mocks.page).toHaveBeenCalledWith(expect.objectContaining({ archiveId: '90071992547409919' }));
  });
  it('来源评分申请号失权时，含旧主键的任务列表和详情都不开放申请入口', async () => {
    const row = { ...task, applicationId: '91' };
    mocks.denied.add('srmScore.applicationId');
    mocks.page.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    mocks.detail.mockResolvedValueOnce({ data: row });
    const { root, select } = await mount({ archiveId: '90071992547409919' });
    select([row.id]);
    await settle();
    expect(content(root)).not.toContain('查看评分申请');
    await click(root, '详情');
    expect(mocks.detail).toHaveBeenCalledOnce();
    expect(content(root)).not.toContain('查看评分申请');
    expect(mocks.application).not.toHaveBeenCalled();
  });
  it('供货受限时可按权查阅来源申请，任务详情不能发起新评估或保持原分', async () => {
    const row = { ...task, applicationId: '91' };
    mocks.page.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    mocks.detail.mockResolvedValueOnce({ data: row });
    const { root, select } = await mount({ archiveId: '90071992547409919', supplyBlocked: true });
    select([row.id]);
    await settle();
    await click(root, '详情');
    expect(content(root)).not.toMatch(/发起评估|保持原评分/);
    await click(root, '查看评分申请及差异');
    expect(mocks.application).toHaveBeenCalledExactlyOnceWith(row.applicationId);
    expect(mocks.score).not.toHaveBeenCalled();
    expect(mocks.keep).not.toHaveBeenCalled();
  });
  it('保留父档范围，额外条件可重置，嵌入页没有公司补扫', async () => {
    const { root, find } = await mount({ archiveId: '90071992547409919' });
    expect(content(root)).not.toContain('补建任务并重发提醒');
    await find('filters').onApplyDefaults({ kind: 'FIRST', overdue: 'false' }, '{"field":["0"]}');
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ archiveId: '90071992547409919', kind: 'FIRST', overdue: false, extensionFilter: '{"field":["0"]}' })
    );
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ archiveId: '90071992547409919', kind: undefined, overdue: undefined, extensionFilter: undefined })
    );
  });
  it('待评分通过工具栏发起指定组合与中心的评估，未选和多选均不能误操作', async () => {
    const { button, select, find } = await mount();
    expect(mocks.page).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING' }));
    expect(button('发起评估').disabled).toBe(true);
    expect(find('table').columns).not.toContainEqual(expect.objectContaining({ key: 'actions' }));
    select([task.id, first.id]);
    await settle();
    expect(button('发起评估').disabled).toBe(true);
    await button('发起评估').onClick();
    expect(mocks.score).not.toHaveBeenCalled();
    select([task.id]);
    await settle();
    expect(button('发起评估').disabled).toBe(false);
    await button('发起评估').onClick();
    await settle();
    expect(mocks.score).toHaveBeenCalledWith(task.relationId, 'DEV');
    expect(mocks.keep).not.toHaveBeenCalled();
  });
  it('空待办、无匹配结果和无异常分别提示，未逾期条件也计入筛选', async () => {
    mocks.page.mockResolvedValue({ data: { list: [], total: 0 } });
    const { find, root } = await mount();
    expect(find('empty').description).toContain('全部评估');
    await find('filters').onApplyDefaults({ overdue: 'false' });
    await settle();
    expect(find('empty').description).toContain('重置');
    await click(root, '重置');
    await find('tabs').onChange('exception');
    await settle();
    expect(find('empty').description).toContain('待认领');
  });
  it('批量确认前检查数量与依据，提交锁防连点，混选按原行展示成功和失败', async () => {
    const { root, select, find, button } = await mount();
    select([task.id]);
    await settle();
    expect(content(root)).not.toContain('批量保持');
    select([task.id, first.id]);
    await settle();
    await click(root, '批量保持原评分（2）');
    expect(find('alert').message).toContain('有 1 条首次评分或在审任务');
    const panel = all(root).find((el) => el.type === 'panel')!;
    const columnKeys = () => all(panel).find((el) => el.type === 'table')!.props.columns.map((column: { dataIndex: string }) => column.dataIndex);
    const reasonField = () => all(panel).find((el) => el.type === 'form-item' && el.props.label === '保持依据')!.props;
    expect(columnKeys().slice(0, 2)).toEqual(['center', 'archiveName']);
    await click(root, '确认保持 2 条');
    expect(mocks.batch).not.toHaveBeenCalled();
    expect(reasonField().help).toBe('请填写 1 至 500 字的保持依据');
    expect(mocks.warning).not.toHaveBeenCalled();
    find('textarea')['onUpdate:value'](' 保持依据 ');
    await settle();
    expect(reasonField().help).toBeUndefined();
    mocks.batch.mockResolvedValue({
      data: [
        { id: first.id, success: false, message: '首次评分' },
        { id: task.id, success: true, message: '已保持' },
      ],
    });
    const action = button('确认保持 2 条').onClick;
    await Promise.all([action(), action()]);
    await settle();
    expect(mocks.batch).toHaveBeenCalledExactlyOnceWith([
      { id: task.id, version: 7, reason: '保持依据' },
      { id: first.id, version: 3, reason: '保持依据' },
    ]);
    expect(find('alert').message).toBe('已保持 1 条，未确认成功 1 条');
    expect(columnKeys().slice(0, 3)).toEqual(['success', 'center', 'archiveName']);
    expect(mocks.page).toHaveBeenCalledTimes(2);
  });
  it('详情可按原任务和中心发起评估，已有保持依据时不能跳转', async () => {
    const { root, find, select } = await mount();
    select([task.id]);
    await settle();
    await click(root, '详情');
    const panel = all(root).find((el) => el.type === 'panel')!;
    const action = () => all(panel).find((el) => el.type === 'button' && content(el) === '发起评估')!.props;
    find('textarea')['onUpdate:value']('沿用原分');
    await settle();
    expect(action().disabled).toBe(true);
    action().onClick();
    await settle();
    expect(mocks.score).not.toHaveBeenCalled();
    find('textarea')['onUpdate:value']('');
    await settle();
    await click(panel, '发起评估');
    expect(mocks.score).toHaveBeenCalledExactlyOnceWith(task.relationId, task.center);
    expect(mocks.keep).not.toHaveBeenCalled();
  });
  it('详情复核已在审时不再允许保持或发起评分', async () => {
    mocks.detail.mockResolvedValueOnce({ data: { ...task, inApproval: true } });
    const { root, select } = await mount();
    select([task.id]);
    await settle();
    await click(root, '详情');
    const panel = all(root).find((el) => el.type === 'panel')!;
    expect(all(panel).filter((el) => el.type === 'button').map(content)).toEqual(['关闭']);
    expect(all(panel).find((el) => el.type === 'alert')?.props.message).toContain('评分审批中');
  });
  it('保持成功后原位显示最新任务，禁止再次提交', async () => {
    const { root, find, select } = await mount();
    select([task.id]);
    await settle();
    await click(root, '详情');
    find('textarea')['onUpdate:value']('复核');
    await settle();
    mocks.keep.mockResolvedValueOnce({ data: [{ id: task.id, success: true }] });
    mocks.detail.mockResolvedValueOnce({ data: { ...task, version: 10, canKeep: false, archiveName: '回读档案' } });
    const panel = all(root).find((el) => el.type === 'panel')!;
    await click(panel, '保持原评分');
    expect(mocks.detail).toHaveBeenCalledTimes(2);
    expect(mocks.detail).toHaveBeenLastCalledWith(task.id);
    expect(content(panel)).toContain('回读档案');
    expect(panel.props.dirty).toBe(false);
    expect(all(panel).filter((el) => el.type === 'button').map(content)).toEqual(['关闭']);
  });
  it('单条保持携带动态说明，写结果未知时留窗核对，不自动重试', async () => {
    const { root, find, select } = await mount();
    select([task.id]);
    await settle();
    await click(root, '详情');
    find('textarea')['onUpdate:value']('复核');
    await settle();
    mocks.keep.mockRejectedValue({ code: 30004 });
    await click(all(root).find((el) => el.type === 'panel')!, '保持原评分');
    expect(mocks.keep).toHaveBeenCalledExactlyOnceWith({ id: task.id, version: 7, reason: '复核', extensions: { note: ['依据'] } });
    expect(find('alert').message).toBe('请求结果未知，请刷新核对后再操作');
    expect(mocks.page).toHaveBeenCalledTimes(2);
    const panel = all(root).find((el) => el.type === 'panel')!;
    expect(all(panel).filter((el) => el.type === 'button').map(content)).toEqual(['关闭']);
  });
  it('权限收窄的账号不能通过常用条件恢复隐藏列筛选', async () => {
    mocks.denied.add('center');
    mocks.denied.add('srm:review:batchKeep');
    const { root, select, find } = await mount();
    await find('filters').onApplyDefaults({ center: 'DEV' });
    expect(mocks.page).toHaveBeenLastCalledWith(expect.objectContaining({ center: undefined }));
    select([task.id, first.id]);
    await settle();
    expect(content(root)).not.toContain('批量保持');
    expect(content(root)).not.toContain('发起评估');
  });
});
