import { expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const showModal = vi.hoisted(() => vi.fn());
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) }, message: { loading: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: container('plus') }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canEditField: () => true, canViewField: () => true }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/api/business/project/project-api', () => ({
  projectApi: () => ({ page: async () => ({ list: [{ id: '1' }, { id: '2' }], total: 2 }) }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('tools') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/views/business/project/components/design-allocation.vue', () => ({ default: container('allocation') }));
vi.mock('/@/views/business/project/components/bid-closing.vue', () => ({ default: container('closing') }));
vi.mock('/@/views/business/project/form.vue', () => ({
  default: { ...container('form-panel'), methods: { requestClose: () => true, showModal } },
}));

async function mount() {
  const root = node('root');
  const app = renderer.createApp(List, { kind: 'design' });
  const controls = 'alert button card form form-item input list list-item modal pagination radio radio-group row select space tag textarea';
  for (const name of controls.split(' ')) app.component('a-' + name, container(name));
  app.mount(root);
  await settle();
  const table = all(root).find((target) => target.type === 'table')!.props;
  const create = all(root).find((target) => target.type === 'button' && content(target).trim() === '新建')!.props;
  const open = (id: string) => table.customRow({ id }).onDblclick({ target: {} });
  return { create, table, open, close: () => app.unmount() };
}

it('设计项目等待详情期间不能切到另一条或重复新建，完成后解锁', async () => {
  let complete!: () => void;
  showModal.mockImplementationOnce(() => new Promise<void>((done) => (complete = done)));
  const vm = await mount();
  try {
    vm.open('1');
    await settle();
    expect(vm.create.disabled).toBe(true);
    expect(vm.table.loading).toBe(false);
    vm.open('2');
    await vm.create.onClick();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(showModal).toHaveBeenCalledWith('1');
    complete();
    await settle();
    expect(vm.create.disabled).toBe(false);
    vm.open('2');
    await settle();
    expect(showModal).toHaveBeenLastCalledWith('2');
  } finally {
    vm.close();
  }
});

it('同一轮重复新建只打开一次，请求失败后允许重试', async () => {
  let fail!: (error: Error) => void;
  showModal.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
  const vm = await mount();
  try {
    const pending = Promise.all([vm.create.onClick(), vm.create.onClick()]);
    await settle();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(vm.create.loading).toBe(true);
    fail(new Error('无法加载'));
    await expect(pending).rejects.toThrow('无法加载');
    await settle();
    expect(vm.create.loading).toBe(false);
    await vm.create.onClick();
    expect(showModal).toHaveBeenCalledTimes(2);
  } finally {
    vm.close();
  }
});
