import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { TableOperator } from '/@/test-utils/reference-layout';
import { h, defineComponent, effectScope, ref, ssrContextKey } from 'vue';
import { all, node, renderer, container, click, content, settle, type TestNode } from '/@/test-utils/renderer';
import SupplierPicker from '/@/components/business/srm/supplier-picker.vue';
import { useCategoryGroup, useEvaluationReferences, usePartyReferences } from '/@/components/business/srm/references';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import SelectionList from '/@/views/business/srm/selection/list.vue';
import ReportTable from '/@/views/business/srm/selection/components/report-table.vue';
import {
  canSelect,
  canReadReport,
  drillQuery,
  supplierWebsite,
  type SelectionQuery,
  type Candidate,
  type PickerOptions,
} from '/@/api/business/srm/selection/selection-model';

const state = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), download: vi.fn(), picked: vi.fn(), blocked: new Set<string>(), session: true }));
const dynamic = vi.hoisted(() => new Set<string>());
vi.mock('/@/lib/axios', () => ({ postRequest: state.post, getRequest: state.get, getDownload: state.download }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    dynamicResources: dynamic,
    hasPermission: (key: string) => !state.blocked.has(key),
    canViewField: (resource: string, key: string) => !state.blocked.has(resource + '.' + key),
    permissionsReady: true,
  }),
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  getSessionGeneration: () => 1,
  isCurrentSession: () => state.session,
  isStaleSessionError: () => false,
  readSaveFailure: (error: unknown) => error,
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots }) {
      return () => h('panel', {}, [slots.default?.(), slots.footer?.({ close: vi.fn() })]);
    },
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('department') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('archive') }));
vi.mock('/@/views/business/srm/directory/components/category-select.vue', () => ({ default: container('category') }));

