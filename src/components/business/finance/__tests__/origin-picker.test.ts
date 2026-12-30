import { RecordTable } from '/@/test-utils/reference-layout';
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Picker from '/@/components/business/finance/origin-picker.vue';
import type { Origin } from '/@/api/business/finance/finance-api';

const mocks = vi.hoisted(() => ({
  origins: vi.fn(),
  reference: vi.fn(),
  picked: vi.fn(),
  canPick: vi.fn(),
  canViewInstallments: vi.fn(),
  view: vi.fn(),
  current: true,
}));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.reference }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: new Set(['stockSale', 'stockSalereturn']),
    hasPermission: () => true,
    canViewField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/api/business/finance/finance-api', () => ({ financeApi: () => ({ origins: mocks.origins }) }));
vi.mock('/@/api/business/finance/finance-model', () => ({
  originNames: { SALE: '销售出库', SALE_RETURN: '客户退货' },
  useFinanceAccess: () => ({ canPick: mocks.canPick, view: mocks.view, canViewInstallments: mocks.canViewInstallments }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => mocks.current }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: RecordTable }));

const component = Picker as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../origin-picker.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)(VueRuntime);
}

const source: Origin = {
  sourceType: 'SALE',
  sourceId: '9007199254740993171',
  sourceLabel: 'SO-01',
  sourceVersion: 0,
  sourceAmount: '13.05',
  sourceRemaining: '13.05',
};
const credit: Origin = { ...source, sourceType: 'SALE_RETURN', sourceLabel: 'SR-01', sourceAmount: '-12.03' };
let cleanup: () => void;
async function mount(excluded: string[] = [], prepayment = false) {
  const app = renderer.createApp(Picker, {
    kind: prepayment ? 'prepayment' : 'receivablestatement',
    creating: true,
    partnerType: prepayment ? 'SUPPLIER' : 'CUSTOMER',
    partnerId: '18',
    currencyId: '27',
    excluded,
    types: prepayment ? ['FABRIC_PURCHASE'] : ['SALE', 'SALE_RETURN'],
    onPicked: mocks.picked,
  });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['radio-group', 'input', 'button', 'alert', 'space']) app.component('a-' + name, container(name));
  const root = node('root');
  const picker = app.mount(root) as InstanceType<typeof Picker>;
  cleanup = () => app.unmount();
  picker.open();
  await settle();
  const find = (name: string) => all(root).find((item) => item.type === name)?.props;
  const table = () => find('table')!;
  const rows = (): Origin[] => table()['data-source'] ?? table().dataSource;
  return { root, picker, find, table, rows };
}
beforeEach(() => {
  mocks.reference.mockReset().mockResolvedValue({ data: { columns: [], rows: [] } });
  mocks.origins.mockReset().mockResolvedValue({ data: [source] });
  mocks.picked.mockClear();
  mocks.canPick.mockReset().mockReturnValue(true);
  mocks.view.mockReset().mockReturnValue(true);
  mocks.current = true;
});
afterEach(() => cleanup());

