import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { canView, canWrite } from '/@/api/business/stock/stock-api';
import SettlementForm from '../form.vue';

const mocks = vi.hoisted(() => ({ denied: new Set<string>(), detail: vi.fn(), submit: vi.fn(), reload: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.detail, postRequest: mocks.submit }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: (error: unknown) => error,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canViewField: (resource: string, key: string) => !mocks.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !mocks.denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn() } }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));

// Vitest 的服务端模板按库存列表测试的方式编译为内存渲染函数。
const component = SettlementForm as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../form.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content, filename, id: filename, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)(VueRuntime);
}

const documentRow = { id: '9007199254740993123', status: 'POSTED' };
const rows = ['9007199254740993124', '9007199254740993125'].map((lineId, i) => ({
  lineId, sequence: i + 1, number: 'CJ01', amount: i ? '10.01' : '8.33', status: 'PENDING',
}));
let cleanup: () => void;
async function mount(group: 'sale' | 'coop') {
  const app = renderer.createApp(SettlementForm, { group, documentRow, disabled: false, onReloadList: mocks.reload,
    refreshAfterSave: group === 'coop' ? mocks.reload : undefined });
  app.provide(VueRuntime.ssrContextKey, { modules: new Set() });
  for (const name of ['button', 'modal', 'alert', 'spin', 'tag', 'space', 'input-number', 'select', 'popconfirm']) {
    app.component('a-' + name, container(name));
  }
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  return root;
}

beforeEach(() => {
  mocks.denied.clear();
  mocks.detail.mockReset().mockResolvedValue({ data: { ...documentRow, version: 4, number: 'SALE01', rows, consumptions: [] } });
  mocks.submit.mockReset().mockResolvedValue({ data: documentRow.id });
  mocks.reload.mockClear();
});
afterEach(() => cleanup?.());

