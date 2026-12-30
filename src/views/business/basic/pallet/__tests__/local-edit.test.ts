import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, ref, type SetupContext } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import { provideDesign } from '/@/components/business/design/page-design';
import PalletForm from '../form.vue';

const state = vi.hoisted(() => ({
  warning: vi.fn(),
  api: { queryDetail: vi.fn(), create: vi.fn(), update: vi.fn() },
  codeVisible: true,
  codeWritable: true,
}));
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('ant-design-vue', () => ({ message: { warning: state.warning, success: vi.fn() } }));
vi.mock('/@/lib/axios', () => ({ getRequest: async () => ({ data: { fields: [] } }) }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: vi.fn() }));
vi.mock('/@/api/business/basic/pallet/pallet-api', () => ({ palletApi: state.api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => ['basic:pallet:query', 'basic:pallet:add', 'basic:pallet:update'].includes(key),
    canViewField: (_: string, key: string) => key === 'name' || (key === 'code' && state.codeVisible),
    canEditField: (_: string, key: string) => key === 'name' || (key === 'code' && state.codeWritable),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: {
    setup(_: unknown, { slots, expose }: SetupContext) {
      expose({ resetChanges: vi.fn() });
      return () => h('panel', [slots.default?.(), slots.footer?.()]);
    },
  },
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-slot.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));

let unmount: () => void;
async function open(id?: string) {
  const root = node('root');
  const form = ref<InstanceType<typeof PalletForm>>();
  const app = renderer.createApp({
    setup() {
      provideDesign('basicPallet', true);
      return () => h(PalletForm, { ref: form, navigation: {} });
    },
  });
  for (const name of 'alert spin form card space button tag row col form-item input textarea tabs tab-pane popconfirm list list-item empty'.split(' '))
    app.component('a-' + name, container(name));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  await form.value!.showModal(id);
  await settle();
  const field = (name: string) => all(root).find((el) => el.type === 'form-item' && el.props.name === name);
  const input = (name: string) => field(name)!.children.find((el) => el.type === 'input')!.props;
  const enter = async (name: string, value: string) => {
    input(name)['onUpdate:value'](value);
    await settle();
  };
  return { field, input, enter, save: () => click(root, '保存') };
}

describe('托盘编码编辑', () => {
  beforeEach(() => {
    state.codeVisible = state.codeWritable = true;
    state.api.queryDetail.mockResolvedValue({ data: { id: '1', version: 3, name: '北区', code: 'TP01', autoCode: true } });
  });
  afterEach(() => unmount());

  it('新建时留空由系统发号', async () => {
    const { field, input, enter, save } = await open();
    expect(field('code')!.props.required).toBe(false);
    expect(input('code').placeholder).toContain('留空自动发号');
    await enter('name', '东区');
    await enter('code', '   ');
    await save();
    expect(state.api.create).toHaveBeenCalledWith({ name: '东区', extensions: {} });
  });

  it('自动码也可更正，编辑时阻止清空，修正后只发变更值和版本', async () => {
    const { field, input, enter, save } = await open('1');
    expect(field('code')!.props.required).toBe(true);
    expect(input('code')).toMatchObject({ disabled: false, placeholder: '请输入托盘编码' });
    await enter('code', '   ');
    await save();
    expect(state.warning).toHaveBeenCalledWith('请填写托盘编码');
    expect(state.api.update).not.toHaveBeenCalled();
    await enter('code', ' 002a ');
    await save();
    expect(state.api.update).toHaveBeenCalledWith({ id: '1', version: 3, code: '002a', extensions: {} });
  });

  it.each([true, false])('无编码修改权时仍可改名称，编码可见 = %s', async (visible) => {
    state.codeVisible = visible;
    state.codeWritable = false;
    if (!visible) state.api.queryDetail.mockResolvedValue({ data: { id: '1', version: 3, name: '北区' } });
    const { field, input, enter, save } = await open('1');
    if (visible) {
      expect(field('code')!.props.required).toBe(false);
      expect(input('code').disabled).toBe(true);
      expect(input('code').placeholder).toBeUndefined();
    } else expect(field('code')).toBeUndefined();
    await enter('name', '南区');
    await save();
    expect(state.api.update).toHaveBeenCalledWith({ id: '1', version: 3, name: '南区', extensions: {} });
  });
});
