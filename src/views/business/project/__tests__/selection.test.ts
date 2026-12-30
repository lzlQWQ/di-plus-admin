import { expect, it, vi } from 'vitest';
import { defineComponent, h, onMounted } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const showModal = vi.hoisted(() => vi.fn());
const bid = vi.hoisted(() => ({
  detail: vi.fn(), transition: vi.fn(), warning: vi.fn(), allowed: true, session: 1,
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { loading: vi.fn(), warning: bid.warning, success: vi.fn() },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: container('plus') }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (permission: string) => permission !== 'project:bid:award' || bid.allowed, canEditField: () => true, canViewField: () => true }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => bid.session, isCurrentSession: (value: number) => bid.session === value }));
vi.mock('/@/api/business/project/project-api', () => ({
  projectApi: (kind: string) => ({
    page: async () => ({ list: kind === 'bid' ? [{ id: '1', version: 4, status: 'SUBMITTED' }, { id: '2', version: 2, status: 'SUBMITTED' }] : [{ id: '1' }, { id: '2' }], total: 2 }),
    detail: bid.detail, transition: bid.transition,
  }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: container('tools') }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { slots, attrs, expose }) {
      const reset = () => (attrs.onLocalRows as ((items: unknown) => void) | undefined)?.(attrs['data-source']);
      onMounted(reset);
      expose({ reset });
      return () => h('table', attrs, [
        slots.action?.(),
        ...(attrs.onLocalRows ? (attrs['data-source'] as object[]).flatMap((record) =>
          (attrs.columns as object[]).map((column) => slots.bodyCell?.({ column, record }))
        ) : []),
      ]);
    },
  }),
}));
vi.mock('/@/views/business/project/components/design-allocation.vue', () => ({ default: container('allocation') }));
vi.mock('/@/views/business/project/components/bid-closing.vue', () => ({ default: container('closing') }));
vi.mock('/@/views/business/project/form.vue', () => ({
  default: { ...container('form-panel'), methods: { requestClose: () => true, showModal } },
}));

async function mount(kind: 'design' | 'bid' = 'design') {
  const root = node('root');
  const app = renderer.createApp(List, { kind });
  const controls = 'alert button card checkbox form form-item form-item-rest input list list-item modal pagination radio radio-group row select space tag textarea';
  for (const name of controls.split(' ')) app.component('a-' + name, container(name));
  app.mount(root);
  await settle();
  const table = all(root).find((target) => target.type === 'table')!.props;
  const create = all(root).find((target) => target.type === 'button' && content(target).trim() === '新建')!.props;
  const open = (id: string) => table.customRow({ id }).onDblclick({ target: {} });
  return { root, create, table, open, close: () => app.unmount() };
}

const project = {
  id: '1', version: 4, status: 'SUBMITTED',
  lines: [
    { id: '9007199254740993201', itemName: '外套', quantity: 12 },
    { id: '9007199254740993202', itemName: '马甲', quantity: 36 },
    { id: '9007199254740993203', itemName: '长裤', quantity: 10 },
  ],
};

async function award(detail = project) {
  bid.transition.mockReset();
  bid.warning.mockClear();
  bid.detail.mockResolvedValueOnce(detail);
  const vm = await mount('bid');
  vm.table.rowSelection.onChange(['1']);
  await settle();
  await click(vm.root, '登记结果');
  const list = () => all(vm.root);
  const table = () => list().find((n) => n.type === 'table' && n.props.onLocalRows)?.props;
  const button = (label: string) => list().find((n) => n.type === 'button' && content(n).trim() === label)?.props;
  const input = (type: string, index = 0) => list().filter((n) => n.type === type)[index].props;
  return { ...vm, list, detailTable: table, button, input };
}

