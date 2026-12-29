import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { defineComponent, h, ssrContextKey, reactive } from 'vue';
import * as runtime from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { CostRow } from '/@/api/business/cost/cost-model';
import List from '../list.vue';
import Detail from '../form.vue';

const api = vi.hoisted(() => ({
  page: vi.fn(),
  detail: vi.fn(),
  history: vi.fn(),
  confirm: vi.fn(),
  revoke: vi.fn(),
  exportExcel: vi.fn(),
  push: vi.fn(),
  denied: new Set<string>(),
}));
vi.mock('/@/api/business/cost/cost-api', () => ({ costApi: api }));
vi.mock('/@/components/business/design/modules', () => ({
  modules: { mpsOrder: { path: '/business/mps/order/list' }, supplyIssue: { permission: 'supply:issue', path: '/business/supply/issue/list' } },
}));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/report-note/notes', () => ({
  useReportNote: () => ({
    columns: { value: [] },
    params: (input: object) => input,
    reset: () => undefined,
  }),
}));
vi.mock('/@/lib/session-response', () => ({ readSaveFailure: () => ({}), captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  ArrowLeftOutlined: () => null,
  ReloadOutlined: () => null,
  SearchOutlined: () => null,
  DownloadOutlined: () => null,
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
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'operator' }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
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
    setup:
      (_, { attrs, slots }) =>
      () => {
        const rows = (attrs.dataSource || attrs['data-source']) as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string }[];
        return h(
          'table',
          attrs,
          rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column, text: record[column.dataIndex] })))
        );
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
  target.render = new Function('Vue', rendered.code)(runtime);
}
client(List, '../list.vue');
client(Detail, '../form.vue');

const first: CostRow = { id: '9007199254741051', number: 'ZD-01', version: 0, revision: 0, canOperate: true, confirmed: false };
const second = { ...first, id: '9007199254741052', number: 'ZD-02' };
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
  api.denied.clear();
  route.query = {};
  api.page.mockResolvedValue({ data: { list: [first, second], total: 2 } });
  api.detail.mockResolvedValue({ data: trial });
  api.history.mockResolvedValue({ data: [{ ...trial, confirmed: true, revision: 1, operatorName: '操作甲' }] });
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});
async function mount() {
  const app = renderer.createApp(List);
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
  ])
    app.component('a-' + name, container('a-' + name));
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
  await click(root, '确认成本');
  expect(api.confirm).toHaveBeenCalledWith({ id: first.id, version: 0, revision: 0, fingerprint: 'ct' });
  expect(api.page).toHaveBeenCalledTimes(2);
  expect(find('panel').props.open).toBe(false);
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
