import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { EmployeeSkillLine, EmployeeSkills } from '/@/api/business/personnel/personnel-model';
import Form from '../form.vue';

const state = vi.hoisted(() => ({
  skills: vi.fn(), addSkills: vi.fn(), updateSkills: vi.fn(), removeSkill: vi.fn(), exportSkills: vi.fn(),
  warn: vi.fn(), success: vi.fn(), refresh: vi.fn(), closed: vi.fn(),
}));
vi.mock('/@/api/business/personnel/employee/employee-api', () => ({ employeeApi: state }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({ Modal: { confirm: vi.fn() }, message: { warning: state.warn, info: state.warn, success: state.success } }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ schema: Vue.ref({ revision: 2 }), layoutStale: Vue.ref(false), publishing: Vue.ref(false),
    refresh: vi.fn(), reset: vi.fn(), rights: Vue.ref({ rows: true }) }),
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({ columns: () => [], patch: () => false, missing: () => undefined }),
}));
vi.mock('/@/components/business/design/reference-table', () => ({ useReferenceAnchors: () => ({ changed: vi.fn(), visible: () => true }) }));
vi.mock('/@/components/business/design/reference-fields', () => ({ useReferenceFields: () => ({ columns: Vue.ref([]) }) }));
vi.mock('/@/components/business/design/detail-page', () => ({ useSourceRowNumber: () => () => 1 }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: { render: () => null } }));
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
    setup: (props: { columns: object[]; dataSource: EmployeeSkillLine[] }, { slots, expose }: Vue.SetupContext) => {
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
const existing = { id: '9007199254740995', version: 1, skillOperationId: '9007199254740997', operationName: '示例工序', operationLevel: 0 };
const user = Vue.reactive({
  loginStamp: 'local', permissionVersion: 1, fieldPermissionMap: {}, departmentId: '1', permissionsReady: true,
  hasPermission: () => true, canViewField: () => true, canEditField: () => true,
});
let stop: undefined | (() => void);
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { stop?.(); stop = undefined; });
function reply(version: number, lines: EmployeeSkillLine[]) {
  const data: EmployeeSkills = { id: owner, version, revision: 2, employeeName: '示例员工', operationSkills: lines };
  state.skills.mockResolvedValueOnce({ data });
}
async function show(withOwner = true) {
  const root = node('root');
  const app = renderer.createApp(Form, { onReloadList: state.refresh, onClosed: state.closed });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-popconfirm', 'a-space', 'a-alert', 'a-spin', 'a-select']) app.component(name, container(name));
  const form = app.mount(root) as unknown as { showModal: (id?: string) => Promise<void> };
  stop = () => app.unmount();
  await form.showModal(withOwner ? owner : undefined);
  await settle();
  return root;
}

describe('工序技能窗口', () => {
  it('将零分保存为新增评定，重新读取最新版本后窗口保持打开', async () => {
    reply(1, []);
    const root = await show();
    await click(root, '添加工序');
    const picker = all(root).find((item) => item.type === 'picker')!;
    expect(picker.props.type).toBe('employeeOperation');
    expect(picker.props.params).toEqual({ skillEmployeeId: owner });
    picker.props['onUpdate:value'](existing.skillOperationId);
    all(root).find((item) => item.type === 'a-select')!.props['onUpdate:value'](0);
    await settle();
    reply(2, [existing]);
    await click(root, '保存');
    expect(state.addSkills).toHaveBeenCalledWith({ employeeId: owner, version: 1, revision: 2,
      operationSkills: [{ skillOperationId: existing.skillOperationId, operationLevel: 0 }] });
    expect(state.refresh).toHaveBeenCalledWith(owner);
    expect(state.skills).toHaveBeenCalledTimes(2);
    expect(state.closed).not.toHaveBeenCalled();
    expect(content(root)).toContain('示例工序');
  });
  it('更新原行按稳定行键和版本提交，不上传名称或旧员工评分', async () => {
    reply(2, [existing]);
    const root = await show();
    all(root).find((item) => item.type === 'a-select')!.props['onUpdate:value'](88);
    await settle();
    reply(3, [{ ...existing, version: 2, operationLevel: 88 }]);
    await click(root, '保存');
    expect(state.updateSkills).toHaveBeenCalledWith({ employeeId: owner, version: 2, revision: 2,
      operationSkills: [{ id: existing.id, version: 1, skillOperationId: existing.skillOperationId, operationLevel: 88 }] });
    expect(state.addSkills).not.toHaveBeenCalled();
    expect(state.removeSkill).not.toHaveBeenCalled();
  });
  it('单独确认移除，仅传所属员工和原行并发条件', async () => {
    reply(2, [existing]);
    const root = await show();
    reply(3, []);
    await all(root).find((item) => item.type === 'a-popconfirm')!.props.onConfirm();
    await settle();
    expect(state.removeSkill).toHaveBeenCalledWith({ employeeId: owner, version: 2, revision: 2, rowId: existing.id, rowVersion: 1 });
    expect(content(root)).not.toContain('示例工序');
    expect(state.closed).not.toHaveBeenCalled();
  });
  it('未选员工可设计空表，不请求任何员工资料', async () => {
    const root = await show(false);
    expect(state.skills).not.toHaveBeenCalled();
    expect(content(root)).toContain('先配置工序技能明细列');
    expect(content(root)).not.toContain('添加工序');
  });
  it('在窗口已打开时撤权，立即清除技能行并关闭', async () => {
    reply(2, [existing]);
    const root = await show();
    user.permissionVersion++;
    await settle();
    expect(state.closed).toHaveBeenCalledOnce();
    expect(content(root)).not.toContain('示例工序');
  });
  it('保存后取到旧版本，显示重新读取并禁止继续提交', async () => {
    reply(2, [existing]);
    const root = await show();
    all(root).find((item) => item.type === 'a-select')!.props['onUpdate:value'](63);
    await settle();
    reply(2, [existing]);
    await click(root, '保存');
    expect(content(root)).toContain('重新读取');
    expect(state.success).not.toHaveBeenCalled();
    expect(all(root).some((item) => item.type === 'a-button' && content(item) === '保存')).toBe(false);
  });
});
