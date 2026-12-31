import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { TableOperator, useDefaultColumnVisibility } from '/@/test-utils/reference-layout';
import { defineComponent, h, ssrContextKey, reactive } from 'vue';
import * as runtime from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { CostRow } from '/@/api/business/cost/cost-model';
import ReferenceValues from '/@/components/business/design/reference-values.vue';
import List from '../list.vue';
import Detail from '../form.vue';
import ShareList from '../share/list.vue';
import ShareForm from '../share/form.vue';

const api = vi.hoisted(() => ({
  page: vi.fn(),
  detail: vi.fn(),
  history: vi.fn(),
  confirm: vi.fn(),
  revoke: vi.fn(),
  saveNote: vi.fn(),
  resetChanges: vi.fn(),
  restore: vi.fn(),
  exportExcel: vi.fn(),
  push: vi.fn(),
  references: vi.fn(),
  resources: new Set<string>(),
  layout: 'ready',
  wages: vi.fn(),
  denied: new Set<string>(),
}));
const share = vi.hoisted(() => ({
  page: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  append: vi.fn(),
  adjust: vi.fn(),
  recalculate: vi.fn(),
  reset: vi.fn(),
  opened: vi.fn(),
}));
vi.mock('/@/api/business/cost/cost-api', () => ({ costApi: api }));
vi.mock('/@/api/business/cost/share/share-api', () => ({ costShareApi: share }));
vi.mock('/@/api/business/workpay/sheet/sheet-api', () => ({ workpayApi: { page: api.wages } }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.references }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({
    columns: { value: [] }, filters: { value: {} },
    schema: { value: api.layout === 'loading' ? undefined : { appearance: { hidden: api.layout === 'hidden' ? ['wageNumber'] : [] } } },
    layoutStale: { value: api.layout === 'stale' },
  }),
  useDesign: () => ({
    schema: { value: {} }, patch: { value: {} }, fields: { value: [] }, values: { value: {} }, initial: { value: {} },
    shown: () => true, opened: share.opened, reset: share.reset,
  }),
  fieldIssue: () => undefined,
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: () => undefined,
  useRowColumns: () => ({ columns: () => [], missing: () => undefined, patch: () => false }),
}));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-slot.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: defineComponent({
  setup: (_, { attrs }) => () => h('report-note', attrs),
}) }));
vi.mock('/@/components/business/report-note/notes', () => ({
  useReportNote: () => ({
    columns: { value: [] },
    params: (input: object) => input,
    reset: () => undefined,
  }),
}));
vi.mock('/@/lib/session-response', () => ({
  readSaveFailure: (error: { code?: number }) => error, captureSession: () => ({}), isCurrentSession: () => true,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), info: vi.fn(), warning: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk(), warning: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  ArrowLeftOutlined: () => null,
  ReloadOutlined: () => null,
  SearchOutlined: () => null,
  DownloadOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/components/business/design/source-filter.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({
        columns: [{ dataIndex: 'ext_7', title: '跟单', headerFilterGroup: 'mpsOrder', headerQuery: 'resize' }],
        display: () => '制单跟单甲',
      });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: api.resources,
    hasPermission: (code: string) => !api.denied.has(code),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: api.push }), useRoute: () => route }));
