import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import List from '/@/components/business/finance/list.vue';

import type { Kind } from '/@/api/business/finance/finance-api';
const mocks = vi.hoisted(() => ({ page: vi.fn(), post: vi.fn(), download: vi.fn(), open: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ getDownload: mocks.download, getRequest: mocks.page, postRequest: mocks.post, putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (perm: string) => !mocks.denied.has(perm),
    canEditField: (name: string, field: string) => !mocks.denied.has(name + '.write.' + field),
    canViewField: (name: string, field: string) => !mocks.denied.has(name + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null,
  UpOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref([]), activeCount: ref(0), filters: ref({}), schema: ref() }),
}));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: container('defaults') }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ detail: (_: string, open: () => void) => open() });
      return () => h('design', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/support/excel-import/ExcelImport.vue', () => ({ default: container('excel') }));
vi.mock('/@/components/business/finance/payable-review.vue', () => ({ default: container('payable-review') }));
vi.mock('/@/components/business/finance/components/receivable-review.vue', () => ({ default: container('receivable-review') }));
vi.mock('/@/components/business/finance/form.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ showModal: (id?: string, copy?: boolean) => mocks.open(ctx.attrs.kind, id, copy) });
      return () => h('editor', ctx.attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));

const component = List as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../list.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)({ ...VueRuntime, vShow: {} });
}
const approved = {
  id: '9007199254740993123',
  number: 'X-002',
  version: 0,
  status: 'APPROVED',
  partnerType: 'SUPPLIER',
  partnerId: '28',
  currencyId: '46',
  accountId: '31',
};
const data = (number: string) => ({ data: { list: [{ ...approved, number }], total: 100 } });
let cleanup: (() => void) | undefined;
async function mount(kind: Kind = 'payableopening') {
  const app = renderer.createApp(List, { kind });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'form',
    'form-item',
    'textarea',
    'select',
    'select-option',
    'alert',
    'radio-group',
    'radio-button',
    'card',
    'row',
    'space',
    'range-picker',
    'input',
    'button',
    'list',
    'list-item',
    'modal',
    'pagination',
    'tag',
  ])
    app.component('a-' + name, container(name));
  app.directive('privilege', {});
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return { root, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mocks.denied.clear();
  mocks.page.mockReset().mockResolvedValue(data(approved.number));
  mocks.open.mockClear();
  mocks.post.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup?.());