it('标段默认只补勾选的可见空项，覆盖先确认，取消不写入，核对全部后提交所有标段', async () => {
  const vm = await award();
  try {
    const detail = vm.detailTable()!;
    const rows = detail['data-source'];
    expect(detail['row-selection'].selectedRowKeys).toEqual([]);
    expect(vm.input('checkbox').checked).toBe(true);
    vm.input('radio-group', 0)['onUpdate:value'](false);
    vm.input('radio-group', 2)['onUpdate:value'](false);
    vm.input('input', 1)['onUpdate:value'](' 手填说明 ');
    vm.input('textarea')['onUpdate:value'](' 整单核对 ');
    await click(vm.root, '全选当前（3）');
    detail.onLocalRows(rows.slice(0, 2));
    await settle();
    expect(vm.detailTable()!['row-selection'].selectedRowKeys).toEqual(rows.slice(0, 2).map((row: { id: string }) => row.id));
    expect(content(vm.root)).toContain('隐藏 1 个');
    await click(vm.root, '设为中标（1）');
    expect(rows.map((row: { passed: boolean }) => row.passed)).toEqual([false, true, false]);
    const submit = vm.button('提交全部标段（3）')!;
    expect(submit.disabled).toBe(true);
    await submit.onClick();
    expect(bid.transition).not.toHaveBeenCalled();
    await click(vm.root, '全选当前（2）');
    vm.input('checkbox')['onUpdate:checked'](false);
    await settle();
    await click(vm.root, '设为中标（1）');
    expect(content(vm.root)).toContain('其中 1 个已有相反结果');
    const cancel = vm.list().find((n) => n.type === 'modal' && n.props.title === '核对标段结果覆盖范围')!;
    await click(cancel, '取消');
    expect(rows[0].passed).toBe(false);
    await click(vm.root, '设为中标（1）');
    await click(vm.root, '确认覆盖（1）');
    expect(rows[0].passed).toBe(true);
    expect(rows[2].passed).toBe(false);
    expect(vm.input('checkbox').checked).toBe(true);
    await click(vm.root, '查看全部标段（3）');
    expect(content(vm.root)).toContain('整单 3 个标段，中标 2 个，未中标 1 个，未登记 0 个');
    expect(submit.disabled).toBe(false);
    await Promise.all([submit.onClick(), submit.onClick()]);
    expect(bid.transition).toHaveBeenCalledTimes(1);
    expect(bid.transition).toHaveBeenCalledWith('award', {
      id: '1', version: 4, opinion: '整单核对', passed: undefined,
      awards: [
        { id: project.lines[0].id, passed: true, opinion: '手填说明' },
        { id: project.lines[1].id, passed: true, opinion: undefined },
        { id: project.lines[2].id, passed: false, opinion: undefined },
      ],
    });
  } finally {
    vm.close();
  }
});

it('覆盖中改变筛选范围使原确认失效，缺失标段结果、切换会话和切换项目均不得提交', async () => {
  const vm = await award();
  try {
    vm.input('radio-group')['onUpdate:value'](true);
    vm.input('textarea')['onUpdate:value']('核对');
    await click(vm.root, '全选当前（3）');
    vm.input('checkbox')['onUpdate:checked'](false);
    await settle();
    await click(vm.root, '设为未中标（3）');
    const confirm = vm.button('确认覆盖（1）')!.onClick;
    const detail = vm.detailTable()!;
    const rows = detail['data-source'];
    detail.onLocalRows([rows[0]]);
    await settle();
    await confirm();
    expect(rows[0].passed).toBe(true);
    expect(rows[1].passed).toBeUndefined();
    await click(vm.root, '查看全部标段（3）');
    const submit = vm.button('提交全部标段（3）')!;
    expect(submit.disabled).toBe(true);
    await click(vm.root, '全选当前（3）');
    await click(vm.root, '设为未中标（2）');
    expect(submit.disabled).toBe(false);
    bid.session++;
    await submit.onClick();
    bid.session--;
    bid.allowed = false;
    await submit.onClick();
    bid.allowed = true;
    vm.table.rowSelection.onChange(['2']);
    await settle();
    await submit.onClick();
    expect(bid.transition).not.toHaveBeenCalled();
  } finally {
    bid.session = 1;
    bid.allowed = true;
    vm.close();
  }
});

it('项目版本变化、重复标段和缺少登记权均不得开启结果编辑', async () => {
  for (const detail of [{ ...project, version: 5 }, { ...project, lines: [project.lines[0], project.lines[0]] }]) {
    const vm = await award(detail);
    try {
      expect(vm.detailTable()).toBeUndefined();
      expect(bid.warning).toHaveBeenCalledTimes(1);
    } finally {
      vm.close();
    }
  }
  bid.allowed = false;
  const vm = await mount('bid');
  try {
    vm.table.rowSelection.onChange(['1']);
    await settle();
    expect(content(vm.root)).not.toContain('登记结果');
  } finally {
    bid.allowed = true;
    vm.close();
  }
});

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