const route = reactive({ path: '/business/cost/list', query: {} as { mpsId?: string } });
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({
        resetChanges: api.resetChanges,
        captureScroll: () => api.restore,
        requestClose: () => {
          if (attrs.open) (attrs.onClose as () => void)();
          return true;
        },
      });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: () => attrs.onClose })] : []);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots }) {
      useDefaultColumnVisibility(attrs);
      return () => {
        const rows = (attrs.dataSource || attrs['data-source']) as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string; companyDisplay?: (row: object) => string }[];
        return h(
          'table',
          attrs,
          rows.flatMap((record) => columns.map((column) =>
            column.companyDisplay?.(record) ?? slots.bodyCell?.({ record, column, text: record[column.dataIndex] })
          ))
        );
      };
    },
  }),
}));
function client(component: unknown, path: string) {
  const target = component as Record<string, unknown>;
  if (target.render || !target.ssrRender) return;
  const filename = fileURLToPath(new URL(path, import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  // 内存渲染器没有 DOM 的 style 属性，页签切换由 active-key 断言。
  target.render = new Function('Vue', rendered.code)({ ...runtime, vShow: {} });
}
client(List, '../list.vue');
client(Detail, '../form.vue');
client(ShareList, '../share/list.vue');
client(ShareForm, '../share/form.vue');
client(ReferenceValues, '../../../../components/business/design/reference-values.vue');

const first: CostRow = { id: '9007199254741051', number: 'ZD-01', version: 0, revision: 0, canOperate: true, confirmed: false };
const second = { ...first, id: '9007199254741052', number: 'ZD-02' };
const sheet = {
  id: '9007199254741687', version: 0, number: 'FT-01', date: '2026-12-30', subject: '管理费',
  status: 'DRAFT', expense: '88.00', byQuantity: true, adjustment: '0.00', projects: [],
};
const trial = {
  ...first,
  totalAmount: '10.00000000',
  unitCost: '0.00000011',
  issues: [],
  fingerprint: 'ct',
  lines: [{ kind: '面料', kindCode: 'Issue', sourceId: '9007199254741111', sourceNo: 'LD-1', price: '35.00000' }],
};
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  api.denied = reactive(new Set<string>());
  api.layout = 'ready';
  api.resources.clear();
  api.references.mockImplementation(async (path: string, params: { ids?: string; view: string }) => ({
    data: {
      columns: [{ code: 'ext_1', label: '批注' }],
      rows: (params.ids?.split(',') ?? []).map((id) => ({ id, values: { ext_1: [path.split('/')[3], params.view, id].join('/') } })),
    },
  }));
  route.query = {};
  api.page.mockResolvedValue({ data: { list: [first, second], total: 2 } });
  api.detail.mockResolvedValue({ data: trial });
  api.history.mockResolvedValue({ data: [{ ...trial, confirmed: true, revision: 1, operatorName: '操作甲' }] });
  share.page.mockResolvedValue({ data: { list: [sheet], total: 1 } });
  share.detail.mockResolvedValue({ data: { ...sheet } });
  share.create.mockResolvedValue({ data: sheet.id });
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});
async function mount(shareList = false) {
  const app = renderer.createApp(shareList ? ShareList : List);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'spin',
    'row',
    'form',
    'form-item',
    'button',
    'space',
    'tag',
    'radio-group',
    'radio-button',
    'input',
    'alert',
    'empty',
    'select',
    'select-option',
    'checkbox',
    'range-picker',
    'card',
    'tabs',
    'tab-pane',
    'textarea',
    'typography-text',
    'pagination',
    'date-picker',
    'col',
    'input-number',
    'radio',
    'popover',
    'popconfirm',
  ])
    app.component('a-' + name, name === 'select' ? defineComponent({
      inheritAttrs: false,
      setup: (_, { slots, attrs }) => () => h('a-select', attrs, [
        ...(slots.default?.() ?? []),
        ...((attrs.options as object[] | undefined) ?? []).flatMap((option) => slots.option?.(option) ?? []),
      ]),
    }) : container('a-' + name));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!;
  const select = async (rows: CostRow[]) => {
    find('table').props.rowSelection.onChange(rows.map((r) => r.id));
    await settle();
  };
  return { root, find, select };
}

