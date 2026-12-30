import { expect, it, vi } from 'vitest';
import { TableOperator, useDefaultColumnVisibility } from '/@/test-utils/reference-layout';
import { defineComponent, h, onMounted } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';

const showModal = vi.hoisted(() => vi.fn());
const bid = vi.hoisted(() => ({
  detail: vi.fn(), transition: vi.fn(), warning: vi.fn(), allowed: true, session: 1,
  references: vi.fn(), resources: new Set<string>(),
  pageRows: [] as { id: string; customerId?: string; customerIdLabel?: string }[],
  denied: new Set<string>(), companyColumns: undefined as { dataIndex: string }[] | undefined,
}));
vi.mock('/@/lib/axios', () => ({ getRequest: bid.references }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { loading: vi.fn(), warning: bid.warning, success: vi.fn() },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: container('plus') }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: bid.resources,
    hasPermission: (permission: string) => !bid.denied.has(permission) && (permission !== 'project:bid:award' || bid.allowed),
    canEditField: () => true,
    canViewField: (module: string, key: string) => !bid.denied.has(module + '.' + key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => bid.session, isCurrentSession: (value: number) => bid.session === value }));
vi.mock('/@/api/business/project/project-api', () => ({
  projectApi: (kind: string) => ({
    page: async () => ({
      list: bid.pageRows.length ? bid.pageRows : kind === 'bid'
        ? [{ id: '1', version: 4, status: 'SUBMITTED' }, { id: '2', version: 2, status: 'SUBMITTED' }]
        : [{ id: '1' }, { id: '2' }],
      total: bid.pageRows.length || 2,
    }),
    detail: bid.detail, transition: bid.transition,
  }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, expose }) {
      expose({
        referencesReady: true,
        get arranged() { return bid.companyColumns ?? attrs.columns; },
      });
      return () => h('tools', attrs);
    },
  }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { slots, attrs, expose }) {
      useDefaultColumnVisibility(attrs);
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

const customerKey = '9007199254740993555';
const withCustomer = { id: '1', customerId: customerKey, customerIdLabel: '客户甲' };
const customerField = 'reference.customerId.customer.ext_delivery';

it.each(['design', 'bid'] as const)('%s 列表按客户键读取动态值，换序后跟随客户列，隐藏时清除展示', async (kind) => {
  bid.resources.add('customer');
  bid.pageRows = [withCustomer, { ...withCustomer, id: '2' }, { id: '3', customerId: '42' }, { id: '4', customerIdLabel: '客户甲' }];
  bid.references.mockReset().mockResolvedValue({
    data: { columns: [{ code: 'ext_delivery', label: '交期' }], rows: [{ id: customerKey, values: { ext_delivery: '三天' } }] },
  });
  const vm = await mount(kind);
  try {
    await settle();
    expect(bid.references).toHaveBeenCalledTimes(1);
    expect(bid.references).toHaveBeenCalledWith('/admin/pageFields/customer/references', { view: 'list', ids: customerKey });
    const operator = all(vm.root).find((node) => node.type === 'operator')!.props;
    const columns = operator['model-value'] as { dataIndex: string }[];
    expect(columns.some((column) => column.dataIndex === customerField)).toBe(false);
    const name = columns.find((c) => c.dataIndex === 'name')!;
    const customer = columns.find((c) => c.dataIndex === 'customerId')!;
    operator['onUpdate:modelValue']([{ ...customer, width: 240 }, name]);
    await settle();
    const [base, field, last] = vm.table.columns;
    expect(base).toMatchObject({ title: '客户', width: 240, headerQuery: 'resize' });
    expect(field).toMatchObject({ title: '客户·交期', dataIndex: customerField, headerQuery: 'resize' });
    expect(last.dataIndex).toBe('name');
    expect(bid.pageRows.map(base.companyDisplay)).toEqual(['客户甲', '客户甲', '—', '—']);
    expect(bid.pageRows.map(field.companyDisplay)).toEqual(['三天', '三天', '—', '—']);
    bid.pageRows = [{ id: '5' }];
    await operator.refresh();
    await settle();
    expect(vm.table.columns).toEqual([name]);
    expect(bid.references).toHaveBeenCalledTimes(1);
    expect(field.companyDisplay(withCustomer)).toBe('—');
    bid.pageRows = [withCustomer];
    await operator.refresh();
    await settle();
    expect(vm.table.columns[0]).toMatchObject({ dataIndex: 'customerId', width: 240 });
    expect(vm.table.columns[1].companyDisplay(withCustomer)).toBe('三天');
    const restored = vm.table.columns[1];
    operator['onUpdate:modelValue']([name]);
    await settle();
    expect(vm.table.columns).toEqual([name]);
    expect(restored.companyDisplay(withCustomer)).toBe('—');
    expect(base.companyDisplay(withCustomer)).toBe('—');
    expect(bid.references).toHaveBeenCalledTimes(2);
  } finally {
    vm.close();
    bid.pageRows = [];
    bid.resources.clear();
  }
});

it('旧分页缺少客户键或标签、公司隐藏客户、项目或档案撤权时均不加空列或读取动态值', async () => {
  bid.resources.add('customer');
  bid.references.mockReset();
  try {
    for (const [kind, denied] of [
      ['design', '旧接口'], ['bid', '公司隐藏'], ['design', 'designTask.customerId'],
      ['bid', 'bidProject.customerId'], ['design', 'customer.name'], ['bid', 'customer:archive:query'],
    ] as const) {
      bid.pageRows = denied === '旧接口' ? [{ id: '1' }, { id: '2', customerId: customerKey }, { id: '3', customerIdLabel: '客户甲' }] : [withCustomer];
      bid.companyColumns = denied === '公司隐藏' ? [{ dataIndex: 'name' }] : undefined;
      bid.denied = new Set([denied]);
      const vm = await mount(kind);
      try {
        await settle();
        const keys = vm.table.columns.map((column: { dataIndex: string }) => column.dataIndex);
        expect(keys, denied).toContain('name');
        expect(keys, denied).not.toContain('customerId');
        expect(keys, denied).not.toContain(customerField);
        expect(bid.references, denied).not.toHaveBeenCalled();
      } finally {
        vm.close();
      }
    }
  } finally {
    bid.pageRows = [];
    bid.companyColumns = undefined;
    bid.denied.clear();
    bid.resources.clear();
  }
});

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

it('标段登记成功后仍在原弹窗显示回读结果，不重复提交', async () => {
  const vm = await award();
  try {
    vm.input('textarea')['onUpdate:value']('初次登记');
    await click(vm.root, '全选当前（3）');
    await click(vm.root, '设为中标（3）');
    const submit = vm.button('提交全部标段（3）')!.onClick;
    bid.transition.mockResolvedValueOnce(project.id);
    bid.detail.mockResolvedValueOnce({
      ...project, version: 5, status: 'AWARDED', opinion: '已核对',
      lines: project.lines.map((row) => ({ ...row, passed: true, opinion: '已中标' })),
    });
    await submit();
    await settle();
    expect(vm.input('modal').open).toBe(true);
    expect(vm.input('textarea').value).toBe('已核对');
    expect(vm.detailTable()!['data-source'][0].opinion).toBe('已中标');
    expect(vm.button('提交全部标段（3）')).toBeUndefined();
    await submit();
    expect(bid.transition).toHaveBeenCalledTimes(1);
    await click(vm.root, '关闭');
    expect(vm.input('modal').open).toBe(false);
  } finally {
    vm.close();
  }
});

it('登记结果按报价外键补列，保留原标段键且不回传报价外键或动态值', async () => {
  const targetId = '9007199254740993555';
  bid.resources.add('sampleQuote');
  bid.references.mockResolvedValue({
    data: { columns: [{ code: 'ext_note', label: '工艺' }], rows: [{ id: targetId, values: { ext_note: '针织' } }] },
  });
  const lines = project.lines.map((row, i) => i ? row : { ...row, targetId, targetIdLabel: '报价单' });
  const vm = await award({ ...project, lines });
  try {
    await settle();
    const table = vm.detailTable()!;
    expect(bid.references).toHaveBeenCalledWith('/admin/pageFields/sampleQuote/references', { view: 'detail', ids: targetId });
    const column = table.columns.find((item: { reference?: boolean }) => item.reference);
    expect(column.companyDisplay(table['data-source'][0])).toBe('针织');
    expect(column.companyDisplay(table['data-source'][1])).toBe('—');
    vm.input('textarea')['onUpdate:value']('已核对');
    await click(vm.root, '全选当前（3）');
    await click(vm.root, '设为中标（3）');
    bid.transition.mockResolvedValueOnce(project.id);
    bid.detail.mockResolvedValueOnce({ ...project, version: 5, status: 'AWARDED', lines: lines.map((row) => ({ ...row, passed: true })) });
    await click(vm.root, '提交全部标段（3）');
    expect(bid.transition.mock.calls[0][1].awards).toEqual(project.lines.map((row) => ({ id: row.id, passed: true, opinion: undefined })));
    expect(vm.detailTable()!['data-source'][0].targetId).toBe(targetId);
  } finally {
    vm.close();
    bid.resources.clear();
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

it('保存刷新保留可见勾选并定位当前项目，普通查询继续清空选择', async () => {
  const vm = await mount('bid');
  try {
    vm.table.rowSelection.onChange(['1', '2']);
    await settle();
    const panel = all(vm.root).find((element) => element.type === 'form-panel')!.props;
    await panel.onReloadList('2');
    await settle();
    expect(vm.table.rowSelection.selectedRowKeys).toEqual(['1', '2']);
    expect(vm.table.customRow({ id: '2' })['aria-current']).toBe(true);
    expect(showModal).not.toHaveBeenCalled();
    await all(vm.root).find((element) => element.type === 'form')!.props.onFinish();
    await settle();
    expect(vm.table.rowSelection.selectedRowKeys).toEqual([]);
    expect(vm.table.customRow({ id: '2' })['aria-current']).toBeUndefined();
  } finally {
    vm.close();
  }
});
