import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { GradeAssignment, EmployeeGrades } from '/@/api/business/personnel/personnel-model';
import dayjs from 'dayjs';
import Form from '../form.vue';

const state = vi.hoisted(() => ({
  grades: vi.fn(), assignGrade: vi.fn(), releaseGrade: vi.fn(), exportGrades: vi.fn(), queryDetail: vi.fn(),
  warn: vi.fn(), success: vi.fn(), refresh: vi.fn(), closed: vi.fn(),
}));
vi.mock('/@/api/business/personnel/employee/employee-api', () => ({ employeeApi: state }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({ Modal: { confirm: vi.fn() }, message: { warning: state.warn, info: state.warn, success: state.success } }));
vi.mock('/@/api/business/personnel/grade/grade-api', () => ({ personnelGradeApi: state }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/design/reference-table', () => ({ useReferenceAnchors: () => ({ changed: vi.fn(), visible: () => true }) }));
vi.mock('/@/components/business/design/reference-fields', () => ({ useReferenceFields: () => ({ columns: Vue.ref([]) }) }));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: { inheritAttrs: false, setup: (_: unknown, { attrs }: Vue.SetupContext) => () => Vue.h('picker', attrs) },
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: { inheritAttrs: false, setup: (_: unknown, { attrs, slots }: Vue.SetupContext) => () =>
    Vue.h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: vi.fn() }) ?? [])]) },
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: {
    inheritAttrs: false,
    props: ['columns', 'dataSource'],
    setup: (props: { columns: object[]; dataSource: GradeAssignment[] }, { slots, expose }: Vue.SetupContext) => {
      expose({ reset: vi.fn() });
      return () => Vue.h('table', [...(slots.action?.() ?? []), ...props.dataSource.flatMap((record) =>
        props.columns.flatMap((column) => slots.bodyCell?.({ record, column }) ?? []))]);
    },
  },
}));

const component = Form as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../form.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content, filename, id: filename, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)(Vue);
}


const owner = '9007199254740993';
const row: GradeAssignment = {
  id: '9007199254740997', gradeId: '9007199254740999', gradeCode: 'DEMO', gradeName: '演示职级',
  gradeVersion: 0, gradeDate: dayjs().format('YYYY-MM-DD'), assigned: true, gradeSalary: '0.00',
};
const user = Vue.reactive({
  loginStamp: 'local', permissionVersion: 1, fieldPermissionMap: {}, departmentId: '1', permissionsReady: true,
  hasPermission: () => true, canViewField: () => true, canEditField: () => true,
});
let stop: undefined | (() => void);
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { stop?.(); stop = undefined; });
function reply(version: number, rows: GradeAssignment[]) {
  const data: EmployeeGrades = { id: owner, version, employeeName: '演示员工', gradeAssignments: rows };
  state.grades.mockResolvedValueOnce({ data });
}
async function show() {
  const root = node('root');
  const app = renderer.createApp(Form, { onReloadList: state.refresh, onClosed: state.closed });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-popconfirm', 'a-space', 'a-alert', 'a-spin', 'a-form',
    'a-row', 'a-col', 'a-form-item', 'a-date-picker']) app.component(name, container(name));
  const form = app.mount(root) as unknown as { showModal: (id: string) => Promise<void> };
  stop = () => app.unmount();
  await form.showModal(owner);
  await settle();
  return root;
}
async function pick(root: Awaited<ReturnType<typeof show>>, enabled = true) {
  state.queryDetail.mockResolvedValueOnce({ data: { id: row.gradeId, code: row.gradeCode, name: row.gradeName, version: 0, enabled } });
  const picker = all(root).find((item) => item.type === 'picker')!;
  expect(picker.props.type).toBe('personnelGrade');
  await picker.props.onOptionChange(row.gradeId, 'DEMO · 演示职级');
  await settle();
}

describe('业务员工独立职务等级', () => {
  it('保存只提交关联所需的双版本、字符串主键和日期，读回同一员工后保持打开', async () => {
    reply(2, []);
    const root = await show();
    await pick(root);
    reply(3, [row]);
    await click(root, '保存关联');
    expect(state.assignGrade.mock.calls).toEqual([[{
      employeeId: owner, version: 2, gradeId: row.gradeId, gradeVersion: 0, gradeDate: row.gradeDate,
    }]]);
    expect(state.success).toHaveBeenCalledOnce();
    expect(state.closed).not.toHaveBeenCalled();
    expect(state.refresh).toHaveBeenCalledWith(owner);
    expect(content(root)).toContain('演示职级');
    await click(root, '导出历史');
    expect(state.exportGrades).toHaveBeenCalledWith(owner);
  });

  it('原档停用时不保留可提交的新关联', async () => {
    reply(2, []);
    const root = await show();
    await pick(root, false);
    expect(state.warn).toHaveBeenCalledOnce();
    const button = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存关联');
    expect(button).toBeDefined();
    expect(button?.props.disabled).toBe(true);
    expect(state.assignGrade).not.toHaveBeenCalled();
  });

  it('解除按原版本执行，回读不一致时只能重新读取，禁止自动重放', async () => {
    reply(2, [row]);
    const root = await show();
    reply(3, [row]);
    await all(root).find((item) => item.type === 'a-popconfirm')!.props.onConfirm();
    await settle();
    expect(state.releaseGrade.mock.calls).toEqual([[{
      employeeId: owner, version: 2, gradeId: row.gradeId, gradeVersion: 0, gradeDate: row.gradeDate,
    }]]);
    expect(state.success).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('保存关联');
    reply(3, [{ ...row, id: '9007199254741000', assigned: false, gradeSalary: null }, row]);
    await click(root, '重新读取');
    expect(state.releaseGrade).toHaveBeenCalledOnce();
    expect(content(root)).toContain('未关联');
  });

  it('撤权立即关闭，不保留已选职级和历史', async () => {
    reply(2, [row]);
    const root = await show();
    await pick(root);
    user.permissionVersion++;
    await settle();
    expect(state.closed).toHaveBeenCalledOnce();
    expect(content(root)).not.toContain('演示职级');
    expect(state.assignGrade).not.toHaveBeenCalled();
  });
});