it('试算明细按大小写严格分开生产退料与外协退料，历史单独读当前制单资料', async () => {
  api.resources.add('mpsOrder').add('supplyRefund').add('cooperationRefund');
  const lines = [
    { kindCode: 'Refund', sourceNo: '退料', sourceId: '401' },
    { kindCode: 'refund', sourceNo: '退料', sourceId: '402' },
    { kindCode: 'refund', sourceNo: '退料' },
    { kindCode: 'REFUND', sourceNo: '退料', sourceId: '403' },
  ];
  api.detail.mockResolvedValue({ data: { ...trial, lines } });
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  await settle();
  expect(api.references).toHaveBeenCalledTimes(2);
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/supplyRefund/references', { view: 'detail', ids: '401' });
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/cooperationRefund/references', { view: 'detail', ids: '402' });
  expect(content(find('panel'))).toContain('supplyRefund/detail/401');
  expect(content(find('panel'))).toContain('cooperationRefund/detail/402');
  const table = all(find('panel')).find((item) => item.type === 'table')!;
  const fields = table.props.columns.filter((column: { reference?: boolean }) => column.reference);
  expect(fields[0].companyDisplay(lines[1])).toBe('—');
  expect(fields[1].companyDisplay(lines[0])).toBe('—');
  expect(fields[1].companyDisplay(lines[2])).toBe('—');
  expect(fields[1].companyDisplay(lines[3])).toBe('—');
  find('a-tabs').props.onChange('history');
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/mpsOrder/references', { view: 'detail', ids: first.id });
  expect(content(find('panel'))).toContain('mpsOrder/detail/' + first.id);
  expect(content(find('panel'))).not.toContain('supplyRefund/detail/');
});
it.each(['mpsCostLine.sourceNo', 'mpsCostLine.kindCode', 'supply:issue:query', 'supplyIssue.number'])('缺少 %s 时不加载关联领料资料', async (denied) => {
  api.denied.add(denied);
  api.resources.add('supplyIssue');
  const { root, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  await settle();
  expect(api.references).not.toHaveBeenCalled();
});
it('动态制单列展示、排序与导出沿用授权后的已查条件，取消排序不留旧列', async () => {
  const { root, find } = await mount();
  expect(content(root)).toContain('制单跟单甲');
  const table = find('table').props;
  table.query.headerSort = { field: 'ext_7', asc: false };
  table.onQueryChange();
  await settle();
  expect(api.page.mock.lastCall?.[0]).toMatchObject({ pageNum: 1, sourceSort: 'ext_7', sourceAsc: false });
  await click(root, '导出');
  expect(api.exportExcel).toHaveBeenCalledWith(api.page.mock.lastCall?.[0]);
  table.query.headerSort = undefined;
  table.onQueryChange();
  await settle();
  expect(api.page.mock.lastCall?.[0].sourceSort).toBeUndefined();
});
it.each(['mps:order:export', 'mps:cost:export'])('缺少 %s 时仍能试算，隐藏导出入口', async (denied) => {
  api.denied.add(denied);
  const { root } = await mount();
  expect(content(root)).toContain('试算详情');
  expect(content(root)).not.toContain('导出');
});

it('实时试算保留精度，确认只提交回读的版本和指纹，成功刷新列表', async () => {
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  expect(all(find('panel')).find((n) => n.type === 'operator')!.props['table-id']).toBe(31291);
  expect(content(find('panel'))).toContain('0.00000011');
  expect(content(find('panel'))).not.toContain('35.00000');
  expect(api.history).not.toHaveBeenCalled();
  api.detail.mockResolvedValueOnce({ data: { ...trial, confirmed: true, revision: 4, version: 1 } });
  await click(root, '确认成本');
  expect(api.confirm).toHaveBeenCalledWith({ id: first.id, version: 0, revision: 0, fingerprint: 'ct' });
  expect(api.page).toHaveBeenCalledTimes(2);
  expect(find('panel').props.open).toBe(true);
  expect(content(find('panel'))).toContain('已确认');
  expect(find('table').props.rowSelection.selectedRowKeys).toEqual([first.id]);
  expect(api.restore).toHaveBeenCalledTimes(1);
  await click(root, '撤销确认');
  expect(api.revoke).toHaveBeenCalledWith({ id: first.id, version: 1, revision: 4 });
  expect(find('panel').props.open).toBe(false);
});
it('确认成功但明细回读失败保留窗口，旧核算版本不能再次确认', async () => {
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  api.detail.mockRejectedValueOnce(new Error('读取失败'));
  await click(root, '确认成本');
  expect(find('panel').props.open).toBe(true);
  expect(find('a-alert').props.message).toContain('制单成本已确认');
  expect(content(find('panel'))).not.toContain('确认成本');
  expect(api.confirm).toHaveBeenCalledTimes(1);
});
it('独立备注保存刷新后选中原制单，已被筛除时不落到其他制单', async () => {
  const { find, select } = await mount();
  await select([second]);
  const note = { version: 0, extensions: { ext_1: ['待确认'] } };
  await find('report-note').props.save(note);
  expect(api.saveNote).toHaveBeenCalledWith({ id: second.id, ...note });
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [{ ...second, note: { ...note, version: 3 } }, first] } });
  await find('report-note').props['refresh-after-save']();
  await settle();
  expect(find('report-note').props.row).toMatchObject({ id: second.id, note: { version: 3 } });
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [first] } });
  await find('report-note').props['refresh-after-save']();
  await settle();
  expect(find('report-note').props.row).toBeUndefined();
});
const postedWage = { id: '9007199254741689', number: 'GZ-01', month: '2026-12', employeeId: '88', status: 'POSTED', amount: '80.0000', version: 4 };
const confirmedCost = (row: CostRow) => ({
  id: row.id, number: row.number, version: 3, revision: 2, totalQuantity: '8', totalAmount: '24.00', confirmed: true,
});
async function newShare() {
  share.page.mockResolvedValueOnce({ data: { list: [], total: 0 } });
  const mounted = await mount(true);
  const { root, find } = mounted;
  await click(root, '新建');
  const field = (label: string, control: string) => {
    // 单头摘要和重算页签均标注“分摊依据”，仅定位含实际编辑控件的表单项。
    const controls = all(find('panel'))
      .filter((el) => el.type === 'a-form-item' && el.props.label === label)
      .flatMap((item) => all(item).filter((el) => el.type === control));
    expect(controls, label + '应有一个可编辑的' + control).toHaveLength(1);
    return controls[0];
  };
  field('归属日期', 'a-date-picker').props['onUpdate:value'](sheet.date);
  field('费用科目', 'a-input').props['onUpdate:value'](' 管理费 ');
  field('待摊费用（不含工资）', 'a-input-number').props['onUpdate:value'](sheet.expense);
  await settle();
  return { ...mounted, field };
}
it.each(['personnel:employee:query', 'personnelEmployee.name'])('没有 %s 时不提供工资选择，仍可生成普通待摊单', async (denied) => {
  api.resources.add('workpaySheet');
  api.denied.add(denied);
  const { root, find } = await newShare();
  expect(all(find('panel')).some((el) => el.type === 'a-form-item' && el.props.label === '本月已结转工资单')).toBe(false);
  await click(root, '生成待摊单');
  expect(share.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ expense: sheet.expense }));
  expect(share.create.mock.calls[0][0].wageId).toBeUndefined();
  expect(api.wages).not.toHaveBeenCalled();
  expect(api.references).not.toHaveBeenCalled();
});
it('工资单与已确认制单分别读取候选列表及已选详情，按制单主键展示项目，提交只保留引用键', async () => {
  api.resources.add('workpaySheet').add('mpsOrder');
  const wage = postedWage;
  api.wages.mockResolvedValue({ data: { list: [wage] } });
  const { root, find, field } = await newShare();
  const picker = field('本月已结转工资单', 'a-select');
  picker.props.onDropdownVisibleChange(true);
  await picker.props.onFocus();
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/workpaySheet/references', { view: 'list', ids: wage.id });
  expect(picker.props.options).toMatchObject([{ label: wage.number, value: wage.id }]);
  expect(content(picker)).toContain('workpaySheet/list/' + wage.id);
  picker.props.onChange(wage.id, picker.props.options[0]);
  picker.props.onDropdownVisibleChange(false);
  await settle();
  await settle();
  expect(content(find('panel'))).toContain('workpaySheet/detail/' + wage.id);
  const saved = { ...sheet, wageNumber: wage.number, wageId: wage.id, wageAmount: '80' };
  share.detail.mockResolvedValueOnce({ data: saved });
  await click(root, '生成待摊单');
  expect(share.create.mock.calls[0][0]).toMatchObject({ wageId: wage.id, extensions: {} });
  expect(JSON.stringify(share.create.mock.calls[0][0])).not.toContain('ext_1');
  expect(content(find('panel'))).toContain(wage.number);
  expect(content(find('panel'))).toContain('workpaySheet/detail/' + wage.id);
  find('a-tabs').props.onChange('append');
  await settle();
  field('项目来源', 'a-radio-group').props['onUpdate:value'](true);
  await settle();
  const order = field('制单', 'a-select');
  api.page.mockResolvedValueOnce({ data: { list: [confirmedCost(first), confirmedCost(second)], total: 2 } });
  order.props.onDropdownVisibleChange(true);
  await order.props.onFocus();
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledWith('/admin/pageFields/mpsOrder/references', { view: 'list', ids: first.id + ',' + second.id });
  expect(content(order)).toContain('mpsOrder/list/' + second.id);
  api.detail.mockResolvedValueOnce({ data: { ...confirmedCost(second), canOperate: true, changed: false } });
  await order.props.onChange(second.id, order.props.options[1]);
  expect(api.detail).toHaveBeenLastCalledWith(second.id);
  order.props.onDropdownVisibleChange(false);
  await settle();
  await settle();
  expect(content(find('panel'))).toContain('mpsOrder/detail/' + second.id);
  const project = { id: '991', mpsId: second.id, number: second.number };
  share.detail.mockResolvedValueOnce({ data: { ...saved, version: 2, projects: [project, { id: '992', project: second.number }] } });
  await click(find('panel'), '追加项目');
  expect(share.append).toHaveBeenCalledExactlyOnceWith({ id: sheet.id, version: 0, projects: [{ mpsId: second.id }] });
  api.references.mockClear();
  find('a-tabs').props.onChange('update');
  await settle();
  await settle();
  expect(api.references).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/mpsOrder/references', { view: 'detail', ids: second.id });
  expect(content(find('panel'))).toContain('mpsOrder/detail/' + second.id);
  expect(find('panel').props.dirty).toBe(false);
  expect(JSON.stringify(find('panel').props.draft)).not.toContain('ext_1');
});
it('分摊详情不从工资单号或独立项目名称推断来源主键，也不绕过项目引用字段权限', async () => {
  api.resources.add('workpaySheet').add('mpsOrder');
  api.denied.add('costShareProject.mpsId');
  share.detail.mockResolvedValueOnce({ data: {
    ...sheet, wageNumber: '仅名称', projects: [{ id: '901', mpsId: first.id, number: first.number }, { id: '902', project: first.number }],
  } });
  const { root, select } = await mount(true);
  await select([sheet]);
  await click(root, '详情');
  await settle();
  expect(api.references).not.toHaveBeenCalled();
});
it('分摊列表只读取已核验工资单的动态字段，不按单号或分摊单号猜主键，也不显示工资金额', async () => {
  api.resources.add('workpaySheet');
  const wageId = '9007199254746841';
  const rows = [
    { ...sheet, wageId, wageNumber: 'GZ-01', wageAmount: '977.38' },
    { ...sheet, id: '61', wageNumber: '无工资主键' },
    { ...sheet, id: '62', wageId: '901' },
    { ...sheet, id: '63', wageId, wageNumber: 'GZ-01' },
  ];
  share.page.mockResolvedValueOnce({ data: { list: rows, total: rows.length } });
  const { find } = await mount(true);
  await settle();
  const table = find('table');
  expect(api.references).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/workpaySheet/references', { view: 'list', ids: wageId });
  expect(content(table)).toContain('GZ-01');
  expect(content(table)).toContain('workpaySheet/list/' + wageId);
  expect(content(table)).not.toContain('无工资主键');
  expect(content(table)).not.toContain('977.38');
  const field = table.props.columns.find((c: { reference?: boolean }) => c.reference);
  expect(field.companyDisplay(rows[1])).toBe('—');
  expect(field.companyDisplay(rows[2])).toBe('—');
  expect(share.detail).not.toHaveBeenCalled();
});
it.each(['loading', 'stale', 'hidden'])('分摊单公司布局为 %s 时不展示或请求工资单资料', async (state) => {
  api.resources.add('workpaySheet');
  api.layout = state;
  const row = { ...sheet, wageId: '912', wageNumber: 'GZ-92' };
  share.page.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
  const { find } = await mount(true);
  await settle();
  expect(content(find('table'))).not.toContain(row.wageNumber);
  expect(api.references).not.toHaveBeenCalled();
});
it.each(['personnel:employee:query', 'personnelEmployee.name'])('没有 %s 时分摊列表和详情均不显示工资来源', async (denied) => {
  api.resources.add('workpaySheet');
  api.denied.add(denied);
  const row = { ...sheet, wageId: '911', wageNumber: 'GZ-91' };
  share.page.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
  // 模拟权限改变前的旧详情，不能仅隐藏动态字段而保留工资单号和金额。
  share.detail.mockResolvedValueOnce({ data: { ...row, wageAmount: '678.91' } });
  const { root, select, find } = await mount(true);
  await settle();
  expect(content(find('table'))).not.toContain(row.wageNumber);
  expect(api.references).not.toHaveBeenCalled();
  await select([row]);
  await click(root, '详情');
  await settle();
  expect(share.detail).toHaveBeenCalledWith(row.id);
  expect(find('panel').props.open).toBe(true);
  expect(content(find('panel'))).not.toContain(row.wageNumber);
  expect(content(find('panel'))).not.toContain('678.91');
  expect(api.references).not.toHaveBeenCalled();
});
it.each(['workpay:sheet:query', 'workpaySheet.employeeId', 'costShare.wageId', 'costShare.wageNumber', 'costShare.wageAmount'])(
  '已有工资单缺少 %s 时列表和详情禁止加载动态字段', async (denied) => {
    api.resources.add('workpaySheet');
    api.denied.add(denied);
    const row = { ...sheet, wageId: '911', wageNumber: 'GZ-91', wageAmount: '10.00' };
    share.page.mockResolvedValueOnce({ data: { list: [row], total: 1 } });
    share.detail.mockResolvedValueOnce({ data: row });
    const { root, select, find } = await mount(true);
    expect(content(find('table'))).not.toContain(row.wageNumber);
    await select([sheet]);
    await click(root, '详情');
    await settle();
    expect(find('panel').props.open).toBe(true);
    expect(content(find('panel'))).not.toContain(row.wageNumber);
    expect(api.references).not.toHaveBeenCalled();
  }
);
it('新建分摊单原位回填单号和主键，继续编辑只更新当前版本且重建基线', async () => {
  const { root, find, field } = await newShare();
  expect(find('panel').props.dirty).toBe(true);
  await click(root, '生成待摊单');
  expect(share.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    date: sheet.date, subject: '管理费', expense: sheet.expense,
  }));
  expect(share.detail).toHaveBeenCalledWith(sheet.id);
  expect(find('panel').props.open).toBe(true);
  expect(find('panel').props.title).toBe('FT-01');
  expect(find('panel').props.dirty).toBe(false);
  expect(find('panel').props.navigation.position).toBe('1 / 1');
  field('备注', 'a-textarea').props['onUpdate:value']('已核对');
  await settle();
  share.detail.mockResolvedValueOnce({ data: { ...sheet, version: 5, remark: '已核对', extensions: { ext_1: ['甲'] } } });
  await click(find('panel'), '保存');
  expect(share.update).toHaveBeenCalledWith(expect.objectContaining({ id: sheet.id, version: 0, remark: '已核对' }));
  expect(share.reset).toHaveBeenLastCalledWith(expect.objectContaining({ extensions: { ext_1: ['甲'] } }), false, true);
  expect(share.opened).not.toHaveBeenCalled();
  expect(find('panel').props.dirty).toBe(false);
  field('备注', 'a-textarea').props['onUpdate:value']('');
  await settle();
  share.detail.mockResolvedValueOnce({ data: { ...sheet, version: 6, status: 'APPROVED' } });
  await click(find('panel'), '保存');
  expect(share.update).toHaveBeenLastCalledWith(expect.objectContaining({ id: sheet.id, version: 5, remark: '' }));
  expect(share.create).toHaveBeenCalledTimes(1);
  expect(api.restore).toHaveBeenCalledTimes(3);
  expect(api.resetChanges).toHaveBeenCalledTimes(4);
  expect(find('panel').props.open).toBe(true);
  expect(content(find('panel'))).not.toContain('保存');
});
it('分摊追加、调账、重算保留当前页签并使用回读版本和最新项目主键', async () => {
  const { root, find, field } = await newShare();
  await click(root, '生成待摊单');
  const changeTab = async (key: string) => {
    find('a-tabs').props.onChange(key);
    await settle();
  };
  await changeTab('append');
  field('项目名称', 'a-input').props['onUpdate:value']('备料');
  field('制造数量', 'a-input-number').props['onUpdate:value']('2');
  field('分摊前成本', 'a-input-number').props['onUpdate:value']('10.0001');
  await settle();
  const project = { id: '9007199254741888', project: '备料', quantity: '2', cost: '10.0001' };
  const appended = { ...sheet, version: 3, projects: [project] };
  share.detail.mockResolvedValueOnce({ data: appended });
  await click(find('panel'), '追加项目');
  expect(share.append).toHaveBeenCalledWith({ id: sheet.id, version: 0, projects: [{ project: '备料', quantity: '2', cost: '10.0001' }] });
  expect(find('a-tabs').props['active-key']).toBe('append');
  expect(find('panel').props.draft.projects[0].id).toBe(project.id);
  expect(find('panel').props.dirty).toBe(false);
  expect(field('项目名称', 'a-input').props.value).toBeUndefined();
  await changeTab('adjust');
  field('调整额（覆盖原调账，调减填负数）', 'a-input-number').props['onUpdate:value']('-5');
  field('调账原因', 'a-textarea').props['onUpdate:value'](' 核减 ');
  await settle();
  const adjusted = { ...appended, adjustment: '-5.00', reason: '核减', version: 4 };
  share.detail.mockResolvedValueOnce({ data: adjusted });
  await click(find('panel'), '调账');
  expect(share.adjust).toHaveBeenCalledWith({ id: sheet.id, version: 3, adjustment: '-5', reason: '核减' });
  expect(find('a-tabs').props['active-key']).toBe('adjust');
  expect(find('panel').props.dirty).toBe(false);
  expect(field('调账原因', 'a-textarea').props.value).toBe('核减');
  await changeTab('recalculate');
  field('分摊依据', 'a-radio-group').props['onUpdate:value'](false);
  await settle();
  share.detail.mockResolvedValueOnce({ data: { ...adjusted, byQuantity: false, version: 6 } });
  await click(find('panel'), '重算');
  expect(share.recalculate).toHaveBeenCalledWith({ id: sheet.id, version: 4, byQuantity: false });
  expect(find('a-tabs').props['active-key']).toBe('recalculate');
  expect(find('panel').props.dirty).toBe(false);
  expect(find('panel').props.open).toBe(true);
});
it.each(['缺少主键', '回读失败', '主键不匹配'])('创建已成功但%s时禁止按原草稿重发或退出窗口', async (failure) => {
  const { find } = await newShare();
  if (failure === '缺少主键') share.create.mockResolvedValueOnce({ data: undefined });
  if (failure === '回读失败') share.detail.mockRejectedValueOnce({ code: 30005 });
  if (failure === '主键不匹配') share.detail.mockResolvedValueOnce({ data: { ...sheet, id: '10' } });
  expect(find('panel').props['save-changes']).toBeUndefined();
  const save = all(find('panel')).find((x) => x.type === 'a-button' && content(x).trim() === '生成待摊单')!.props.onClick;
  expect(await save()).toBe(false);
  await settle();
  expect(find('panel').props.open).toBe(true);
  expect(find('a-alert').props.message).toContain('已保存');
  expect(content(find('panel'))).not.toContain('生成待摊单');
  await save();
  expect(share.create).toHaveBeenCalledTimes(1);
  expect(share.detail).toHaveBeenCalledTimes(failure === '缺少主键' ? 0 : 1);
});
it('提示缺项、禁止确认，核算记录只读', async () => {
  api.detail.mockResolvedValue({ data: { ...trial, issues: ['缺价'] } });
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  expect(find('a-alert').props.message).toContain('1 项');
  const button = all(root).find((x) => x.type === 'a-button' && content(x).trim() === '确认成本')!;
  expect(button.props.disabled).toBe(true);
  await button.props.onClick();
  await settle();
  expect(api.confirm).not.toHaveBeenCalled();
  find('a-tabs').props.onChange('history');
  await settle();
  expect(api.history).toHaveBeenCalledWith(first.id);
  expect(content(find('panel'))).not.toContain('撤销确认');
  expect(find('a-select').props.options[0].label).toContain('操作甲');
});
it('结案归集与撤销在核算记录中分开显示', async () => {
  api.history.mockResolvedValue({
    data: [
      { ...trial, confirmed: false, collected: true, revision: 3 },
      { ...trial, confirmed: false, collected: false, revision: 2 },
      { ...trial, confirmed: true, revision: 1 },
    ],
  });
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '核算记录');
  const options = find('a-select').props.options;
  expect(options[0].label).toContain('结案归集');
  expect(options[1].label).toContain('撤销');
  expect(options[2].label).toContain('确认');
});
it('已确认记录可独立撤销，网络结果未知时关闭并回查', async () => {
  api.detail.mockResolvedValue({ data: { ...trial, confirmed: true, revision: 3, changed: true } });
  api.revoke.mockRejectedValue(new Error('断网'));
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  await click(root, '撤销确认');
  expect(api.revoke).toHaveBeenCalledExactlyOnceWith({ id: first.id, version: 0, revision: 3 });
  expect(api.page).toHaveBeenCalledTimes(2);
  expect(find('panel').props.open).toBe(false);
});
it('核算记录直接打开，无实时试算副作用', async () => {
  const { root, select } = await mount();
  await select([first]);
  await click(root, '核算记录');
  expect(api.history).toHaveBeenCalledWith(first.id);
  expect(api.detail).not.toHaveBeenCalled();
});
it('未授权不展示金额、历史或确认入口', async () => {
  api.denied.add('mpsCostLine.price');
  api.denied.add('mps:cost:history');
  api.denied.add('mpsCost.unitCost');
  const { root, select, find } = await mount();
  await select([first]);
  await click(root, '试算详情');
  for (const value of ['0.00000011', '35', '核算记录', '确认成本']) expect(content(find('panel'))).not.toContain(value);
  expect(api.history).not.toHaveBeenCalled();
});
it('按来源单主键追溯，当前制单筛选指导出所用的实际查询', async () => {
  route.query = { mpsId: first.id };
  const { root, select, find } = await mount();
  find('a-input').props['onUpdate:value']('未提交');
  await settle();
  await click(root, '导出');
  expect(api.exportExcel.mock.calls[0][0].mpsId).toBe(first.id);
  expect(api.exportExcel.mock.calls[0][0].keyword).toBeUndefined();
  await select([first]);
  await click(root, '试算详情');
  await click(find('panel'), 'LD-1');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/supply/issue/list', query: { usageId: '9007199254741111' } });
});
it('迟到响应不能覆盖新制单', async () => {
  let resolve = (_value: { data: CostRow }) => {};
  api.detail
    .mockReturnValueOnce(
      new Promise<{ data: CostRow }>((done) => {
        resolve = done;
      })
    )
    .mockResolvedValueOnce({ data: { ...trial, ...second, totalAmount: '42.12' } });
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '试算详情');
  find('panel').props.navigation.next();
  await settle();
  resolve({ data: trial });
  await settle();
  expect(content(find('panel'))).toContain('42.12');
});