describe('出货与外协结算入口', () => {
  it('外协调整结算后保留原明细，按新版本继续调整，回读不完整阻止重复提交', async () => {
    const root = await mount('coop');
    await click(root, '结算复核');
    const table = () => all(root).find(el => el.type === 'table')!.props;
    const delta = () => all(root).find(el => el.type === 'input-number')!.props;
    const adjust = () => all(root).find(el => el.type === 'popconfirm' && content(el) === '调整结算')?.props;
    const selected = rows[1];
    (table().rowSelection ?? table()['row-selection']).onChange([selected.lineId]);
    await settle();
    delta()['onUpdate:value']('2.20');
    await settle();
    mocks.detail.mockResolvedValueOnce({ data: { ...documentRow, version: 6, number: 'COOP1',
      rows: [{ ...selected, delta: '2.20', amount: '12.21' }, rows[0]], consumptions: [] } });
    await adjust()!.onConfirm();
    await settle();
    expect(mocks.reload).toHaveBeenCalledWith(documentRow.id);
    expect(delta().value).toBe('2.20');
    expect(adjust()!.disabled).toBe(true);
    expect((table().rowSelection ?? table()['row-selection']).selectedRowKeys).toEqual([selected.lineId]);
    delta()['onUpdate:value']('3.30');
    await settle();
    mocks.detail.mockRejectedValueOnce(new Error('offline'));
    await adjust()!.onConfirm();
    await settle();
    expect(mocks.submit).toHaveBeenLastCalledWith('/admin/finance/settlement/coop/adjustSettlement', {
      id: documentRow.id, version: 6, lineIds: [selected.lineId], delta: '3.30',
    });
    expect(all(root).some(el => el.type === 'modal')).toBe(true);
    expect(all(root).find(el => el.type === 'alert')?.props.message).toContain('已调整结算');
    expect(adjust()).toBeUndefined();
  });
  it.each([undefined, 30004, 30005])('调整结算异常 %s 时原窗提示核对，不保留金额或允许重发', async (code) => {
    const root = await mount('coop');
    await click(root, '结算复核');
    const table = all(root).find(el => el.type === 'table')!.props;
    (table.rowSelection ?? table['row-selection']).onChange([rows[0].lineId]);
    await settle();
    all(root).find(el => el.type === 'input-number')!.props['onUpdate:value']('2.20');
    await settle();
    const confirm = all(root).find(el => el.type === 'popconfirm' && content(el) === '调整结算')!.props.onConfirm;
    mocks.submit.mockRejectedValueOnce({ code });
    await confirm();
    await settle();
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(all(root).some(el => el.type === 'modal')).toBe(true);
    expect(all(root).find(el => el.type === 'alert')?.props.message).toContain(code === 30005 ? '权限' : '结果未知');
    expect(all(root).some(el => el.type === 'input-number' || el.type === 'popconfirm')).toBe(false);
    await confirm();
    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });
  it('授权后可以打开出货结算，筛选后按完整行键选齐并财审', async () => {
    const root = await mount('sale');
    await click(root, '出货结算');
    expect(mocks.detail).toHaveBeenCalledWith('/admin/finance/settlement/sale/' + documentRow.id);
    const table = all(root).find(el => el.type === 'table')!.props;
    table.onLocalRows([rows[0]]);
    (table.rowSelection ?? table['row-selection']).onChange([rows[0].lineId]);
    await settle();
    const review = () => all(root).find(el => el.type === 'popconfirm' && content(el).trim() === '结算财审')!.props;
    expect(review().disabled).toBe(true);
    await click(root, '选齐同一结算号');
    expect(review().disabled).toBe(false);
    expect(review().title).toContain('含筛选隐藏的 1 行');
    expect(review().title).toContain('18.34');
    await review().onConfirm();
    expect(mocks.submit).toHaveBeenCalledWith('/admin/finance/settlement/sale/reviewSettlement', {
      id: documentRow.id, version: 4, lineIds: rows.map(row => row.lineId),
    });
    expect(mocks.reload).toHaveBeenCalledTimes(1);
  });
  it.each(['stock:sale:settlement', 'stockSale.settlementNumber', 'stockSale.settlementStatus', 'stockSale.settlementAmount',
    'stockSale.price', 'stockSale.customerId', 'stockSale.lines', 'basic:warehouse:query'])('撤销 %s 后不再提供出货结算', async key => {
    mocks.denied.add(key);
    expect(content(await mount('sale'))).not.toContain('出货结算');
    expect(mocks.detail).not.toHaveBeenCalled();
  });
  it('出货结算字段不开放原单编辑，也不出现在客户退货中', () => {
    for (const key of ['settlementNumber', 'settlementStatus', 'settlementAmount']) {
      expect(canView('sale', key)).toBe(true);
      expect(canWrite('sale', key, false)).toBe(false);
      expect(canView('salereturn', key)).toBe(false);
    }
  });
  it.each([[30001, false], [30004, true], [30005, true], [undefined, true]] as const)(
    '提交异常 %s 时按结果保留校验输入或关闭核对，不自动重发',
    async (code, reload) => {
      mocks.submit.mockRejectedValueOnce({ code });
      const root = await mount('sale');
      await click(root, '出货结算');
      const table = all(root).find(el => el.type === 'table')!.props;
      (table.rowSelection ?? table['row-selection']).onChange(rows.map(row => row.lineId));
      await settle();
      const review = all(root).find(el => el.type === 'popconfirm' && content(el).trim() === '结算财审')!.props;
      await review.onConfirm();
      await settle();
      expect(mocks.submit).toHaveBeenCalledTimes(1);
      expect(mocks.reload).toHaveBeenCalledTimes(reload ? 1 : 0);
      expect(all(root).some(el => el.type === 'modal')).toBe(!reload);
      if (!reload) expect(content(root)).toContain('已选 2 / 2 行');
    },
  );
  it('有权时显示外协复核入口', async () => {
    await click(await mount('coop'), '结算复核');
    expect(mocks.detail).toHaveBeenCalledWith('/admin/finance/settlement/coop/' + documentRow.id);
  });
  it.each(['cooperation:processin:query', 'cooperationProcess.factoryId', 'cooperationSettle.settlementFee'])('撤销 %s 后隐藏外协复核', async key => {
    mocks.denied.add(key);
    expect(content(await mount('coop'))).not.toContain('结算复核');
  });
});