describe('往来列表', () => {
  it('预传凭据只启用授权列，同列重名和超限图片不重复上传', async () => {
    mocks.denied.add('financePayableexpenseCreate.write.imageFileId2');
    const { root } = await mount('payableexpense');
    await click(root, '预传导入凭据');
    const upload = all(root).filter((el) => el.type === 'upload');
    expect(upload).toHaveLength(1);
    const image = new File(['image'], '单据一.png', { type: 'image/png' });
    mocks.post.mockResolvedValueOnce({ data: { id: approved.id, fileName: image.name } });
    await upload[0].props['upload-handler'](image);
    await upload[0].props['upload-handler'](image);
    await upload[0].props['upload-handler']({ name: '过大.png', size: 10 * 1024 * 1024 });
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith('/admin/finance/payableexpense/imageFileId1/uploads', expect.any(FormData), {
      params: { documentId: undefined },
    });
  });
  it('异常费列表只用名称列，复核采购来源、图片和仓库授权', async () => {
    mocks.denied.add('basicWarehouse.code');
    mocks.denied.add('financePayableexpense.imageFileId2');
    mocks.denied.add('order:accessorypurchase:query');
    const { find } = await mount('payableexpense');
    const labels = find('table').columns.map((col: { dataIndex: string }) => col.dataIndex);
    expect(labels).toEqual(expect.arrayContaining(['imageFileName1', 'processName', 'fabricPurchaseName']));
    for (const key of ['processInName', 'imageFileName2', 'accessoryPurchaseName', 'fabricPurchaseId', 'imageFileId1'])
      expect(labels).not.toContain(key);
  });
  it.each([
    'payableopening',
    'payableadjust',
    'payableexpense',
    'receivableopening',
    'advance',
    'receivableadjust',
    'receivableexpense',
    'receivablestatement',
    'payablestatement',
    'receipt',
    'payout',
  ] as Kind[])('%s 查询、新建、复制和批量过账', async (kind) => {
    mocks.page.mockResolvedValue({
      data: {
        list: [
          {
            ...approved,
            partnerType: kind.startsWith('payable') || kind === 'payout' ? 'SUPPLIER' : 'CUSTOMER',
            financeApproveTime: ['advance', 'receivableexpense', 'receivablestatement', 'receipt'].includes(kind) ? '2026-12-29 10:00:00' : undefined,
          },
        ],
        total: 1,
      },
    });
    const { root, find } = await mount(kind);
    const path = '/admin/finance/' + kind;
    expect(mocks.page).toHaveBeenCalledWith(path + '/page', expect.objectContaining({ pageNum: 1 }));
    await click(root, '新建');
    expect(mocks.open).toHaveBeenCalledWith(kind, undefined, false);
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, '复制新增');
    expect(mocks.open).toHaveBeenCalledWith(kind, approved.id, true);
    await click(root, '过账');
    expect(mocks.post).toHaveBeenCalledWith(path + '/transitions/post', { id: approved.id, version: 0 });
  });
  it.each([
    ['false', '结算', 'settle'],
    ['true', '撤销结算', 'unsettle'],
  ])('已过账对账单按状态办理%s/%s', async (settled, label, action) => {
    mocks.page.mockResolvedValue({ data: { list: [{ ...approved, status: 'POSTED', settled }], total: 1 } });
    const { root, find } = await mount('payablestatement');
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: 'settled', title: '结算状态' }));
    find('table').rowSelection.onChange([approved.id]);
    await settle();
    await click(root, label);
    expect(mocks.post).toHaveBeenCalledWith('/admin/finance/payablestatement/transitions/' + action, { id: approved.id, version: 0 });
  });
  it('结算状态与表头过滤合并，重置后不残留', async () => {
    const { root, find } = await mount('receivablestatement');
    const filter = all(root).find((el) => el.props['aria-label'] === '结算状态')!.props;
    filter['onUpdate:value']('0');
    find('table').query.headerFilters = [{ field: 'number', value: 'D-' }];
    filter.onChange();
    await settle();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith(
      '/admin/finance/receivablestatement/exports',
      expect.objectContaining({
        headerFilters: [
          { field: 'number', value: 'D-' },
          { field: 'settled', value: '0' },
        ],
      })
    );
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/finance/receivablestatement/page', expect.objectContaining({ headerFilters: undefined }));
  });
  it.each(['payout', 'prepayment'] as const)('%s 付款账户与来源授权分离，未授权来源时禁止导入', async (kind) => {
    mocks.denied.add('finance:' + kind + ':source');
    const { root, find } = await mount(kind);
    expect(find('table').columns).toContainEqual(expect.objectContaining({ dataIndex: 'accountName', title: '付款账户' }));
    expect(content(root)).not.toContain('导入');
    expect(content(root)).not.toContain('撤销结算');
  });
  it('导出使用已执行的筛选，重置保留每页条数', async () => {
    const { root, find } = await mount();
    const base = { status: 'APPROVED', keyword: 'X-', startDate: '2026-12-25', endDate: '2026-12-28' };
    const extensionFilter = '{"priority":["0"]}';
    find('filters').onChange(extensionFilter);
    find('defaults').onApply(base);
    await settle();
    find('table').query.headerSort = { field: 'date', asc: true };
    find('form').onFinish();
    await settle();
    find('input')['onUpdate:value']('未提交');
    find('pagination').onChange(1, 20);
    await settle();
    find('pagination').onChange(2, 20);
    await settle();
    const where = { ...base, extensionFilter, headerSort: { field: 'date', asc: true }, pageSize: 20 };
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/finance/payableopening/page', expect.objectContaining({ ...where, pageNum: 2 }));
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/finance/payableopening/exports', expect.objectContaining({ ...where, pageNum: 1 }));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/finance/payableopening/page',
      expect.objectContaining({
        keyword: undefined,
        status: undefined,
        startDate: undefined,
        endDate: undefined,
        extensionFilter: undefined,
        headerSort: undefined,
        pageNum: 1,
        pageSize: 20,
      })
    );
  });
  it('预收款按账户筛选，重置清空，导出沿用已执行条件', async () => {
    const { root } = await mount('advance');
    const select = all(root).find((el) => el.props['aria-label'] === '收款账户')!.props;
    select['onUpdate:value']('9007199254740993123');
    select.onChange();
    await settle();
    await click(root, '导出');
    expect(mocks.download).toHaveBeenLastCalledWith('/admin/finance/advance/exports', expect.objectContaining({ accountId: '9007199254740993123' }));
    await click(root, '重置');
    expect(mocks.page).toHaveBeenLastCalledWith('/admin/finance/advance/page', expect.objectContaining({ accountId: undefined }));
  });
  it('金额和状态受控时屏蔽列、相关动作及日志', async () => {
    mocks.denied.add('financeAdvance.amount');
    mocks.denied.add('financeAdvance.status');
    const { root, find } = await mount('advance');
    expect(content(root)).not.toMatch(/过账|审核|冲销|变更记录|导入/);
    const keys = find('operator')['model-value'].map((column: { dataIndex: string }) => column.dataIndex);
    expect(keys).not.toContain('totalAmount');
    expect(keys).not.toContain('baseAmount');
    expect(keys).not.toContain('balance');
    expect(keys).not.toContain('status');
  });
  it('清空日期去掉两个端点，旧响应不能覆盖后来查询的结果', async () => {
    const { find } = await mount();
    let release!: (value: unknown) => void;
    mocks.page.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    find('range-picker').onChange(null, ['2026-12-01', '2026-12-28']);
    find('range-picker').onChange(null, null);
    await settle();
    release(data('过期'));
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith(
      '/admin/finance/payableopening/page',
      expect.objectContaining({ startDate: undefined, endDate: undefined })
    );
    expect(find('table')['data-source'][0].number).toBe(approved.number);
  });
});
