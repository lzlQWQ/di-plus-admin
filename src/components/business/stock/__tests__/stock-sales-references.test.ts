import { RecordTable } from '/@/test-utils/reference-layout';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ReferenceValues from '/@/components/business/design/reference-values.vue';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import SaleQuote from '../components/sale-quote.vue';
import SalesQuotaGrid from '../components/sales-quota-grid.vue';
import ReceiptCartons from '../components/receipt-cartons.vue';
import { cartonSources } from '../components/receipt-cartons';
import { selectedQuotas, outstanding } from '../components/sales-quotas';

const api = vi.hoisted(() => ({ get: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: new Set(['salesOrder', 'productItem', 'customer', 'basicLocation', 'dispatchJob', 'supplyProgress']),
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/components/framework/record-list', () => ({ useRecordList: () => ({ locate: vi.fn() }) }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: RecordTable }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: () => null }));

// Node 下保留真实组件 setup、引用批读与列回调，仅用测试渲染器替代原生节点。
function client(sfc: object, path: string) {
  const component = sfc as Record<string, unknown>;
  if (component.render || !component.ssrRender) return;
  const filename = fileURLToPath(new URL(path, import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content, filename, id: filename, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)(Vue);
}
client(ReferenceValues, '../../design/reference-values.vue');
client(SaleQuote, '../components/sale-quote.vue');
client(SalesQuotaGrid, '../components/sales-quota-grid.vue');
client(ReceiptCartons, '../components/receipt-cartons.vue');

const cleanups: (() => void)[] = [];
async function mount(component: Vue.Component, props: Record<string, unknown>) {
  const root = node('root');
  const app = renderer.createApp(component, props);
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const tag of ['a-modal', 'a-space', 'a-tag', 'a-button', 'a-alert', 'a-pagination', 'a-spin']) {
    app.component(tag, container(tag));
  }
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  await settle();
  const table = all(root).find((item) => item.type === 'table')!;
  const columns = (table.props.columns as ReferenceColumn<object>[]).filter((column) => column.reference);
  const rows = table.props.dataSource ?? table.props['data-source'];
  return { root, columns, rows };
}
function ids(source: string) {
  return api.get.mock.calls.filter(([url]) => url === '/admin/pageFields/' + source + '/references')
    .flatMap(([, parameters]) => parameters.ids ? parameters.ids.split(',') : []);
}
beforeEach(() => {
  api.denied.clear();
  api.get.mockReset().mockImplementation(async (url: string, query: { ids?: string }) => {
    if (url === '/admin/product/customer-price/sku/page') return { data: {
      list: [
        { skuId: '30', itemId: '21', colorName: '蓝', sizeName: 'M' },
        { skuId: '31', itemId: '22', colorName: '蓝', sizeName: 'M' },
      ], total: 2,
    } };
    return { data: {
      columns: [{ code: 'ext_sample', label: '样本' }],
      rows: (query.ids?.split(',') ?? []).map((id) => ({ id, values: { ext_sample: '值' + id } })),
    } };
  });
});
afterEach(() => {
  cleanups.splice(0).forEach((dispose) => dispose());
});

describe('库存引用只按获授权的真实来源键展示', () => {
  it('选价按客户和匹配的候选款号读取，不把 SKU 当作价格主键', async () => {
    const { root, columns, rows } = await mount(SaleQuote, {
      itemId: '21', customerId: '11', colorName: '蓝', sizeName: 'M', effectiveDate: '2026-12-30',
    });
    expect(ids('customer')).toEqual(['11']);
    expect(content(root)).toContain('值11');
    expect(ids('productItem')).toEqual(['21']);
    expect(ids('productPrice')).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(columns.map((column) => column.companyDisplay(rows[0]))).toEqual(['值21']);
    expect(rows[0]).not.toHaveProperty('ext_sample');
  });

  it('配货额度按订单头及 SKU 回读，不按行号或销售明细键匹配', async () => {
    const input = { salesOrderId: '9007199254740993123', version: 1, lineIds: ['42', '41'] };
    const lines = [{ id: '41', skuId: '51', available: '2' }, { id: '42', skuId: '52', available: '3' }];
    const order = { id: input.salesOrderId, version: 1, customerId: '11', status: 'APPROVED', number: '单号', lines };
    const quotas = selectedQuotas(input, order, lines, () => '同名规格')!;
    const allocations = outstanding(quotas, []);
    const { root, columns } = await mount(SalesQuotaGrid, { rows: allocations, disabled: false, allowPick: true });
    expect(ids('salesOrder')).toEqual([order.id]);
    expect(content(root)).toContain('值' + order.id);
    expect(ids('productBarcode')).toEqual(['51', '52']);
    expect(allocations.map((row) => columns[0].companyDisplay(row))).toEqual(['值52', '值51']);
    expect(allocations.map((row) => row.value)).toEqual(['42', '41']);
    expect(quotas[0]).not.toHaveProperty('ext_sample');
  });

  it('按箱试算按报工去重，款号缺失才用规格；缺货位或派工权限均不回读', async () => {
    const lines = [
      { id: '1', progressId: '61', styleId: '71', skuId: '81', binId: '91', dispatchId: '101' },
      { id: '2', progressId: '61', skuId: '82', binId: '92', dispatchId: '102' },
      { id: '3', progressId: '62', skuId: '83', binId: '93', dispatchId: '103' },
    ];
    const sources = cartonSources(lines, new Set(['1', '2']), (row) => row.id!, (field) => field !== 'binId', new Map());
    api.denied.add('stockSelfin.dispatchId');
    const { columns, rows } = await mount(ReceiptCartons, { sources, showTotal: true });
    expect(ids('supplyProgress')).toEqual(['61']);
    expect(ids('productItem')).toEqual(['71']);
    expect(ids('productBarcode')).toEqual(['82']);
    expect(ids('basicLocation')).toEqual([]);
    expect(ids('dispatchJob')).toEqual([]);
    expect(columns.map((column) => column.companyDisplay(rows[1]))).toEqual(['值61', '—', '值82']);
    expect(rows[1]).not.toHaveProperty('ext_sample');
  });

  it('签收派工与货位使用各自的键，不能从批号或同名历史标签反推', async () => {
    const lines = [
      { id: '1', progressId: '51', dispatchId: '61', dispatchName: '同名', binId: '71', binName: '01' },
      { id: '2', progressId: '51', dispatchName: '同名', binName: '01', batch: '71' },
    ];
    const sources = cartonSources(lines, new Set(['1', '2']), (row) => row.id!, () => true, new Map());
    const { columns, rows } = await mount(ReceiptCartons, { sources, showTotal: true });
    expect(ids('dispatchJob')).toEqual(['61']);
    expect(ids('basicLocation')).toEqual(['71']);
    expect(columns.map((column) => column.companyDisplay(rows[0]))).toEqual(['值51', '值71', '值61']);
    expect(columns.map((column) => column.companyDisplay(rows[1]))).toEqual(['值51', '—', '—']);
    expect(rows[1].destination).toContain('同名');
  });
});
