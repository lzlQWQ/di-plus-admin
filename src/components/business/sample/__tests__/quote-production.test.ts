import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as runtime from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import QuoteProduction from '../quote-production.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), putRequest: vi.fn(), postRequest: vi.fn(), getDownload: vi.fn(), page: vi.fn() }));
const notices = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn() }));
const denied = runtime.reactive(new Set<string>());
const user = {
  permissionsReady: true,
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
};
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: () => ({ page: api.page }), statusNames: { APPROVED: '待财审' } }));
vi.mock('ant-design-vue', () => ({ message: notices, theme: { useToken: () => ({ token: runtime.ref({}) }) } }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'source-table' }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: 'reference-values' }));
vi.mock('/@/components/business/workforce/references', () => ({ useSourceColumns: () => runtime.ref([]) }));
vi.mock('/@/components/business/design/reference-table', () => ({ useReferenceAnchors: () => ({ visible: () => true, changed: vi.fn() }) }));
vi.mock('../sample-import-lines.vue', () => ({ default: 'pick-materials' }));

const old = { id: '91', materialId: '4', materialName: 'A', quantity: '1', price: '2', rowExtensions: { spot: ['领口'] } };
const quote = { id: '11', status: 'DRAFT', styleId: '90', number: 'DEMO-01', customerId: '211', version: 0, lines: [old] };
const source = {
  version: 0, bound: true, productionOrderId: '12', productionOrderVersion: 4, orderNo: 'DEMO-02',
  rows: [{ bomId: '13', bomVersion: 2, lineId: '91', lineVersion: 1, action: 'UPDATE',
    materialId: '4', materialName: 'A', accessoryFlag: false, quantity: '1.5', price: '3', unitName: '米' }],
};
const cleanup: (() => void)[] = [];
beforeEach(() => {
  denied.clear();
  vi.resetAllMocks();
  api.putRequest.mockResolvedValue({ data: quote.id });
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

async function mount() {
  const component: Record<string, unknown> = QuoteProduction;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL('../quote-production.vue', import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const id = 'quote-production';
    const { bindings } = compileScript(descriptor, { id });
    const compiled = compileTemplate({
      source: descriptor.template!.content, filename, id, ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(runtime);
  }
  const saved = vi.fn();
  const app = renderer.createApp(component, {
    quote, disabled: false, view: (key: string) => user.canViewField('sampleQuote', key), onSaved: saved,
  });
  app.provide(runtime.ssrContextKey, { modules: new Set() });
  for (const name of [
    'a-button', 'a-modal', 'a-input-search', 'a-radio-group', 'a-radio-button', 'a-checkbox', 'a-empty',
    'a-alert', 'a-pagination', 'a-spin',
  ]) app.component(name, container(name));
  const root = node('root');
  app.mount(root);
  cleanup.push(() => app.unmount());
  await settle();
  const props = (name: string) => all(root).find((el) => el.type === name)!.props;
  const button = () => all(root).find((el) => el.type === 'a-button' && content(el).trim() === '确认刷新')!.props;
  return { root, saved, props, button };
}

describe('报价按生产单刷新界面', () => {
  it('来源、目标和必要字段任一缺权时不提供入口', async () => {
    for (const key of ['sample:quote:refreshProduction', 'productionOrder.productionBom', 'productionOrderBom.price',
      'order:productionorder:transfer', 'sampleQuote.lossRate', 'sampleQuote.lines']) {
      denied.add(key);
      expect(content((await mount()).root)).not.toContain('按生产单刷新用料');
      denied.clear();
    }
    expect(api.getRequest).not.toHaveBeenCalled();
  });

  it('原来源不允许换单，须确认覆盖且回读版本和原行值后才成功', async () => {
    api.getRequest.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: source })
      .mockResolvedValueOnce({ data: { ...quote, version: 1, lines: [{ ...old, quantity: '1.5', price: '3' }] } });
    const { root, props, button, saved } = await mount();
    await click(root, '按生产单刷新用料');
    expect(api.page).not.toHaveBeenCalled();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/sample/quote/11/production-materials', { version: 0 });
    props('pick-materials').onPick([1]);
    await settle();
    expect(button().disabled).toBe(true);
    props('a-checkbox')['onUpdate:checked'](true);
    await settle();
    expect(button().disabled).toBe(false);
    await click(root, '确认刷新');
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(api.putRequest).toHaveBeenCalledWith('/admin/sample/quote/production-materials', {
      id: '11', version: 0, productionOrderId: '12', productionOrderVersion: 4,
      rows: [{ bomId: '13', bomVersion: 2, lineId: '91', lineVersion: 1, replace: true }],
    });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(notices.success).toHaveBeenCalledTimes(1);
    expect(props('a-modal').open).toBe(false);
  });

  it('未绑定单先按客户筛选生产单，选取后使用来源主键和版本，权限变化清空预览', async () => {
    api.getRequest.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: { version: 0, bound: false, rows: [] } })
      .mockResolvedValueOnce({ data: { ...source, bound: false } });
    const row = { id: '12', version: 4, orderNo: 'DEMO-02', status: 'APPROVED' };
    api.page.mockResolvedValue({ data: { list: [row], total: 1 } });
    const { root, props } = await mount();
    await click(root, '按生产单刷新用料');
    expect(api.page).toHaveBeenCalledWith(expect.objectContaining({ status: 'APPROVED', partyId: '211' }));
    props('source-table')['row-selection'].onSelect(row);
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith('/admin/sample/quote/11/production-materials',
      { version: 0, productionOrderId: '12', productionOrderVersion: 4 });
    expect(props('pick-materials').rows).toHaveLength(1);
    denied.add('productionOrderBom.price');
    await settle();
    expect(props('a-modal').open).toBe(false);
    expect(api.putRequest).not.toHaveBeenCalled();
  });

  it('提交后原版本回读不报成功，阻止重复提交', async () => {
    api.getRequest.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: quote });
    const { root, props, button, saved } = await mount();
    await click(root, '按生产单刷新用料');
    props('pick-materials').onPick([1]);
    await settle();
    props('a-checkbox')['onUpdate:checked'](true);
    await settle();
    await click(root, '确认刷新');
    expect(props('a-alert').message).toContain('不要重复提交');
    expect(button().disabled).toBe(true);
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(saved).not.toHaveBeenCalled();
    expect(notices.success).not.toHaveBeenCalled();
  });
});