it('只显示本月已过账、人员可见且金额可按分计入的工资，重复主键不取首行', async () => {
  api.resources.add('workpaySheet');
  const { field } = await newShare();
  const picker = field('本月已结转工资单', 'a-select');
  const rejected = [{ status: 'DRAFT' }, { month: '2026-11' }, { employeeId: undefined }, { amount: undefined },
    { amount: '0' }, { amount: '1.001' }, { number: ' ' }, { version: -1 }, { id: '0' }];
  api.wages.mockResolvedValueOnce({ data: { list: [
    ...rejected.map((patch, i) => ({ ...postedWage, id: String(900 + i), ...patch })), postedWage,
  ] } });
  picker.props.onDropdownVisibleChange(true);
  await picker.props.onFocus();
  await settle();
  await settle();
  expect(picker.props.options).toMatchObject([{ value: postedWage.id }]);
  expect(api.references).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/workpaySheet/references', { view: 'list', ids: postedWage.id });
  api.wages.mockResolvedValueOnce({ data: { list: [postedWage, { ...postedWage, number: 'GZ-02' }] } });
  await picker.props.onSearch('GZ');
  await settle();
  expect(picker.props.options).toEqual([]);
});

it('换月后工资旧候选与迟到响应均失效，重新搜索时沿用同一键也必须重新选', async () => {
  api.resources.add('workpaySheet');
  const { field } = await newShare();
  const picker = field('本月已结转工资单', 'a-select');
  const date = field('归属日期', 'a-date-picker');
  api.wages.mockResolvedValue({ data: { list: [postedWage] } });
  await picker.props.onFocus();
  await settle();
  const prior = picker.props.options[0];
  picker.props.onChange(postedWage.id, prior);
  await settle();
  expect(picker.props.value).toBe(postedWage.id);
  date.props['onUpdate:value']('2026-12-31');
  await settle();
  expect(picker.props.value).toBe(postedWage.id);
  let resolve!: (value: unknown) => void;
  api.wages.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const pending = picker.props.onSearch('GZ');
  await settle();
  expect(picker.props.options).toEqual([]);
  date.props['onUpdate:value']('2027-01-02');
  date.props['onUpdate:value'](sheet.date);
  resolve({ data: { list: [postedWage] } });
  await pending;
  await settle();
  expect(picker.props.options).toEqual([]);
  expect(picker.props.value).toBeUndefined();
  await picker.props.onFocus();
  await settle();
  picker.props.onChange(postedWage.id, prior);
  await settle();
  expect(picker.props.value).toBeUndefined();
  picker.props.onChange(postedWage.id, picker.props.options[0]);
  await settle();
  expect(picker.props.value).toBe(postedWage.id);
  api.denied.add('personnelEmployee.name');
  await settle();
  api.denied.clear();
  await settle();
  expect(field('本月已结转工资单', 'a-select').props.value).toBeUndefined();
  expect(field('费用科目', 'a-input').props.value).toContain('管理费');
});

