import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as runtime from 'vue';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { canChoose, changes, invalidPrice, skuAccess } from '/@/components/business/product/sku/access';
import type { SkuModule } from '/@/api/business/product/sku-model';
import SkuForm from '/@/components/business/product/sku/form.vue';
import SkuList from '/@/components/business/product/sku/list.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
const notices = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn() }));
const hidden = new Set<string>();
const blocked = new Set<string>();
const user = {
  permissionsReady: true,
  hasPermission: (key: string) => !blocked.has(key),
  canViewField: (resource: string, field: string) => !hidden.has(resource + '.' + field),
  canEditField: (resource: string, field: string) => !blocked.has(resource + '.' + field),
};
vi.mock('/@/lib/axios', () => api);
vi.mock('ant-design-vue', () => ({
  message: notices, theme: { useToken: () => ({ token: { value: {} } }) },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: 'plus', ReloadOutlined: 'reload', SearchOutlined: 'search' }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'boolean-select' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'record-table' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'table-operator' }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false, readSaveFailure: (e: unknown) => e,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { h, defineComponent } = await import('vue');
  return { default: defineComponent({
    setup: (_props, { slots, attrs }) => () => h('panel', attrs, [...slots.default!(), ...slots.footer!({ close: vi.fn() })]),
  }) };
});
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: 'source-fields' }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: 'summary' }));
vi.mock('/@/components/business/product/sku/components/variant-picker.vue', () => ({ default: 'picker' }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: 'decimal' }));

const row = {
  id: '9223372036854775805', itemId: '9223372036854775804', version: 0, itemVersion: 8, itemCode: 'AA001',
  itemColorId: '21', itemSizeId: '32', barcode: '000040.00', disabledFlag: true, priceApprovedFlag: false,
};
const allow = () => true;
const cleanup: (() => void)[] = [];
beforeEach(() => {
  user.permissionsReady = true;
  blocked.clear();
  hidden.clear();
  api.getRequest.mockResolvedValue({ data: row });
  api.postRequest.mockResolvedValue({ data: row.id });
  api.putRequest.mockResolvedValue({ data: null });
});
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));

describe('条码及价格授权', () => {
  it('未加载、缺款号查询或缺规格来源时不开放列表', () => {
    const access = skuAccess('productBarcode', user);
    user.permissionsReady = false;
    expect(access.can('query')).toBe(false);
    user.permissionsReady = true;
    blocked.add('product:item:query');
    expect(access.can('query')).toBe(false);
    blocked.clear();
    hidden.add('productItem.skus');
    expect(access.view('barcode')).toBe(false);
  });
  it('关联标签与确认文案复核来源，价格页不能借用无权条码', () => {
    const access = skuAccess('productPrice', user);
    hidden.add('productItem.colors');
    hidden.add('productBrand.name');
    hidden.add('productBarcode.barcode');
    expect(access.label({ ...row, colorName: '秘密色', brandName: '品牌' })).toBe('AA001');
  });
  it('新增权限和修改权限分离，按必填项一次返回缺权清单', () => {
    const access = skuAccess('productBarcode', user);
    blocked.add('productBarcodeCreate.barcode');
    blocked.add('productBarcodeCreate.itemColorId');
    expect(access.missing()).toEqual(['款色', '条码']);
    expect(access.write('barcode', false)).toBe(true);
    blocked.clear();
    blocked.add('productBarcode.barcode');
    expect(access.write('barcode', true)).toBe(true);
    expect(access.write('barcode', false)).toBe(false);
  });
  it('同款换组合不能改写只读尺码、品牌或款号', () => {
    expect(canChoose({ ...row, itemId: '8' }, row, allow)).toBe(false);
    expect(canChoose({ ...row, itemSizeId: '2' }, row, (field) => field === 'itemColorId')).toBe(false);
    expect(canChoose({ ...row, itemBrandId: '2' }, undefined, (field) => field !== 'itemBrandId')).toBe(false);
    expect(canChoose({ ...row, itemColorId: '2' }, row, (field) => field === 'itemColorId')).toBe(true);
  });
  it('新增价格与修改条码均需要来源款色、款码的查看权', () => {
    hidden.add('productItem.colors');
    hidden.add('productItem.sizes');
    expect(skuAccess('productPrice', user).missing()).toEqual(['款色查看', '款码查看']);
    expect(skuAccess('productBarcode', user).locked(row)).toContain('款色');
  });
  it('启停、审核和反审核分别检查权限及状态，缺失不能当成 false', () => {
    const barcode = skuAccess('productBarcode', user);
    const price = skuAccess('productPrice', user);
    expect(barcode.eligible(row, 'enable')).toBe(true);
    expect(barcode.eligible({ ...row, disabledFlag: undefined }, 'disable')).toBe(false);
    expect(barcode.locked({ ...row, disabledFlag: false })).toBeTruthy();
    expect(price.eligible(row, 'approve')).toBe(true);
    expect(price.eligible(row, 'revoke')).toBe(false);
    expect(price.locked({ ...row, priceApprovedFlag: true })).toBeTruthy();
    blocked.add('product:price:approve');
    expect(price.eligible(row, 'approve')).toBe(false);
    expect(price.eligible({ ...row, priceApprovedFlag: true }, 'revoke')).toBe(true);
    hidden.add('productPrice.effectiveTo');
    expect(price.allowed('revoke')).toBe(false);
  });
  it('不展开原记录，保留前导零，空值和未改的价格不会混淆', () => {
    expect(changes(false, row, undefined, allow)).toEqual({ itemSizeId: '32', itemColorId: '21', barcode: '000040.00' });
    expect(changes(true, { tagPrice: '5', costPrice: '0', effectiveTo: null, outPrice: '15' },
      { tagPrice: '5.0000', effectiveTo: '2027-04-01' }, (key) => key !== 'outPrice')).toEqual({ costPrice: '0', effectiveTo: null });
    expect(changes(true, { tagPrice: '99999999999999.9999' }, undefined, allow)).toEqual({ tagPrice: '99999999999999.9999' });
  });
  it('金额精度及日期首尾边界，保留受限列中的未知值', () => {
    expect(invalidPrice({ tagPrice: '0', effectiveFrom: '2027-01-01', effectiveTo: '2027-01-01' }, allow, true)).toBeUndefined();
    expect(invalidPrice({ tagPrice: '-1' }, allow, true)).toContain('非负');
    expect(invalidPrice({ tagPrice: '0.00001' }, allow, true)).toContain('4 位');
    expect(invalidPrice({ tagPrice: '1', effectiveFrom: '2027-01-02', effectiveTo: '2027-01-01' }, allow, true)).toContain('失效');
    expect(invalidPrice({}, allow, true)).toContain('至少');
    expect(invalidPrice({}, allow, false)).toBeUndefined();
  });
});

