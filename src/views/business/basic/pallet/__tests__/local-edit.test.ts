import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, ref, type SetupContext } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import { provideDesign } from '/@/components/business/design/page-design';
import PalletForm from '../form.vue';

const state = vi.hoisted(() => ({
  warning: vi.fn(),
  restore: vi.fn(async () => {}),
  reload: vi.fn(),
  api: { queryDetail: vi.fn(), create: vi.fn(), update: vi.fn(), load: vi.fn(), unload: vi.fn() },
  mayUpdate: true,
  revision: undefined as { value: number } | undefined,
  loadingBoxes: false,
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
    get permissionVersion() {
      return state.revision?.value;
    },
    hasPermission: (key: string) => ['basic:pallet:query', 'basic:pallet:add'].includes(key) ||
      (key === 'basic:pallet:update' && state.mayUpdate) ||
      (state.loadingBoxes && ['basic:pallet:load', 'basic:pallet:unload', 'stock:packing:query', 'basic:warehouse:query'].includes(key)),
    canViewField: (_: string, key: string) => key === 'name' || (key === 'code' && state.codeVisible) ||
      (state.loadingBoxes && ['warehouseId', 'boxCode', 'lines'].includes(key)),
    canEditField: (_: string, key: string) => key === 'name' || (key === 'code' && state.codeWritable) ||
      (state.loadingBoxes && ['boxCode', 'lines'].includes(key)),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: {
    setup(_: unknown, { slots, expose }: SetupContext) {
      expose({ resetChanges: vi.fn(), captureScroll: () => state.restore });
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
      return () => h(PalletForm, { ref: form, navigation: {}, onReloadList: state.reload });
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
  return { root, form, field, input, enter, save: () => click(root, '保存') };
}

describe('托盘编码编辑', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.mayUpdate = state.codeVisible = state.codeWritable = true;
    state.revision = ref(0);
    state.loadingBoxes = false;
    state.api.create.mockResolvedValue({ data: '1' });
    state.api.queryDetail.mockResolvedValue({ data: { id: '1', version: 3, name: '北区', code: 'TP01', autoCode: true } });
  });
  afterEach(() => unmount());

  it('保存后回读托盘和版本，后续修改不重复新增', async () => {
    const { root, form, enter, input, save } = await open();
    const first = { id: '1', version: 8, code: 'TP009', name: '新托盘' };
    state.api.queryDetail.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: { ...first, version: 13, name: '修订名称' } });
    await enter('name', '新托盘');
    await save();
    expect(form.value!.opened).toBe(true);
    expect(input('code').value).toBe(first.code);
    expect(all(root).find((el) => el.type === 'panel')?.props.dirty).toBe(false);
    await enter('name', '修订名称');
    await save();
    expect(state.api.create).toHaveBeenCalledOnce();
    expect(state.api.update).toHaveBeenCalledWith({ id: '1', version: 8, name: '修订名称', extensions: {} });
    expect(state.restore).toHaveBeenCalledTimes(2);
    expect(state.reload).toHaveBeenLastCalledWith('1');
    expect(input('name').value).toBe('修订名称');
    expect(form.value!.opened).toBe(true);
  });

  it('装盘后回读明细并保留扫码页签，下一箱沿用最新托盘版本', async () => {
    state.loadingBoxes = true;
    const first = { id: '1', version: 4, code: 'TP009', name: '托盘', warehouseId: '5', lines: [] };
    const loaded = { ...first, version: 7, loaded: true, lines: [{ id: '12', boxCode: 'BX01' }] };
    state.api.queryDetail.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: loaded })
      .mockResolvedValueOnce({ data: { ...loaded, version: 12, lines: [...loaded.lines, { id: '13', boxCode: 'BX02' }] } });
    const { root, form } = await open('1');
    const tabs = () => all(root).find((el) => el.type === 'tabs')!.props;
    const scanner = () => all(root).find((el) => el.type === 'input' && el.props.placeholder?.includes('扫描'))!.props;
    await click(root, '扫码装盘');
    for (const box of ['BX01', 'BX02']) {
      scanner()['onUpdate:value'](box);
      await settle();
      await click(root, '确认装盘');
      expect(form.value!.opened).toBe(true);
      expect(tabs()['active-key']).toBe('load');
      expect(scanner().value).toBe('');
    }
    expect(state.api.load).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: '1', version: 4, boxCode: 'BX01' }));
    expect(state.api.load).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: '1', version: 7, boxCode: 'BX02' }));
    expect(state.api.update).not.toHaveBeenCalled();
  });

  it('新增后无更新权限时保留只读托盘', async () => {
    state.mayUpdate = false;
    const { form, enter, input, save } = await open();
    await enter('name', '北区');
    await save();
    expect(form.value!.opened).toBe(true);
    expect(input('name').disabled).toBe(true);
    expect(input('code').value).toBe('TP01');
    expect(state.api.update).not.toHaveBeenCalled();
  });

  it('提交后权限更新立即清空托盘，写入返回成功时只提示核对', async () => {
    const { root, form, field, enter, save } = await open();
    state.api.create.mockImplementationOnce(async () => {
      state.revision!.value++;
      return { data: '1' };
    });
    await enter('name', '临时托盘');
    await save();
    expect(form.value!.opened).toBe(true);
    expect(field('name')).toBeUndefined();
    expect(all(root).find((el) => el.type === 'alert')?.props.message).toContain('托盘已更新');
    expect(state.api.queryDetail).not.toHaveBeenCalled();
    expect(state.api.create).toHaveBeenCalledOnce();
  });

  it('写入成功后回读失败显示已保存结果，并锁定重复提交', async () => {
    const { root, form, field, enter, save } = await open();
    state.api.queryDetail.mockRejectedValueOnce(new Error('详情不可访问'));
    await enter('name', '试验托盘');
    await save();
    expect(form.value!.opened).toBe(true);
    expect(field('name')).toBeUndefined();
    expect(all(root).find((el) => el.type === 'alert')?.props.message).toContain('托盘已更新');
    expect(state.api.create).toHaveBeenCalledOnce();
    expect(state.reload).toHaveBeenCalledWith('1');
  });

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