async function appendFromOrder() {
  api.resources.add('mpsOrder');
  const form = await newShare();
  await click(form.root, '生成待摊单');
  form.find('a-tabs').props.onChange('append');
  await settle();
  const source = form.field('项目来源', 'a-radio-group');
  source.props['onUpdate:value'](true);
  await settle();
  const picker = form.field('制单', 'a-select');
  api.page.mockResolvedValue({ data: { list: [confirmedCost(first)] } });
  await picker.props.onFocus();
  await settle();
  return { ...form, picker, source };
}

it.each([
  { changed: true }, { changed: undefined }, { canOperate: false }, { confirmed: false }, { id: second.id },
  { number: '其他' }, { version: 4 }, { revision: 3 }, { totalAmount: undefined }, { totalQuantity: '0' },
])('原确认制单复查失效时不绑定、不显示其已选引用、不追加 %o', async (patch) => {
  const { find, picker } = await appendFromOrder();
  api.detail.mockResolvedValueOnce({ data: { ...confirmedCost(first), changed: false, canOperate: true, ...patch } });
  await picker.props.onChange(first.id, picker.props.options[0]);
  await settle();
  expect(picker.props.value).toBeUndefined();
  expect(content(find('panel'))).not.toContain('mpsOrder/detail/' + first.id);
  await click(find('panel'), '追加项目');
  expect(share.append).not.toHaveBeenCalled();
});