// Vitest 在 Node 中编译出 SSR 组件，内存渲染时补上客户端模板。
function prepare(component: Record<string, unknown>, file: string) {
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL(file, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'sku-form' });
    const compiled = compileTemplate({
      source: descriptor.template!.content, filename, id: 'sku-form', ssr: false, compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(runtime);
  }
}
async function mount(module: SkuModule, create = false) {
  prepare(SkuForm, '../form.vue');
  const root = node('root');
  const reload = vi.fn();
  const app = renderer.createApp(SkuForm, { module, onReloadList: reload });
  app.provide(runtime.ssrContextKey, { modules: new Set() });
  for (const name of ['a-spin', 'a-space', 'a-button', 'a-alert', 'a-form', 'a-form-item', 'a-date-picker', 'a-input']) app.component(name, container(name));
  const form = app.mount(root) as InstanceType<typeof SkuForm>;
  cleanup.push(() => app.unmount());
  await form.showModal(create ? undefined : row);
  await settle();
  const controls = (type: string) => all(root).filter((el) => el.type === type);
  return { root, controls, reload, form };
}

async function mountList(module: SkuModule) {
  prepare(SkuForm, '../form.vue');
  prepare(SkuList, '../list.vue');
  api.getRequest.mockResolvedValue({ data: { list: [row], total: 100 } });
  const root = node('root');
  const app = renderer.createApp(SkuList, { module });
  app.provide(runtime.ssrContextKey, { modules: new Set() });
  app.directive('privilege', {});
  const names = ['a-spin', 'a-space', 'a-button', 'a-alert', 'a-form', 'a-form-item', 'a-date-picker', 'a-input', 'a-card', 'a-row', 'a-pagination', 'a-result', 'a-tag'];
  for (const name of names) app.component(name, container(name));
  app.mount(root);
  cleanup.push(() => app.unmount());
  await settle();
  return { root, control: (name: string) => all(root).find((el) => el.type === name)!.props };
}

