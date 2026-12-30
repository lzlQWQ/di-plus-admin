import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { h, defineComponent, ssrContextKey, reactive } from 'vue';
import * as runtime from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { LedgerQuery, LedgerRow } from '/@/api/business/finance/ledger-model';
import List from '../list.vue';

const api = vi.hoisted(() => ({ page: vi.fn(), saveNote: vi.fn(), exportExcel: vi.fn(), showModal: vi.fn(), warning: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/api/business/finance/ledger-api', () => ({ ledgerApi: api }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: container('report-note') }));
vi.mock('/@/components/business/report-note/notes', () => ({
  useReportNote: () => ({
    columns: { value: [] },
    params: (input: object) => input,
    reset: () => undefined,
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning }, Modal: {}, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('@ant-design/icons-vue', () => ({
  ArrowLeftOutlined: () => null,
  DownloadOutlined: () => null,
  ReloadOutlined: () => null,
  SearchOutlined: () => null,
}));
const user = reactive({
  permissionVersion: 1,
  permissionsReady: true,
  hasPermission: (key: string) => !api.denied.has(key),
  canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
});
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/business/design/source-filter.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      expose({
        columns: [{ dataIndex: 'ext_7', title: '渠道', headerFilterGroup: 'financeAdvance', headerQuery: 'resize' }],
        display: () => '华东门店',
      });
      return () => null;
    },
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/finance/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs }) {
      expose({ showModal: api.showModal });
      return () => h('preview', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () => {
        const rows = (attrs.dataSource ?? attrs['data-source']) as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string }[];
        return h(
          'table',
          attrs,
          rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column, text: record[column.dataIndex] })))
        );
      },
  }),
}));