const id = '90071992547409931235';
const line = { lineNo: 1, categoryId: '100', mainName: '面料', firstName: '网布', categoryName: '网纱', state: 'FORMAL', grade: 'B', stamp: 'line' };
const normal: Candidate = { archiveId: id, code: 'PS001', name: '纺织甲', grade: 'B', warning: false, limited: false, stamp: 'first', lines: [line] };
const limited: Candidate = {
  ...normal,
  archiveId: '82',
  code: 'PS000',
  name: '纺织乙',
  grade: 'A',
  limited: true,
  lines: [{ ...line, state: 'LIMITED', grade: 'A', stateTime: '2026-12-01 08:00:00', restrictionReason: '交期延误' }],
};
const low: Candidate = {
  ...normal,
  archiveId: '83',
  code: 'PS002',
  grade: 'UNRATED',
  warning: true,
  lines: [{ ...line, grade: 'UNRATED', explanation: '等待首评' }],
};
let cleanup: (() => void) | undefined;
const element = (root: TestNode, type: string) => all(root).find((item) => item.type === type)?.props;
const rows = (root: TestNode) => element(root, 'table')!['data-source'] as Candidate[];
function mount(params?: SelectionQuery | 'list') {
  const app =
    params === 'list'
      ? renderer.createApp(SelectionList)
      : params
      ? renderer.createApp(ReportTable, { params })
      : renderer.createApp(SupplierPicker, { onSelect: state.picked });
  app.provide(ssrContextKey, { modules: new Set() });
  app.directive('privilege', {});
  for (const tag of [
    'form',
    'form-item',
    'row',
    'input',
    'button',
    'space',
    'alert',
    'tag',
    'pagination',
    'textarea',
    'empty',
    'tabs',
    'tab-pane',
    'radio-group',
    'card',
    'range-picker',
    'popconfirm',
  ])
    app.component('a-' + tag, container(tag));
  const root = node('root');
  const picker = app.mount(root) as InstanceType<typeof SupplierPicker>;
  cleanup = () => app.unmount();
  return { root, picker };
}
async function pick(options: Partial<PickerOptions> = {}) {
  const { root, picker } = mount();
  picker.showModal({ scene: 'PURCHASE', itemIds: id + ',' + id, ...options });
  await settle();
  async function choose(key: string) {
    const row = rows(root).find((r) => r.archiveId === key);
    element(root, 'table')!['custom-row'](row, 0).onClick({ detail: 1 });
    await settle();
  }
  return { root, picker, choose };
}
beforeEach(() => {
  dynamic.clear();
  state.session = true;
  state.blocked.clear();
  state.get.mockReset();
  state.post.mockReset().mockResolvedValue({ data: { enabled: true, strict: true, candidates: [limited, normal, low], conflicts: [] } });
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});
describe('选商组件', () => {
  it('批读供方和逐行分类，低等级确认保留供方原文、真实主键及复核戳', async () => {
    referenceBackend('partnerSupplier', 'partnerFactory', 'srmDirectory', 'srmProfile');
    state.blocked.add('partnerSupplier.ext_hidden');
    const { root, choose } = await pick();
    await settle();
    const columns = element(root, 'table')!.columns as ReferenceColumn<Candidate>[];
    const supplier = columns.find((column) => column.title === '供应商·标识');
    expect(supplier?.companyDisplay(low)).toBe('partnerSupplier-83');
    expect(columns.some((column) => column.title === '供应商·受限')).toBe(false);
    expect(state.get).toHaveBeenCalledWith('/admin/pageFields/srmDirectory/references', { ids: '100', view: 'list' });
    expect(state.get).not.toHaveBeenCalledWith('/admin/pageFields/partnerFactory/references', expect.anything());
    expect(rows(root).find((candidate) => candidate.archiveId === low.archiveId)).toEqual(low);
    await choose(low.archiveId);
    await settle();
    expect(content(root)).toContain('供应商·标识 partnerSupplier-83');
    expect(content(root)).toContain('供货分类·标识 srmDirectory-100');
    await click(root, '确认选用');
    expect(state.picked).toHaveBeenCalledWith({ ...low, confirmed: true, reason: undefined });
  });
  it('目标引用字段和来源查询权分别拒绝时均不读取该引用', async () => {
    referenceBackend('partnerSupplier', 'srmProfile', 'srmDirectory');
    state.blocked.add('srmSelection.archiveId');
    state.blocked.add('srm:directory:query');
    const { root } = await pick();
    await settle();
    expect(rows(root)).toHaveLength(3);
    expect(state.get).not.toHaveBeenCalled();
    expect(element(root, 'table')!.columns.some((column: { reference?: boolean }) => column.reference)).toBe(false);
  });
  it('切换分类后忽略旧请求迟到响应，清除旧选商结果', async () => {
    let resolve!: (value: unknown) => void;
    state.get
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      )
      .mockResolvedValueOnce({ data: { enabled: true, strict: true, candidates: [], conflicts: ['分类已暂停'] } });
    const { root, picker } = mount();
    picker.showModal({ scene: 'MATERIAL', materialCategoryId: '11' });
    picker.showModal({ scene: 'MATERIAL', materialCategoryId: '12' });
    await settle();
    resolve({ data: { enabled: true, strict: true, candidates: [normal], conflicts: [] } });
    await settle();
    expect(rows(root)).toHaveLength(0);
    expect(element(root, 'alert')?.description).toBe('分类已暂停');
  });
  it('整单保留重复长主键，限制组不能靠排序提前，B 级直接选中', async () => {
    const { root, choose } = await pick();
    expect(state.post).toHaveBeenCalledWith('/admin/srm/selection/previews', expect.objectContaining({ itemIds: [id, id] }));
    const query = element(root, 'table')!.query;
    query.headerSort = { field: 'code', asc: true };
    await settle();
    expect(rows(root).map((row) => row.code)).toEqual(['PS001', 'PS002', 'PS000']);
    query.headerSort = { field: 'grade', asc: false };
    await settle();
    expect(rows(root).map((row) => row.grade)).toEqual(['UNRATED', 'B', 'A']);
    await choose(id);
    expect(state.picked).toHaveBeenCalledWith(expect.objectContaining({ archiveId: id, confirmed: false, stamp: 'first' }));
  });
  it('未定级显示说明，明确确认后回传', async () => {
    const { root, choose } = await pick();
    await choose('83');
    expect(content(root)).toContain('等待首评');
    expect(state.picked).not.toHaveBeenCalled();
    await click(root, '确认选用');
    expect(state.picked).toHaveBeenCalledWith(expect.objectContaining({ confirmed: true }));
  });
  it('限制合作要求非空原因，已失效会话不得带回旧选择', async () => {
    const { root, choose } = await pick();
    await choose('82');
    const input = element(root, 'textarea')!;
    input['onUpdate:value']('  ');
    await settle();
    expect(all(root).find((n) => n.type === 'button' && content(n) === '确认选用')?.props.disabled).toBe(true);
    input['onUpdate:value'](' 已核实打样能力 ');
    await settle();
    state.session = false;
    await click(root, '确认选用');
    expect(state.picked).not.toHaveBeenCalled();
  });
  it('限制合作理由仅随对应候选返回', async () => {
    const { root, choose } = await pick();
    await choose('82');
    expect(content(root)).toContain('交期延误');
    expect(content(root)).toContain('2026-12-01 08:00:00');
    element(root, 'textarea')!['onUpdate:value'](' 急单 ');
    await settle();
    await click(root, '确认选用');
    expect(state.picked).toHaveBeenCalledWith(expect.objectContaining({ archiveId: '82', reason: '急单', confirmed: false }));
  });
  it('无理由权限阻断受限供方，建议模式无需填写', async () => {
    state.blocked.add('srmRelationChange.reason');
    state.blocked.add('srmRelation.stateTime');
    const { root, choose, picker } = await pick({ canReason: false });
    await choose('82');
    expect(content(root)).not.toContain('交期延误');
    expect(content(root)).not.toContain('2026-12-01 08:00:00');
    expect(element(root, 'textarea')).toBeUndefined();
    expect(element(root, 'alert')?.message).toContain('限制合作');
    picker.showModal({ scene: 'PURCHASE', suggestOnly: true });
    await settle();
    await choose('82');
    await click(root, '确认建议');
    expect(state.picked).toHaveBeenCalledWith(expect.objectContaining({ archiveId: '82', reason: undefined, confirmed: false }));
  });
  it('来源字段撤权后不请求候选，网址只允许 HTTP、HTTPS', async () => {
    state.blocked.add('srmScore.effectiveGrade');
    expect(canSelect('MATERIAL')).toBe(false);
    await pick();
    expect(state.post).not.toHaveBeenCalled();
    expect(supplierWebsite('https://shop.example.org/path')?.host).toBe('shop.example.org');
    for (const url of ['javascript:void(0)', 'file:///foo', 'https://fake.example@other.example', 'not an address'])
      expect(supplierWebsite(url)).toBeUndefined();
  });
});
function referenceBackend(...resources: string[]) {
  resources.forEach((key) => dynamic.add(key));
  state.get.mockImplementation(async (path: string, params: { ids?: string }) => {
    const resource = path.split('/')[3];
    return {
      data: {
        columns: [{ code: 'ext_mark', label: '标识' }, { code: 'ext_hidden', label: '受限' }],
        rows: (params.ids?.split(',') ?? []).map((id) => ({
          id, values: { ext_mark: resource + '-' + id, ext_hidden: '受限内容' },
        })),
      },
    };
  });
}

