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
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('employees') }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({
    schema: { value: { revision: 4 } },
    reset: vi.fn(),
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
    'space', 'input-number', 'radio-group', 'radio', 'textarea', 'descriptions', 'descriptions-item', 'button',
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
  const { app, employees, draft, save } = await mountForm('record');
  try {
    const ids = ['991234567890123456', '991234567890123457'];
    Object.assign(draft, { kind: 'SCHEDULE', ruleId: '15', day: '2027-01-04', weekMask: 31, remark: '无权限' });
    api.denied = 'remark';
    employees(ids);
    await Promise.all([save(), save()]);
    expect(api.create).not.toHaveBeenCalled();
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