const client = List as unknown as Record<string, unknown>;
if (!client.render && client.ssrRender) {
  const filename = fileURLToPath(new URL('../list.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const compiled = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  client.render = new Function('Vue', compiled.code)(runtime);
}
const sample: LedgerRow = {
  id: '9007199254741101',
  payable: false,
  partnerName: '客户甲',
  partnerId: '9007199254741111',
  partnerType: 'CUSTOMER',
  currencyCode: 'CNY',
  closing: '120.0100000',
  number: 'PRE-123',
  kind: 'advance',
  documentId: '9007199254741188',
  entryTime: '2026-12-18 13:00:00',
};
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  user.permissionsReady = true;
  api.page.mockResolvedValue({ data: { total: 101, list: [sample] } });
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));
async function mount() {
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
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
    'date-picker',
    'card',
    'tabs',
    'tab-pane',
    'pagination',
  ])
    app.component('a-' + tag, container('a-' + tag));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const find = (type: string) => all(root).find((item) => item.type === type)!;
  const link = async () => {
    await find('a').props.onClick({ stopPropagation: vi.fn() });
    await settle();
  };
  const last = () => api.page.mock.lastCall![0] as LedgerQuery;
  return { root, find, link, last };
}
it('余额→台账→原单全程只读，返回汇总恢复原页码及对象', async () => {
  // 余额按往来档案和币种分组，名称相同不能当作同一条余额。
  const firstPage = { ...sample, id: '9007199254741102', partnerId: '9007199254741112' };
  const other = { ...sample, id: '9007199254741103', partnerId: '9007199254741113' };
  api.page.mockResolvedValueOnce({ data: { total: 101, list: [firstPage] } });
  const { root, find, link, last } = await mount();
  expect(content(root)).toContain('120.01');
  api.page.mockResolvedValueOnce({ data: { total: 101, list: [sample, other] } });
  find('a-pagination').props.onChange(2, last().pageSize);
  await settle();
  expect(last().pageNum).toBe(2);
  const original = find('table').props['data-source'][0];
  expect(original.partnerId).toBe(sample.partnerId);
  await link();
  expect(last()).toMatchObject({ view: 'DETAIL', pageNum: 1, partnerId: sample.partnerId, payable: false, currencyCode: 'CNY' });
  expect(content(root)).toContain('PRE-123');
  await link();
  expect(api.showModal).toHaveBeenCalledWith(sample.documentId);
  expect(find('preview').props.kind).toBe('advance');
  expect(find('preview').props).toHaveProperty('preview-only');
  // 模拟返回后服务端重读并重排行。新响应不复用原 JS 对象。
  api.page.mockResolvedValueOnce({ data: { total: 101, list: [{ ...other }, { ...sample, closing: '128.90' }] } });
  await click(root, '返回余额表');
  expect(last()).toMatchObject({ view: 'BALANCE', pageNum: 2 });
  expect(last().partnerId).toBeUndefined();
  const table = find('table').props;
  const [neighbor, restored] = table['data-source'];
  expect(restored).not.toBe(original);
  expect(restored).toMatchObject({ id: original.id, partnerId: original.partnerId, closing: '128.90' });
  expect(neighbor.partnerName).toBe(restored.partnerName);
  expect(neighbor.partnerId).not.toBe(restored.partnerId);
  expect(table.customRow(firstPage)['aria-current']).toBeUndefined();
  expect(table.customRow(neighbor)['aria-current']).toBeUndefined();
  expect(table.customRow(restored)['aria-current']).toBe(true);
  expect(table.customRow({ ...restored })['aria-current']).toBe(true);
});
it('流水备注保存后保持同一主键，刷新后不误选同名流水', async () => {
  const { find, link } = await mount();
  const first = { ...sample, note: { version: 1, extensions: {} } };
  const other = { ...first, id: '9007199254741608' };
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [first, other] } });
  await link();
  find('table').props.rowSelection.onChange([first.id]);
  await settle();
  const note = () => find('report-note').props;
  expect(note().row.id).toBe(first.id);
  const extensions = { channel: ['门店'] };
  await note().save({ version: 1, extensions });
  expect(api.saveNote).toHaveBeenCalledWith({ id: first.id, version: 1, extensions });
  api.page.mockResolvedValueOnce({ data: { total: 2, list: [other, { ...first, note: { version: 2, extensions } }] } });
  await note()['refresh-after-save']();
  expect(note().row).toMatchObject({ id: first.id, note: { version: 2, extensions } });
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [other] } });
  await expect(note()['refresh-after-save']()).rejects.toThrow('该流水');
  expect(note().row).toBeUndefined();
});
it('返回余额表时原行已离开当前页，不能定位或打开同名的其他档案', async () => {
  const { root, find, link, last } = await mount();
  await link();
  expect(last()).toMatchObject({ view: 'DETAIL', partnerId: sample.partnerId });
  const other = { ...sample, id: '9007199254741104', partnerId: '9007199254741114' };
  api.page.mockResolvedValueOnce({ data: { total: 1, list: [other] } });
  await click(root, '返回余额表');
  const table = find('table').props;
  expect(last()).toMatchObject({ view: 'BALANCE', pageNum: 1 });
  expect(table.customRow(sample)['aria-current']).toBeUndefined();
  expect(table.customRow(table['data-source'][0])['aria-current']).toBeUndefined();
  expect(api.showModal).not.toHaveBeenCalled();
  // 用户再次明确打开的必须是新档案。
  await link();
  expect(last()).toMatchObject({ view: 'DETAIL', partnerId: other.partnerId });
});
it('未结核算时点进入导出，切换视图和重置后清除', async () => {
  const { find, last, root } = await mount();
  find('a-tabs').props.onChange('OPEN');
  await settle();
  const time = last().startDate + ' 10:20:30';
  const select = async () => {
    find('a-date-picker').props['onUpdate:value'](time);
    find('a-date-picker').props.onChange(time);
    await settle();
    expect(last().openAsOf).toBe(time);
  };
  await select();
  await click(root, '导出');
  expect(api.exportExcel).toHaveBeenCalledWith(last());
  await click(root, '重置');
  expect(last().openAsOf).toBeUndefined();
  await select();
  find('a-tabs').props.onChange('BALANCE');
  await settle();
  expect(last().openAsOf).toBeUndefined();
  expect(find('a-date-picker')).toBeUndefined();
});
it('往来明细读取来源动态列，重排和导出一致，季度对账清除来源值', async () => {
  const { root, find, last } = await mount();
  find('a-tabs').props.onChange('DETAIL');
  await settle();
  const source = all(root).find((el) => el.type === 'a-select' && el.props.placeholder === '来源类型')!;
  source.props['onUpdate:value']('advance');
  source.props.onChange('advance');
  await settle();
  expect(content(root)).toContain('华东门店');
  const table = find('table').props;
  table.query.headerSort = { field: 'ext_7', asc: false };
  table.onQueryChange();
  await settle();
  expect(last()).toMatchObject({ kind: 'advance', sourceSort: 'ext_7', sourceAsc: false });
  await click(root, '导出');
  expect(api.exportExcel).toHaveBeenCalledWith(last());
  find('a-tabs').props.onChange('QUARTER');
  await settle();
  expect(content(root)).not.toContain('华东门店');
  expect(last().sourceSort).toBeUndefined();
});
it('切换视图和重置清除旧表头，导出沿用已查询条件，清空日期不执行请求', async () => {
  const { root, find, last } = await mount();
  find('table').props.query.headerFilters = [{ field: 'net', value: '99' }];
  find('table').props.onQueryChange();
  await settle();
  await click(root, '导出');
  expect(api.exportExcel).toHaveBeenCalledWith(last());
  find('a-tabs').props.onChange('QUARTER');
  await settle();
  expect(last().headerFilters).toBeUndefined();
  expect(last().view).toBe('QUARTER');
  expect(content(root)).toContain('自然季度');
  const count = api.page.mock.calls.length;
  find('a-range-picker').props.onChange(null, ['', '']);
  await settle();
  expect(api.page).toHaveBeenCalledTimes(count);
  expect(api.warning).toHaveBeenCalled();
  expect(find('table')).toBeUndefined();
  await click(root, '重置');
  expect(api.page).toHaveBeenCalledTimes(count + 1);
});
it('无单位定位权不能下钻，原单号码无权不可访问，位数和权限变更后清表', async () => {
  api.denied.add('financeLedger.partnerId');
  api.denied.add('financeLedger.closing');
  api.denied.add('financeLedger.number');
  const { root, find } = await mount();
  expect(find('a')).toBeUndefined();
  expect(content(root)).not.toContain('120.01');
  find('a-tabs').props.onChange('DETAIL');
  await settle();
  expect(content(root)).not.toContain('PRE-123');
  expect(api.showModal).not.toHaveBeenCalled();
  api.denied.add('finance:ledger:query');
  user.permissionVersion++;
  await settle();
  expect(find('table')).toBeUndefined();
});
it('重登后旧查询迟到不能回填上个账号的余额', async () => {
  let late!: (value: unknown) => void;
  api.page.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        late = resolve;
      })
  );
  const { root } = await mount();
  api.page.mockResolvedValue({ data: { total: 0, list: [] } });
  user.permissionVersion++;
  await settle();
  late({ data: { total: 1, list: [sample] } });
  await settle();
  expect(content(root)).not.toContain('客户甲');
});