describe('条码与价格列表', () => {
  it('来源查询权缺失时不取列表或候选', async () => {
    blocked.add('product:item:query');
    await mountList('productBarcode');
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it('翻页和导出沿用已应用筛选，重置保留分页大小', async () => {
    const { root, control } = await mountList('productPrice');
    control('a-input')['onUpdate:value']('AB');
    control('a-date-picker')['onUpdate:value']('2026-12-27');
    await control('a-form').onFinish();
    await settle();
    control('a-input')['onUpdate:value']('尚未查询');
    await control('a-pagination').onChange(1, 20);
    await control('a-pagination').onChange(2, 20);
    const applied = { itemCode: 'AB', effectiveDate: '2026-12-27', pageNum: 2, pageSize: 20 };
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/page', applied);
    await click(root, '导出');
    expect(api.getDownload).toHaveBeenCalledWith('/admin/product/price/exports', applied);
    await click(root, '重置');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/page', { pageNum: 1, pageSize: 20 });
  });
  it('勾选启用只提交规格、款号、版本和目标状态', async () => {
    const { root, control } = await mountList('productBarcode');
    control('record-table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '启用');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode/status', { id: row.id, itemId: row.itemId, version: 0, disabledFlag: false });
  });
});

describe('规格表单实际提交', () => {
  it('已锁定组合不允许重新选择，码值仍可按授权修改', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...row, combinationEditable: false } });
    const { controls } = await mount('productBarcode');
    expect(controls('picker')).toHaveLength(0);
    expect(controls('a-input')[0].props.disabled).toBe(false);
  });
  it('允许换色时仅提交变化的款色，不改写款码、品牌和条码', async () => {
    blocked.add('productBarcode.itemSizeId');
    blocked.add('productBarcode.barcode');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, combinationEditable: true } });
    const { controls, root } = await mount('productBarcode');
    controls('picker')[0].props.onChoose({ ...row, itemColorId: '22' });
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', { id: row.id, itemId: row.itemId, version: 0, itemColorId: '22' });
  });
  it('新增条码用款号版本且不回传价格或只读键', async () => {
    const { root, controls, reload } = await mount('productBarcode', true);
    controls('picker')[0].props.onChoose(row);
    controls('a-input')[0].props['onUpdate:value']('000040.00');
    await settle();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/barcode', {
      itemId: row.itemId, itemVersion: 8, itemColorId: '21', itemSizeId: '32', barcode: '000040.00',
    });
    expect(reload).toHaveBeenCalledWith(row.id);
  });
  it('新增价格用已有规格键，金额为零也可提交', async () => {
    const { root, controls } = await mount('productPrice', true);
    controls('picker')[0].props.onChoose(row);
    controls('decimal')[0].props['onUpdate:value']('0');
    await settle();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/product/price', { id: row.id, itemId: row.itemId, version: 0, tagPrice: '0' });
  });
  it('明细只提交已变更值，结果未知时阻止重复保存', async () => {
    api.putRequest.mockRejectedValueOnce({ code: 30004 });
    const { root, controls, reload } = await mount('productBarcode');
    controls('a-input')[0].props['onUpdate:value']('AA003');
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/product/barcode', { id: row.id, itemId: row.itemId, version: 0, barcode: 'AA003' });
    expect(controls('a-button').find((item) => content(item) === '保存')?.props.disabled).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
  it('审核后的价格不允许修改，隐藏金额控件不挂载', async () => {
    hidden.add('productPrice.costPrice');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, priceApprovedFlag: true } });
    const { root, controls } = await mount('productPrice');
    expect(controls('decimal')).toHaveLength(2);
    expect(controls('decimal').every((item) => item.props.disabled)).toBe(true);
    expect(content(root)).not.toContain('保存');
  });
});

describe('规格候选', () => {
  it('更换条码组合限定同一款号，价格新增支持按条码复核', async () => {
    const { default: Picker } = await vi.importActual<typeof import('/@/components/business/product/sku/components/variant-picker.vue')>(
      '/@/components/business/product/sku/components/variant-picker.vue'
    );
    prepare(Picker, '../components/variant-picker.vue');
    for (const price of [false, true]) {
      const root = node('root');
      const onChoose = vi.fn();
      const app = renderer.createApp(Picker, {
        module: price ? 'productPrice' : 'productBarcode',
        original: price ? undefined : { ...row, combinationEditable: true },
        onChoose,
      });
      app.provide(runtime.ssrContextKey, { modules: new Set() });
      for (const name of ['a-alert', 'a-form', 'a-form-item', 'a-input', 'a-space', 'a-row', 'a-pagination', 'a-button']) app.component(name, container(name));
      api.getRequest.mockResolvedValue({ data: { list: [{ ...row, itemColorId: '22' }], total: 1 } });
      const picker = app.mount(root) as InstanceType<typeof Picker>;
      cleanup.push(() => app.unmount());
      picker.showModal();
      await settle();
      if (price) {
        all(root).find((el) => el.props.placeholder === '扫描或输入条码')!.props['onUpdate:value'](row.barcode);
        all(root).find((el) => el.type === 'a-form')!.props.onFinish();
        await settle();
        expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/price/candidates', expect.objectContaining({ barcode: row.barcode }));
      } else expect(api.getRequest).toHaveBeenLastCalledWith('/admin/product/barcode/candidates', expect.objectContaining({ itemId: row.itemId }));
      const table = all(root).find((el) => el.type === 'record-table')!.props;
      table['custom-row'](table['data-source'][0]).onDblclick({ target: {} });
      await settle();
      expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ itemColorId: '22' }));
    }
  });
});
