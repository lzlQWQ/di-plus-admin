import dayjs from 'dayjs';
import { ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import Voucher from '/@/components/business/accounting/form.vue';
import Label from '/@/views/business/product/label/form.vue';
import Development from '/@/views/business/material/development/form.vue';
import Pricing from '/@/views/business/material/pricing/form.vue';

const mocks = vi.hoisted(() => ({ create: vi.fn(), detail: vi.fn(), load: vi.fn() }));
const extraDirty = ref(false);
vi.mock('ant-design-vue', () => ({
  message: { warning: vi.fn(), success: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({ CloseOutlined: 'close-icon', SearchOutlined: 'search-icon' }));
vi.mock('/@/api/business/material/development/development-api', () => ({ developmentApi: { create: mocks.create, queryDetail: mocks.detail } }));
vi.mock('/@/api/business/material/pricing/pricing-api', () => ({ materialPricingApi: { create: mocks.create } }));
vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: {} }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: {}, materialAccessoryApi: {} }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/components/business/order/components/po-grid', () => ({ materialVariants: vi.fn() }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('item-picker') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('partner') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('common-select') }));
vi.mock('/@/api/business/finance/accounting/accounting-api', () => ({ accountingApi: { subjects: async () => ({ data: [] }) } }));
vi.mock('/@/api/business/finance/finance-api', () => ({ expenseImages: [], expenseLinks: [], financeApi: vi.fn() }));
vi.mock('/@/api/business/cooperation/cooperation-api', () => ({ canView: vi.fn() }));
vi.mock('/@/api/business/cost/share/share-api', () => ({ costShareApi: {} }));
vi.mock('/@/api/business/product/label/label-api', () => ({ labelApi: { create: mocks.create, detail: mocks.detail } }));
vi.mock('/@/api/business/product/size-translate/size-translate-api', () => ({ sizeTranslateApi: {} }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), getSessionGeneration: () => 1, isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: (error: unknown) => { throw error; } } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/components/business/product/sku/access', () => ({ skuAccess: () => ({ view: () => true }) }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => {
    const recordId = ref<string>();
    return {
      design: { shown: () => true, schema: ref(), actionConfig: () => undefined, reset: vi.fn() },
      discardLoad: vi.fn(),
      problem: ref(''),
      patch: ref({}),
      ready: ref(true),
      dirty: extraDirty,
      recordId,
      async load(id?: string, ...args: unknown[]) {
        await mocks.load(id, ...args);
        recordId.value = id;
      },
      validate: () => true,
      attach: (body: object) => body,
    };
  },
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({ columns: () => [], patch: () => false, missing: () => undefined }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('fields') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('cell') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/views/business/product/label/components/barcode-picker.vue', () => ({ default: container('picker') }));

let cleanup: () => void;
function mount<T extends typeof Voucher | typeof Label | typeof Development | typeof Pricing>(component: T) {
  const app = renderer.createApp(component, component === Voucher ? { kind: 'voucher' } : {});
  const controls =
    'alert button date-picker form form-item input input-number pagination popconfirm qrcode select select-option space spin tag tree-select ' +
    'auto-complete col descriptions descriptions-item form-item-rest radio-group radio-button row textarea tabs tab-pane skeleton typography-text';
  for (const name of controls.split(' ')) app.component('a-' + name, container(name));
  const root = node('root');
  const form = app.mount(root) as InstanceType<T>;
  cleanup = () => app.unmount();
  const panel = () => all(root).find((el) => el.type === 'record-panel')!.props;
  const model = () => all(root).find((el) => el.type === 'form')!.props.model;
  return { root, form, panel, model };
}
afterEach(() => {
  cleanup();
  extraDirty.value = false;
});

describe('新建表单未保存提示', () => {
  it('面料开发单默认开单日期不触发提示，输入开发面料后连同默认日期提交', async () => {
    const { form, root, model } = mount(Development);
    await form.open();
    await settle();
    expect(await form.requestClose()).toBe(true);
    await form.open();
    await settle();
    model().name = '样布';
    await settle();
    expect(await form.requestClose()).toBe(false);
    const fields = { name: '样布', fillDate: dayjs().format('YYYY-MM-DD') };
    mocks.create.mockResolvedValueOnce({ data: '31' });
    mocks.detail.mockResolvedValueOnce({ data: { id: '31', version: 1, status: 'DRAFT', ...fields } });
    await click(root, '保存');
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(fields, undefined);
    expect(mocks.detail).toHaveBeenCalledExactlyOnceWith('31');
    expect(model()).toMatchObject({ id: '31', version: 1, ...fields });
  });

  it('阶梯损耗保留最小量零与生效日，清零与还原遵循数值比较', async () => {
    const { form, root, model, panel } = mount(Pricing);
    await form.open();
    await settle();
    expect(panel().dirty).toBe(false);
    model().minQty = undefined;
    await settle();
    expect(await form.requestClose()).toBe(false);
    model().minQty = '0.00';
    await settle();
    expect(panel().dirty).toBe(false);
    const input = { materialId: '17', unitName: '米', lossRate: '1' };
    Object.assign(model(), input);
    await settle();
    await click(root, '保存');
    expect(mocks.create).toHaveBeenCalledWith({ ...input, minQty: '0', validFrom: dayjs().format('YYYY-MM-DD') });
  });

  it('凭证的两条空分录和重开后生成的新行号都不触发提示，金额与扩展修改仍受保护', async () => {
    const { form, panel } = mount(Voucher);
    await form.showModal('add');
    await settle();
    expect(panel().draft.lines).toHaveLength(2);
    expect(await form.requestClose()).toBe(true);
    await form.showModal('add');
    await settle();
    expect(panel().dirty).toBe(false);
    const line = panel().draft.lines[0];
    line.debit = '0';
    await settle();
    expect(await form.requestClose()).toBe(false);
    line.debit = '';
    await settle();
    expect(panel().dirty).toBe(false);
    extraDirty.value = true;
    await settle();
    expect(await form.requestClose()).toBe(false);
    extraDirty.value = false;
    await settle();
    expect(await form.requestClose()).toBe(true);
  });

  it('制单日期默认今天，修改日期或备注拦截关闭，清空备注并还原日期后允许关闭', async () => {
    const { form, panel } = mount(Label);
    await form.showModal();
    await settle();
    const draft = panel().draft;
    const today = dayjs().format('YYYY-MM-DD');
    expect(draft.date).toBe(today);
    expect(panel().dirty).toBe(false);
    draft.date = '2000-01-01';
    await settle();
    expect(await form.requestClose()).toBe(false);
    draft.date = today;
    draft.remark = '保留';
    await settle();
    expect(await form.requestClose()).toBe(false);
    expect(panel().draft.remark).toBe('保留');
    draft.remark = '';
    await settle();
    expect(await form.requestClose()).toBe(true);
  });

  it('选择条码后保存仍提交默认日期及打印数量', async () => {
    const { form, root, panel } = mount(Label);
    await form.showModal();
    await settle();
    const lines = [{ skuId: '17', skuVersion: 1, quantity: 0 }];
    const date = panel().draft.date;
    all(root).find((el) => el.type === 'picker')!.props.onChoose(lines);
    await settle();
    expect(await form.requestClose()).toBe(false);
    mocks.create.mockResolvedValueOnce({ data: '32' });
    mocks.detail.mockResolvedValueOnce({ data: { id: '32', version: 1, approved: false, date, lines: [{ id: '65', ...lines[0] }] } });
    await click(root, '保存');
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({ date, lines });
    expect(mocks.detail).toHaveBeenCalledExactlyOnceWith('32');
    expect(panel().draft).toMatchObject({ id: '32', version: 1, date, lines: [{ id: '65', ...lines[0] }] });
    expect(panel().dirty).toBe(false);
  });

  it('异步打开已有打印单期间禁止关闭，加载完成后清空原备注仍视为修改', async () => {
    const { form, panel } = mount(Label);
    let finish!: () => void;
    mocks.load.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    mocks.detail.mockResolvedValueOnce({ data: { id: '17', version: 1, approved: false, date: '2026-01-02', remark: '原备注' } });
    const opened = form.showModal('17');
    await settle();
    expect(await form.requestClose()).toBe(false);
    finish();
    await opened;
    await settle();
    expect(panel().dirty).toBe(false);
    panel().draft.remark = '';
    await settle();
    expect(await form.requestClose()).toBe(false);
  });
});
