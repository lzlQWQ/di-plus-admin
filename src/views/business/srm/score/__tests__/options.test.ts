import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ArchiveScores from '/@/views/business/srm/score/components/archive-scores.vue';
import Applications from '/@/views/business/srm/score/components/applications.vue';
import ScoreList from '/@/views/business/srm/score/list.vue';

const api = vi.hoisted(() => ({ queryPage: vi.fn(), applications: vi.fn(), showModal: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/api/business/srm/score/score-api', () => ({ scoreApi: api }));
vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) =>
      !api.denied.has(key) && ['srm:score:query', 'srm:score:submit', 'srm:score:approve', 'srm:relation:query', 'system:user:query'].includes(key),
    canViewField: (_: string, key: string) => !api.denied.has(key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, Modal: {}, message: {} }));
vi.mock('@ant-design/icons-vue', () => ({ ReloadOutlined: () => null, SearchOutlined: () => null }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('heading') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('company') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: container('boolean') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('user') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('tools') }));
vi.mock('/@/views/business/srm/score/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose, emit }) {
      expose({ requestClose: () => true, showModal: api.showModal });
      return () => h('score-form', { onSaved: () => emit('reloadList') });
    },
  }),
}));
// 模拟 Ant 的展开列表头。保留实际 RecordTable，覆盖业务页、通用表头和结构列之间的插槽传递。
const table = defineComponent({
  setup(_, { attrs, slots }) {
    return () => {
      const rows = attrs.dataSource as object[];
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        slots.expandedRowRender && h('expand-header', slots.headerCell?.({ column: { title: [''] }, title: [''] })),
        ...columns.map((column) => slots.headerCell?.({ column })),
        rows.length ? slots.expandedRowRender?.({ record: rows[0] }) : slots.emptyText?.(),
      ]);
    };
  },
});
let dispose: (() => void) | undefined;
async function mount(mine: boolean | 'tabs' = false) {
  const app = mine === 'tabs' ? renderer.createApp(ScoreList) : mine ? renderer.createApp(Applications, { mine }) : renderer.createApp(ArchiveScores);
  app.component('a-tabs', container('tabs'));
  app.component('a-tab-pane', container('tab-pane'));
  app.component('a-result', container('result'));
  for (const tag of ['input', 'alert', 'form', 'row', 'form-item', 'button', 'card', 'empty', 'space', 'tag', 'pagination'])
    app.component('a-' + tag, container(tag));
  app.component('a-table', table);
  const root = node('root');
  app.mount(root);
  dispose = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((item) => item.type === type)!;
  return { root, find };
}
beforeEach(() => {
  vi.clearAllMocks();
  api.denied.clear();
  api.queryPage.mockResolvedValue({ data: { list: [], total: 0 } });
  api.applications.mockResolvedValue({ data: { list: [], total: 0 } });
});
afterEach(() => dispose?.());

describe('分类评分列表', () => {
  it('展开列表头保留为空，不输出数组、重复分组或受限字段，展开后正常显示中心分值', async () => {
    api.denied.add('supplyScore');
    api.queryPage.mockResolvedValue({ data: { list: [{ id: '1', relationId: '21', devScore: '7.5', supplyScore: '9.5' }], total: 1 } });
    const { find } = await mount();
    expect(content(find('expand-header'))).toBe('');
    const text = content(find('table'));
    expect(text).toContain('供方名称');
    expect(text).toContain('开发分');
    expect(text).toContain('7.5');
    expect(text).not.toMatch(/评分信息|供应链分|9\.5|\[""\]/);
  });
  it('更多筛选折叠仍保留其他分类，重置时清除并回到第一页，人员字段无权时不挂载选项', async () => {
    api.denied.add('realName');
    const { root, find } = await mount();
    expect(find('empty').props.description).toContain('供货组合与交接');
    await click(root, '更多筛选');
    expect(find('user')).toBeUndefined();
    find('boolean').props['onUpdate:value'](false);
    await click(root, '收起筛选');
    expect(content(root)).toContain('更多筛选（1）');
    await find('form').props.onFinish();
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ primaryFlag: false }));
    expect(find('empty').props.description).toContain('重置');
    await click(root, '重置');
    expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, primaryFlag: undefined }));
  });
  it.each([
    [false, '未匹配生效规则'],
    [true, '缺少评分规则查看权'],
  ] as const)('未匹配规则时按字段权限提示原因，隐藏规则字段为 %s', async (hidden, reason) => {
    if (hidden) api.denied.add('ruleId');
    api.queryPage.mockResolvedValue({ data: { list: [{ id: '1', relationId: '21', allowedCenters: [] }], total: 1 } });
    const { root, find } = await mount();
    find('table').props.rowSelection.onChange(['1']);
    await settle();
    const button = all(root).find((n) => n.type === 'button' && content(n) === '发起评分')!;
    expect(button.props.disabled).toBe(true);
    expect(button.props.title).toContain(reason);
    expect(content(root)).toContain(reason);
    if (hidden) expect(content(root)).not.toContain('未匹配生效规则');
  });
  it('评分仅对未在审批的授权中心发起', async () => {
    const row = { id: '1', relationId: '21', ruleId: '8', allowedCenters: ['DEV', 'SUPPLY'], pendingCenters: ['DEV'] };
    api.queryPage.mockResolvedValue({ data: { list: [row], total: 1 } });
    const { root, find } = await mount();
    find('table').props.rowSelection.onChange(['1']);
    await settle();
    await click(root, '发起评分');
    expect(api.showModal).toHaveBeenCalledExactlyOnceWith('21', 'SUPPLY');
  });
  it('审批末页办结后回退到有效页，始终限定本人待审批', async () => {
    const { root, find } = await mount(true);
    expect(find('empty').props.description).toContain('需要您审批');
    await find('pagination').props.onChange(2, find('pagination').props['page-size']);
    expect(api.applications).toHaveBeenNthCalledWith(2, expect.objectContaining({ pageNum: 2, mine: true, status: 'PENDING' }));
    expect(api.applications).toHaveBeenNthCalledWith(3, expect.objectContaining({ pageNum: 1, mine: true, status: 'PENDING' }));
    await click(root, '重置');
    expect(api.applications).toHaveBeenLastCalledWith(expect.objectContaining({ mine: true, status: 'PENDING' }));
  });
  it('评分送审后返回申请和待我审批页签分别刷新，待我审批保持本人待办范围', async () => {
    const { root, find } = await mount('tabs');
    expect(all(root).some((el) => el.props.tab === '待我审批')).toBe(true);
    api.applications.mockClear();
    find('score-form').props.onSaved();
    await settle();
    await find('tabs').props.onChange('mine');
    expect(api.applications).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mine: true, status: 'PENDING' }));
    await find('tabs').props.onChange('requests');
    expect(api.applications).toHaveBeenLastCalledWith(expect.objectContaining({ mine: undefined, status: undefined }));
    await find('tabs').props.onChange('mine');
    expect(api.applications).toHaveBeenCalledTimes(2);
  });
  it.each(['srm:score:approve', 'status'])('缺少 %s 时不显示待我审批，也不查本人待办', async (key) => {
    api.denied.add(key);
    const { root, find } = await mount('tabs');
    expect(all(root).some((el) => el.props.tab === '待我审批')).toBe(false);
    await find('tabs').props.onChange('mine');
    expect(api.applications).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mine: undefined }));
  });
});
