import { expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  createBatch: vi.fn(),
  update: vi.fn(),
  detail: vi.fn(),
  warning: vi.fn(),
  reset: vi.fn(),
  denied: '',
}));
vi.mock('/@/api/business/attendance/record/record-api', () => ({ attendanceApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canViewField: (_resource: string, key: string) => key !== api.denied,
    canEditField: (_resource: string, key: string) => key !== api.denied,
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, info: vi.fn(), success: vi.fn() } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('employees') }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({
    schema: { value: { revision: 4 } },
    reset: api.reset,
    shown: () => true,
    fields: { value: [] },
    values: { value: {} },
    initial: { value: {} },
    patch: { value: { custom: ['0'] } },
  }),
  fieldIssue: vi.fn(),
}));
vi.mock('/@/components/business/design/field-slot.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('panel', attrs, slots.default?.()),
  }),
}));

async function mountForm(mode: 'record' | 'rule', id?: string) {
  vi.clearAllMocks();
  api.denied = '';
  const root = node('root');
  const app = renderer.createApp(Form, { mode });
  for (const tag of [
    'row', 'col', 'spin', 'form', 'form-item', 'select', 'input', 'date-picker', 'time-picker', 'checkbox', 'checkbox-group',
    'alert', 'space', 'input-number', 'radio-group', 'radio', 'textarea', 'descriptions', 'descriptions-item', 'button',
  ]) app.component('a-' + tag, container(tag));
  const vm = app.mount(root) as unknown as { showModal: (row?: { id: string }) => Promise<void> };
  await vm.showModal(id ? { id } : undefined);
  await settle();
  const props = (type: string) => all(root).find((el) => el.type === type)!.props;
  return {
    app,
    controls: (type: string) => all(root).filter((el) => el.type === type).map((el) => el.props),
    draft: props('form').model,
    save: () => props('panel')['save-changes'](),
    employees: (ids: string[]) => props('employees')['onUpdate:value'](ids),
  };
}

it('多人提交逐人保留字符串主键与扩展值，不提交无权属性，不重复新建', async () => {
  const { app, employees, draft, save, controls } = await mountForm('record');
  try {
    api.createBatch.mockResolvedValueOnce({ data: 2 });
    const ids = ['991234567890123456', '991234567890123457'];
    Object.assign(draft, { kind: 'SCHEDULE', ruleId: '15', day: '2027-01-04', weekMask: 31, remark: '无权限' });
    api.denied = 'remark';
    employees(ids);
    await Promise.all([save(), save()]);
    expect(api.create).not.toHaveBeenCalled();
    await settle();
    expect(controls('panel')[0].open).toBe(true);
    expect(controls('alert')[0].message).toContain('已生成 2 张待审单');
    expect(controls('panel')[0]['save-changes']).toBeUndefined();
    expect(api.createBatch).toHaveBeenCalledOnce();
    expect(api.createBatch).toHaveBeenCalledWith(
      ids.map((employeeId) => ({ kind: 'SCHEDULE', ruleId: '15', day: '2027-01-04', weekMask: 31, employeeId, extensions: { custom: ['0'] } }))
    );
  } finally {
    app.unmount();
  }
});

it('跨夜补卡可将起止同时设为次日，修改时分保留次日，错选同日结束则不提交', async () => {
  const { app, draft, save, controls, employees } = await mountForm('record');
  try {
    Object.assign(draft, { kind: 'CORRECTION', day: '2027-01-04', startMinute: 0, endMinute: 119, remark: '跨夜班' });
    employees(['18']);
    await settle();
    const checkboxes = controls('checkbox');
    expect(checkboxes).toHaveLength(2);
    checkboxes[0].onChange({ target: { checked: true } });
    await save();
    expect(api.create).not.toHaveBeenCalled();
    controls('time-picker')[0].onChange(undefined, '00:15');
    checkboxes[1].onChange({ target: { checked: true } });
    await save();
    expect(api.create).toHaveBeenCalledWith('record', expect.objectContaining({ startMinute: 1455, endMinute: 1559 }));
  } finally {
    app.unmount();
  }
});