it('隐去成本及尚未确认的制单不应成为候选，切来源或撤权后旧核算响应不能重新绑定', async () => {
  const { field, source, picker } = await appendFromOrder();
  const old = picker.props.options[0];
  const confirmed = confirmedCost(first);
  api.page.mockResolvedValueOnce({ data: { list: [
    { ...confirmedCost(second), totalAmount: undefined }, { ...confirmed, confirmed: false }, confirmed,
  ] } });
  await picker.props.onSearch('ZD');
  await settle();
  expect(picker.props.options).toMatchObject([{ value: first.id }]);
  api.detail.mockClear();
  await picker.props.onChange(first.id, old);
  expect(api.detail).not.toHaveBeenCalled();
  let resolve!: (value: unknown) => void;
  api.detail.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const pending = picker.props.onChange(first.id, picker.props.options[0]);
  source.props['onUpdate:value'](false);
  source.props['onUpdate:value'](true);
  resolve({ data: { ...confirmed, changed: false, canOperate: true } });
  await pending;
  await settle();
  const fresh = field('制单', 'a-select');
  expect(fresh.props.value).toBeUndefined();
  expect(fresh.props.options).toEqual([]);
  await fresh.props.onFocus();
  await settle();
  api.detail.mockResolvedValueOnce({ data: { ...confirmed, changed: false, canOperate: true } });
  await fresh.props.onChange(first.id, fresh.props.options[0]);
  await settle();
  expect(fresh.props.value).toBe(first.id);
  api.denied.add('mpsCost.changed');
  await settle();
  api.denied.clear();
  await settle();
  expect(field('制单', 'a-select').props.value).toBeUndefined();
});