describe('财务来源批量选取', () => {
  it('来源字段按销售单头查询，选入后仍使用原始明细主键，保留单号且不写入引用值', async () => {
    const record = { ...source, sourceDocumentId: '9007199254740993170' };
    mocks.origins.mockResolvedValueOnce({ data: [record] });
    mocks.reference.mockResolvedValueOnce({ data: {
      columns: [{ code: 'ext_work', label: '跟单' }],
      rows: [{ id: record.sourceDocumentId, values: { ext_work: '原单跟单人' } }],
    } });
    const { table, root, rows } = await mount();
    await settle();
    expect(mocks.reference).toHaveBeenCalledOnce();
    expect(mocks.reference).toHaveBeenCalledWith('/admin/pageFields/stockSale/references', { ids: record.sourceDocumentId, view: 'list' });
    const extra = table().columns.find((column: { reference?: boolean }) => column.reference);
    expect(extra?.title).toBe('销售出库·跟单');
    expect(extra?.companyDisplay(rows()[0])).toBe('原单跟单人');
    expect(rows()[0].sourceLabel).toBe('SO-01');
    table().rowSelection.onChange(['SALE:' + record.sourceId]);
    await settle();
    await click(root, '带入 1 条');
    expect(mocks.picked).toHaveBeenCalledWith([record]);
    expect(extra?.companyDisplay(record)).toBe('—');
  });

  it.each([true, false])('采购分期提醒按字段权限显示且不带入预付款草稿 %s', async (allowed) => {
    mocks.canViewInstallments.mockReturnValue(allowed);
    const purchase = { ...source, sourceType: 'FABRIC_PURCHASE' };
    mocks.origins.mockResolvedValueOnce({ data: [{ ...purchase, installmentDates: '2026-12-25（已到期）' }] });
    const { table, root } = await mount([], true);
    expect(table().columns.some((column: { dataIndex: string }) => column.dataIndex === 'installmentDates')).toBe(allowed);
    table().rowSelection.onChange(['FABRIC_PURCHASE:' + purchase.sourceId]);
    await settle();
    await click(root, '带入 1 条');
    expect(mocks.picked).toHaveBeenCalledWith([purchase]);
  });

  it('复核对象与币种，按类型及主键排除重复与无版本来源，保留零版本和长主键', async () => {
    const second = { ...source, sourceId: '29', sourceLabel: 'SO-02' };
    mocks.origins.mockResolvedValueOnce({
      data: [source, source, credit, second, { ...source, sourceId: '31' }, { ...source, sourceId: '32', sourceVersion: null }],
    });
    const { root, table, rows, find } = await mount(['SALE:31', 'SALE_RETURN:' + source.sourceId]);
    expect(mocks.origins).toHaveBeenCalledWith({ partnerType: 'CUSTOMER', partnerId: '18', currencyId: '27', sourceType: 'SALE', keyword: '' });
    expect(rows()).toEqual([source, second]);
    table().rowSelection.onChange(['SALE:' + source.sourceId, 'SALE:29']);
    await settle();
    await click(root, '带入 2 条');
    expect(mocks.picked).toHaveBeenCalledWith([source, second]);
    expect(find('panel')).toBeUndefined();
  });

  it('未授权不打开也不查询', async () => {
    mocks.canPick.mockReturnValue(false);
    const { find } = await mount();
    expect(mocks.origins).not.toHaveBeenCalled();
    expect(find('panel')).toBeUndefined();
  });

  it('隐藏金额列不恢复，送回前重新核对操作权', async () => {
    mocks.view.mockReturnValue(false);
    const { root, table } = await mount();
    expect(table().columns).toHaveLength(1);
    table().rowSelection.onChange(['SALE:' + source.sourceId]);
    await settle();
    mocks.canPick.mockReturnValue(false);
    await click(root, '带入 1 条');
    expect(mocks.picked).not.toHaveBeenCalled();
  });

  it('类型切换后旧结果不能覆盖当前退货单，重置会清空勾选，换会话后不可带入', async () => {
    let finish!: (arg: { data: Origin[] }) => void;
    mocks.origins.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve))).mockResolvedValue({ data: [credit] });
    const { find, root, rows, table } = await mount();
    find('radio-group')!['onUpdate:value']('SALE_RETURN');
    await settle();
    finish({ data: [source] });
    await settle();
    expect(rows()).toEqual([credit]);
    table().rowSelection.onChange(['SALE_RETURN:' + source.sourceId]);
    await settle();
    await click(root, '重置');
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    table().rowSelection.onChange(['SALE_RETURN:' + source.sourceId]);
    await settle();
    mocks.current = false;
    await click(root, '带入 1 条');
    expect(mocks.picked).not.toHaveBeenCalled();
  });

  it('请求失败可重置', async () => {
    mocks.origins.mockRejectedValueOnce(new Error());
    const { find, root, rows } = await mount();
    expect(find('alert')?.message).toContain('加载失败');
    await click(root, '重置');
    expect(rows()).toEqual([source]);
    await click(root, '取消');
    expect(content(root)).not.toContain('带入');
  });

  it('取消后再次打开，过期回包不覆盖当前结果', async () => {
    let finish!: (arg: { data: Origin[] }) => void;
    mocks.origins.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const { root, picker, rows } = await mount();
    await click(root, '取消');
    picker.open();
    await settle();
    finish({ data: [] });
    await settle();
    expect(rows()).toEqual([source]);
  });

  it('超过筛选上限提示继续按单号查找，带入金额保留原值', async () => {
    mocks.origins.mockResolvedValueOnce({
      data: Array.from({ length: 100 }, (_, i) => ({ ...source, sourceId: String(i + 1) })),
    });
    const { root, find, rows } = await mount();
    expect(content(root)).toContain('仅返回前 100 条');
    find('input')!['onUpdate:value'](' SO-01 ');
    await settle();
    await find('form')!.onSubmit({ preventDefault() {} });
    await settle();
    expect(mocks.origins).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'SO-01' }));
    expect(content(root)).not.toContain('仅返回前 100 条');
    expect(rows()).toEqual([source]);
  });
});
