import { expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import PricingForm from '/@/views/business/material/pricing/form.vue';

const api = vi.hoisted(() => ({ rule: vi.fn(), detail: vi.fn(), categories: vi.fn() }));
const user = reactive({
  permissionsReady: true,
  loginStamp: 'A',
  permissionVersion: 1,
  hasPermission: () => true,
  canViewField: () => true,
  canEditField: () => true,
});
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => user.loginStamp,
  isCurrentSession: (stamp: string) => stamp === user.loginStamp,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: (e: unknown) => { throw e; } } }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: { queryDetail: api.detail }, materialAccessoryApi: {} }));
vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: { queryList: api.categories } }));
vi.mock('/@/api/business/material/pricing/pricing-api', () => ({ materialPricingApi: { queryDetail: api.rule } }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ design: { schema: {}, shown: () => true }, patch: {}, dirty: {}, load: vi.fn() }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({ setup: (_, { slots }) => () => h('panel', slots.default?.()) }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('partner') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('currency') }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('picker') }));

it('定价详情不预取物料与全量分类，按需共用同次请求，权限变化丢弃迟到的分类响应', async () => {
  const rule = { id: '11', version: 2, status: 'DRAFT', materialId: '20', categoryId: '30', categoryName: '已选分类' };
  api.rule.mockResolvedValue({ data: rule });
  api.detail.mockResolvedValue({ data: { id: '20', categoryId: '30', specs: [{ name: 'S' }] } });
  api.categories.mockResolvedValue({ data: [{ id: '30', name: '分类A' }] });
  const root = node('root');
  const app = renderer.createApp(PricingForm);
  for (const name of ['spin', 'form', 'form-item', 'row', 'col', 'alert', 'tag', 'button', 'select', 'space', 'auto-complete',
    'date-picker', 'textarea', 'input', 'descriptions', 'descriptions-item', 'form-item-rest', 'radio-group', 'radio-button'])
    app.component('a-' + name, container(name));
  const vm = app.mount(root) as unknown as InstanceType<typeof PricingForm>;
  const control = (field: string, type: string) => {
    const item = all(root).find((n) => n.type === 'form-item' && n.props.name === field)!;
    expect(item, field).toBeDefined();
    return all(item).find((n) => n.type === type)!.props;
  };
  const choose = () => control('categoryId', 'select');
  try {
    await vm.open('11');
    await settle();
    expect(choose().options[0].label).toBe('已选分类');
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.categories).not.toHaveBeenCalled();
    control('unitName', 'auto-complete').onFocus();
    expect(api.detail).not.toHaveBeenCalled();
    control('spec', 'auto-complete').onFocus();
    control('colorCode', 'auto-complete').onFocus();
    await settle();
    expect(api.detail).toHaveBeenCalledTimes(1);
    expect(api.categories).not.toHaveBeenCalled();
    choose().onDropdownVisibleChange(true);
    user.permissionVersion++;
    await settle();
    expect(choose().options[0].label).toBe('已选分类');
    choose().onDropdownVisibleChange(true);
    await settle();
    expect(choose().options[0].label).toBe('分类A');
    choose().onDropdownVisibleChange(true);
    expect(api.categories).toHaveBeenCalledTimes(2);
    expect(api.detail).toHaveBeenCalledTimes(2);
  } finally {
    app.unmount();
  }
});