describe('关联档案只读投影', () => {
  it('评分申请、规则、组合与规范目录使用各自主键，不能复用评估行号，撤权立即失效', async () => {
    referenceBackend('srmScore', 'srmRules', 'srmRelation', 'srmDirectory');
    const visible = ref(true);
    const row = Object.freeze({ id: '1', relationId: '2', applicationId: '3', categoryId: '4', ruleId: '5' });
    const scope = effectScope();
    cleanup = () => scope.stop();
    const columns = scope.run(() => useEvaluationReferences({
      mode: 'score', view: 'detail', rows: () => [row], enabled: () => visible.value, field: () => true,
    }))!;
    await settle();
    await settle();
    for (const [name, key] of [['srmRelation', '2'], ['srmScore', '3'], ['srmDirectory', '4'], ['srmRules', '5']]) {
      expect(state.get).toHaveBeenCalledWith('/admin/pageFields/' + name + '/references', { view: 'detail', ids: key });
    }
    const old = columns.value.find((column) => column.title === '来源评分申请·标识');
    expect(old?.companyDisplay(row)).toBe('srmScore-3');
    visible.value = false;
    expect(columns.value).toHaveLength(0);
    expect(old?.companyDisplay(row)).toBe('—');
  });
  it('供货多选按关联次序展示，不用行号或分类路径回填缺失的条目', async () => {
    referenceBackend('srmDirectory');
    const row = { categoryIds: ['8', '手填', '2', '8'], categoryPath: '面料、原名、辅料、面料' };
    const scope = effectScope();
    cleanup = () => scope.stop();
    const columns = scope.run(() => useCategoryGroup({ rows: () => [row], ids: (item) => item.categoryIds, enabled: () => true }))!;
    await settle();
    await settle();
    expect(state.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/srmDirectory/references', { view: 'list', ids: '2,8' });
    expect(columns.value[0]?.companyDisplay(row)).toBe('srmDirectory-8、—、srmDirectory-2、srmDirectory-8');
    expect(row.categoryPath).toBe('面料、原名、辅料、面料');
    expect(row.categoryIds).toEqual(['8', '手填', '2', '8']);
  });
  it('供方类型被隐藏时不可转为跨类型查询，已知工厂仅送加工厂档案', async () => {
    referenceBackend('partnerSupplier', 'partnerFactory');
    const scope = effectScope();
    cleanup = () => scope.stop();
    const rows = [{ archiveId: '11', type: 2 as const }, { archiveId: '22', type: undefined }];
    const columns = scope.run(() => usePartyReferences({
      rows: () => rows, id: (row) => row.archiveId, type: (row) => row.type, enabled: () => true,
    }))!;
    await settle();
    await settle();
    expect(state.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/partnerFactory/references', { view: 'list', ids: '11' });
    expect(columns.value[0]?.companyDisplay(rows[1])).toBe('—');
  });
});

describe('管理报表', () => {
  it('以完整查询条件封存，保持字符串版本号，封存回看不带入实时筛选', async () => {
    const page = { data: { list: [{ id: '20', grade: 'B' }], total: 1 } };
    const scope = { report: 'DETAIL', scene: 'PURCHASE' } as const;
    const params = { ...scope, pageNum: 2, pageSize: 10, grade: 'B', headerFilters: [{ field: 'archiveName', value: '纺织' }] };
    state.get.mockResolvedValueOnce(page).mockResolvedValueOnce({ data: [{ ...scope, id, createTime: '2026-12-21 10:00:00' }] }).mockResolvedValue(page);
    state.post.mockResolvedValue({ data: id });
    const { root } = mount(params);
    await settle();
    const confirm = element(root, 'popconfirm')!.onConfirm;
    await Promise.all([confirm(), confirm()]);
    await settle();
    expect(state.post).toHaveBeenCalledExactlyOnceWith('/admin/srm/selection/editions', params);
    expect(state.get).toHaveBeenNthCalledWith(2, '/admin/srm/selection/editions', scope);
    expect(state.get).toHaveBeenLastCalledWith('/admin/srm/selection/page', { ...scope, pageNum: 1, pageSize: 10, editionId: id });
    expect(all(root).filter((item) => item.type === 'popconfirm')).toHaveLength(1);
    await click(all(root).find((item) => item.type === 'panel')!, '导出');
    expect(state.download).toHaveBeenCalledWith('/admin/srm/selection/exports', expect.objectContaining({ editionId: id }));
  });
  it.each([undefined, '93'])('封存响应 %s 找不到本次版本，不允许默认显示最近其他报表', async (created) => {
    const scope = { report: 'DETAIL', scene: 'PURCHASE' } as const;
    const page = { data: { list: [{ id: '20', grade: 'B' }], total: 1 } };
    state.get.mockResolvedValueOnce(page).mockResolvedValueOnce({ data: [{ ...scope, id, createTime: '2026-12-21 10:00:00' }] });
    state.post.mockResolvedValueOnce({ data: created });
    const { root } = mount({ ...scope, pageNum: 1, pageSize: 10 });
    await settle();
    await element(root, 'popconfirm')!.onConfirm();
    await settle();
    const panel = all(root).find((item) => item.type === 'panel')!;
    expect(element(panel, 'alert')?.message).toContain('报表已封存');
    expect(state.get).toHaveBeenCalledTimes(2);
    expect(all(panel).filter((item) => item.type === 'button').map(content)).not.toContain('导出');
    await element(root, 'popconfirm')!.onConfirm();
    expect(state.post).toHaveBeenCalledTimes(1);
  });
  it('封存版本不混入实时历史，分类下钻保留封存号，分类标识缺失拒绝放宽范围', () => {
    const version = { report: 'RATIO', editionId: id, groupBy: 'CATEGORY', pageNum: 1, pageSize: 10 } as const;
    const category = { mainName: '面料', firstName: '针织布', categoryId: '8', categoryName: '棉毛布' };
    const distribution = { ...version, report: 'DISTRIBUTION' } as const;
    for (const key of Object.keys(category)) {
      const partial = { ...category, [key]: undefined };
      expect(drillQuery(version, partial)).toBeUndefined();
      expect(drillQuery(distribution, { ...partial, grade: 'B' })).toBeUndefined();
    }
    expect(drillQuery(version, category)).toMatchObject({ editionId: id, report: 'DETAIL', scene: 'PURCHASE', ...category });
    expect(drillQuery(version, { ...category, categoryName: '原棉毛布' })).toMatchObject({ ...category, categoryName: '原棉毛布' });
    expect(drillQuery({ ...version, groupBy: 'FIRST' }, category)).toMatchObject({ mainName: '面料', firstName: '针织布' });
    expect(drillQuery({ ...version, groupBy: 'TOTAL' }, {})).toMatchObject({ editionId: id, report: 'DETAIL', scene: 'PURCHASE' });
    expect(drillQuery({ ...version, report: 'DETAIL', scene: 'PURCHASE' }, { sourceId: '855' })).toBeUndefined();
    expect(drillQuery(distribution, { ...category, grade: 'B' })).toMatchObject({ editionId: id, report: 'PARTNERS', grade: 'B', ...category });
    state.blocked.add('srm:selection:editions');
    expect(drillQuery(version, category)).toBeUndefined();
  });
  it('没有封存时间查看权时隐藏入口', async () => {
    state.blocked.add('srmSelection.occurTime');
    state.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { root } = mount({ report: 'RATIO', pageNum: 1, pageSize: 10 });
    await settle();
    expect(content(root)).not.toContain('封存');
    expect(state.get).toHaveBeenCalledTimes(1);
  });
  it('采购与物料分别判定来源权限，并分别识别面料和辅料授权', () => {
    state.blocked.add('order:fabricpurchase:query');
    expect(canReadReport('DETAIL', undefined, 'PURCHASE')).toBe(true);
    state.blocked.add('material:accessory:query');
    expect(canReadReport('RATIO', 'TOTAL')).toBe(false);
    expect(canReadReport('DETAIL', undefined, 'PURCHASE')).toBe(false);
    expect(canReadReport('HISTORY', undefined, 'MATERIAL')).toBe(true);
    state.blocked.add('materialItem.supplierName');
    expect(canReadReport('HISTORY', undefined, 'MATERIAL')).toBe(false);
    expect(canReadReport('DISTRIBUTION')).toBe(true);
  });
  it('分组及统计依赖字段分别授权，禁止从比例反推受限数据', () => {
    state.blocked.add('srmSelection.categoryId');
    expect(canReadReport('RATIO', 'TOTAL')).toBe(true);
    expect(canReadReport('RATIO', 'FIRST')).toBe(true);
    expect(canReadReport('RATIO', 'CATEGORY')).toBe(false);
    expect(canReadReport('DISTRIBUTION')).toBe(false);
    state.blocked.add('srmSelection.totalCount');
    expect(canReadReport('RATIO', 'TOTAL')).toBe(false);
    state.blocked.add('srmRelation.cooperationState');
    expect(canReadReport('DETAIL')).toBe(false);
  });
  it.each([
    { totalCount: 10, missedCount: 1, ratio: '10%' },
    { totalCount: 0, missedCount: 0, ratio: '无可选记录' },
  ])('沿用后端按事实计算的比例及空期文案 $ratio', async (sample) => {
    state.get.mockResolvedValue({ data: { list: [sample], total: 1 } });
    const { root } = mount({ report: 'RATIO', groupBy: 'TOTAL', pageNum: 1, pageSize: 10 });
    await settle();
    expect(element(root, 'table')!['data-source']).toEqual([sample]);
  });
  it('日期与表头组合筛选，重置清空，切页签后仅查对应统计', async () => {
    state.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { root } = mount('list');
    await settle();
    const table = element(root, 'table')!;
    table.query.headerFilters = [{ field: 'archiveName', value: '样本' }];
    element(root, 'range-picker')!.onChange(null, ['2026-03-01', '2026-04-01']);
    element(root, 'form')!.onSubmit();
    await settle();
    expect(state.get).toHaveBeenLastCalledWith(
      '/admin/srm/selection/page',
      expect.objectContaining({
        report: 'DETAIL',
        scene: 'MATERIAL',
        startDate: '2026-03-01',
        endDate: '2026-04-01',
        headerFilters: [{ field: 'archiveName', value: '样本' }],
      })
    );
    await click(root, '重置');
    expect(state.get.mock.lastCall?.[1]).toMatchObject({ scene: 'MATERIAL', headerFilters: [] });
    expect(state.get.mock.lastCall?.[1].startDate).toBeUndefined();
    element(root, 'tabs')!.onChange('RATIO');
    await settle();
    expect(state.get.mock.lastCall?.[1]).toMatchObject({ report: 'RATIO', groupBy: 'TOTAL' });
    expect(state.get.mock.lastCall?.[1].scene).toBeUndefined();
    element(root, 'tabs')!.onChange('DISTRIBUTION');
    await settle();
    expect(state.get.mock.lastCall?.[1]).toMatchObject({ report: 'DISTRIBUTION' });
    expect(element(root, 'range-picker')).toBeUndefined();
  });
  it('按加工厂分类下钻时切换供方身份并清除原供应商，重置仅清空条件和页码', async () => {
    state.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { root } = mount('list');
    await settle();
    element(root, 'tabs')!.onChange('DISTRIBUTION');
    await settle();
    element(root, 'pagination')!.onChange(3, 50);
    element(root, 'archive')!.onPick({ id });
    element(root, 'category')!.onChange('92', [{ id: '92', mainName: '加工厂' }]);
    await settle();
    expect(element(root, 'archive')!.kind).toBe('factory');
    element(root, 'form')!.onSubmit();
    await settle();
    expect(state.get.mock.lastCall?.[1]).toMatchObject({ mainName: '加工厂', categoryId: '92', archiveId: undefined, pageSize: 50 });
    await click(root, '重置');
    expect(state.get.mock.lastCall?.[1]).toMatchObject({ pageSize: 50, pageNum: 1, headerFilters: [] });
    expect(state.get.mock.lastCall?.[1].categoryId).toBeUndefined();
  });
  it('供货分类启用状态无权时不挂载不可用的分类选择器', async () => {
    state.blocked.add('srmDirectory.enabled');
    state.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { root } = mount('list');
    await settle();
    expect(element(root, 'category')).toBeUndefined();
    expect(element(root, 'table')).toBeDefined();
  });
  it('仅授权加工厂时等级分布使用加工厂档案及工艺分类', async () => {
    state.blocked.add('partner:supplier:query');
    state.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { root } = mount('list');
    await settle();
    expect(state.get.mock.lastCall?.[1]).toMatchObject({ report: 'DISTRIBUTION' });
    expect(element(root, 'archive')?.kind).toBe('factory');
    expect(element(root, 'category')?.['main-name']).toBe('加工厂');
  });
  const base: SelectionQuery = { report: 'DETAIL', scene: 'PURCHASE', pageNum: 1, pageSize: 10, grade: 'B' };
  it('按来源单行查完整过程，不沿用当前筛选，未授权不能下钻', () => {
    const row = { sourceId: id, lineId: '77', grade: 'B' };
    expect(drillQuery(base, row)).toEqual({ report: 'HISTORY', scene: 'PURCHASE', sourceId: id, lineId: '77', pageNum: 1, pageSize: 10 });
    state.blocked.add('srmSelection.sourceId');
    expect(drillQuery(base, row)).toBeUndefined();
  });
  it('按二级和等级查看原筛选范围内的去重名单', () => {
    const group = { ...base, report: 'DISTRIBUTION', state: 'LIMITED', importance: 1 } as const;
    const row = { categoryId: id, grade: 'UNRATED' };
    expect(drillQuery(group, row)).toMatchObject({ ...row, report: 'PARTNERS', state: 'LIMITED', importance: 1 });
    state.blocked.add('srmSelection.grade');
    expect(drillQuery(group, row)).toBeUndefined();
  });
  it('隐藏列不进入表格，导出传递完整查询条件', async () => {
    state.blocked.add('srmSelection.reason');
    state.get.mockResolvedValue({ data: { list: [{ id, grade: 'B' }], total: 1 } });
    const { root } = mount(base);
    await settle();
    const table = element(root, 'table')!;
    expect(table.columns.some((c: { dataIndex: string }) => c.dataIndex === 'reason')).toBe(false);
    table.query.headerFilters = [{ field: 'archiveName', value: '纺织' }];
    await table.onQueryChange();
    await settle();
    await click(root, '导出');
    expect(state.download).toHaveBeenCalledWith('/admin/srm/selection/exports', { ...base, headerFilters: table.query.headerFilters });
  });
  it('只授予比例查询时禁止加载明细', async () => {
    state.blocked.add('srm:selection:query');
    mount(base);
    await settle();
    expect(state.get).not.toHaveBeenCalled();
  });
});
