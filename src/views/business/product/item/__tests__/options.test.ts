import { beforeEach, expect, it, vi } from 'vitest';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { draftOf } from '/@/api/business/product/item/item-model';
import Fields from '../components/item-fields.vue';

const env = vi.hoisted(() => ({ options: vi.fn(), queryList: vi.fn(), error: vi.fn(), session: 1 }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: env }));
vi.mock('/@/api/business/product/size-group/size-group-api', () => ({ productSizeApi: { queryList: env.queryList } }));
vi.mock('/@/api/business/product/standard/standard-api', () => ({ productStandardApi: {} }));
vi.mock('/@/api/business/product/category/category-api', () => ({ productCategoryApi: {} }));
vi.mock('/@/api/business/product/style/style-api', () => ({ productStyleApi: {} }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canViewField: (_: string, key: string) => key === 'unitId',
    canEditField: () => true,
  }),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => env.session,
  isCurrentSession: (s: number) => s === env.session,
  isStaleSessionError: () => false,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: env.error } }));
vi.mock('ant-design-vue', () => ({ message: {}, Modal: {} }));
vi.mock('/@/components/business/design/page-design', () => ({
  useDesign: () => ({ fields: { value: [] }, shown: () => true, schema: { value: {} } }),
}));
vi.mock('/@/components/business/archive-columns.vue', () => ({ default: container('columns') }));
vi.mock('/@/components/business/design/field-slot.vue', () => ({ default: container('slot') }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: container('tree') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: container('boolean') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('common') }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: container('dict') }));

const unit = { field: 'unitId', id: '12', dataLabel: '件' };
beforeEach(() => {
  vi.clearAllMocks();
  env.options.mockResolvedValue({ data: [unit] });
});

function mount(values: { id?: string; unitId?: string; seasonId?: string }) {
  const root = node('root');
  const app = renderer.createApp(Fields, { section: 'base', readonly: false, modelValue: { ...draftOf(), ...values } });
  const controls = 'card row col form-item space-compact button select input modal alert form space textarea input-number';
  for (const name of controls.split(' ')) app.component('a-' + name, container(name));
  app.mount(root);
  return { dict: () => all(root).find((x) => x.type === 'dict')!.props, close: () => app.unmount() };
}

it('空白款号或仅有无权字段时不预取，展开期间重复事件只查一次', async () => {
  const vm = mount({ seasonId: '22' });
  try {
    await settle();
    expect(env.options).not.toHaveBeenCalled();
    expect(env.queryList).not.toHaveBeenCalled();
    vm.dict().onOpen();
    vm.dict().onOpen();
    await settle();
    expect(env.options).toHaveBeenCalledTimes(1);
    expect(vm.dict().options).toEqual([unit]);
    expect(env.error).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it.each([{ id: '1', unitId: '12' }, { unitId: '12' }])('详情或复制时回显已选单位 %o', async (values) => {
  const vm = mount(values);
  try {
    await settle();
    expect(env.options).toHaveBeenCalledTimes(1);
    expect(vm.dict().options).toEqual([unit]);
    expect(vm.dict().value).toBe('12');
  } finally {
    vm.close();
  }
});