it('班次首段和点名的开始时间只允许当天', async () => {
  const { app, draft, controls } = await mountForm('rule');
  try {
    draft.kind = 'SHIFT';
    await settle();
    expect(controls('time-picker')).toHaveLength(6);
    expect(controls('checkbox')).toHaveLength(5);
    draft.kind = 'ROLL_CALL';
    await settle();
    expect(controls('time-picker')).toHaveLength(1);
    expect(controls('checkbox')).toHaveLength(0);
  } finally {
    app.unmount();
  }
});

it('空选、重复人员和超限不提交，单人沿用原接口', async () => {
  const { app, employees, draft, save } = await mountForm('record');
  try {
    Object.assign(draft, { kind: 'CLOCK', day: '2027-01-04', startMinute: 0, endMinute: 60 });
    for (const ids of [[], ['10', '10'], Array.from({ length: 101 }, (_, i) => String(i + 1))]) {
      employees(ids);
      await save();
    }
    expect(api.warning).toHaveBeenCalledTimes(3);
    expect(api.createBatch).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    employees(['17']);
    await save();
    expect(api.create).toHaveBeenCalledWith('record', expect.objectContaining({ employeeId: '17', startMinute: 0 }));
  } finally {
    app.unmount();
  }
});

it('补录或删除时段只发送差异，第三段清空用 null', async () => {
  const id = '234';
  api.detail.mockResolvedValue({
    data: {
      id, version: 0, name: '早班', kind: 'SHIFT', startMinute: 420, endMinute: 660,
      secondStartMinute: 720, secondEndMinute: 960, thirdStartMinute: 1020, thirdEndMinute: 1200,
    },
  });
  const { app, draft, save } = await mountForm('rule', id);
  try {
    draft.thirdEndMinute = undefined;
    await save();
    expect(api.update).not.toHaveBeenCalled();
    draft.thirdStartMinute = undefined;
    await save();
    expect(api.update).toHaveBeenCalledWith('rule', { id, version: 0, thirdStartMinute: null, thirdEndMinute: null, extensions: { custom: ['0'] } });
  } finally {
    app.unmount();
  }
});

it('单人新建原位读取审批状态和扩展值，二次修改沿用回读版本，已审核只读', async () => {
  const id = '9007199254740993377';
  const row = { id, version: 5, kind: 'CLOCK', day: '2027-01-04', employeeId: '17', startMinute: 0, endMinute: 60, status: 'PENDING', extensions: { custom: ['12'] } };
  api.create.mockResolvedValueOnce({ data: id });
  api.update.mockResolvedValueOnce({ data: id });
  api.detail.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { ...row, version: 8, status: 'APPROVED' } });
  const { app, employees, draft, save, controls } = await mountForm('record');
  try {
    Object.assign(draft, { kind: 'CLOCK', day: row.day, startMinute: 0, endMinute: 60 });
    employees(['17']);
    await save();
    await settle();
    expect(controls('panel')[0].open).toBe(true);
    expect(api.reset).toHaveBeenLastCalledWith(row, false, true);
    expect(controls('form')[0].model).toMatchObject(row);
    controls('form')[0].model.remark = '补记';
    await save();
    await settle();
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith('record', { id, version: 5, remark: '补记', extensions: { custom: ['0'] } });
    expect(controls('panel')[0]['save-changes']).toBeUndefined();
    expect(controls('form')[0].model.version).toBe(8);
  } finally {
    app.unmount();
  }
});

it('考勤规则保存后回读失败，留在成功提示态并拦截旧保存回调', async () => {
  api.create.mockResolvedValueOnce({ data: '37' });
  api.detail.mockRejectedValueOnce(new Error('offline'));
  const { app, draft, controls } = await mountForm('rule');
  try {
    Object.assign(draft, { kind: 'LEAVE', name: '年假', paid: false });
    const submit = controls('panel')[0]['save-changes'];
    expect(await submit()).toBe(false);
    await settle();
    expect(controls('panel')[0].open).toBe(true);
    expect(controls('alert')[0].message).toContain('已保存');
    await submit();
    expect(api.create).toHaveBeenCalledOnce();
  } finally {
    app.unmount();
  }
});
