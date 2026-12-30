import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import RuleForm from '/@/views/business/srm/rules/form.vue';
import CompanySettings from '/@/views/support/srm-settings/form.vue';
import SettingsPage from '/@/views/support/srm-settings/list.vue';
import { suggestedRule, switchLabels } from '/@/api/business/srm/rules/rules-model';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  detail: vi.fn(),
  trial: vi.fn(),
  publish: vi.fn(),
  rerun: vi.fn(),
  settings: vi.fn(),
  updateSettings: vi.fn(),
  updateSwitches: vi.fn(),
  warn: vi.fn(),
  resetSettings: vi.fn(),
  active: true,
}));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/srm/rules/rules-api', () => ({ rulesApi: api }));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warn, success: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => api.active,
  readSaveFailure: () => ({ code: 30001 }),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => !denied.has(code),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key) && !denied.has('edit.' + resource + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(), patch: { value: {} }, ready: { value: true }, problem: { value: '' },
    validate: () => true, attach: (body: object) => body,
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: 'inline-fields' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'rule-table' }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      setup(_, { attrs, slots, expose }) {
        expose({ resetChanges: api.resetSettings, requestClose: vi.fn() });
        return () => (attrs.open ? h('panel', [...(slots.sections?.() ?? []), ...(slots.default?.() ?? []), ...(slots.footer?.() ?? [])]) : null);
      },
    }),
  };
});
vi.mock('/@/components/business/archive-tab-bar.vue', () => ({ default: 'tabs' }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'boolean-select' }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: 'enum-select' }));
vi.mock('/@/components/system/department-tree-select/index.vue', () => ({ default: 'department-select' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'people-select' }));

const id = '90071992547409993';
const row = { ...suggestedRule(), id, version: 0, name: '样本规则', scope: '面料', status: 'DRAFT', effectiveDate: '2026-12-29', minCoverage: '60' };
const dispose: Array<() => void> = [];
function mount(settings: boolean | 'page' = false, readonly = false) {
  const root = node('root');
  const app = renderer.createApp(settings === 'page' ? SettingsPage : settings ? CompanySettings : RuleForm, settings ? {} : { readonly });
  for (const tag of [
    'a-spin',
    'a-space',
    'a-button',
    'a-textarea',
    'a-input',
    'a-form',
    'a-form-item',
    'a-input-number',
    'a-date-picker',
    'a-alert',
    'a-empty',
    'a-result',
    'a-card',
    'a-descriptions',
    'a-descriptions-item',
  ])
    app.component(tag, container(tag));
  const form = app.mount(root) as unknown as { showModal: (id: string | boolean, mode?: string) => Promise<void> };
  dispose.push(() => app.unmount());
  return { root, form };
}
function update(root: TestNode, type: string, value: unknown, index = 0) {
  const target = all(root).filter((el) => el.type === type)[index];
  target.props['onUpdate:value'](value);
}
beforeEach(() => {
  vi.clearAllMocks();
  denied.clear();
  api.active = true;
  api.detail.mockResolvedValue({ data: row });
  api.trial.mockResolvedValue({ data: { ...row, affected: 3, upgraded: 1, suspended: 0, simulation: { totalScore: '8.15', effectiveGrade: 'A' } } });
  api.publish.mockResolvedValue({ data: { ...row, status: 'ACTIVE' } });
  api.settings.mockResolvedValue({
    data: {
      id,
      version: 2,
      material: true,
      purchase: true,
      reviewMode: 'DAYS_180',
      reviewDueDays: 15,
      financeId: '90071992547409994',
      devScorerIds: ['2'],
      supplyScorerIds: ['3'],
      routes: [
        { center: 'DEV', scorerId: '2', scorerName: '开发样本', approverName: '负责人' },
        { center: 'SUPPLY', scorerId: '3', scorerName: '供应链样本', approverName: '负责人' },
      ],
    },
  });
});
afterEach(() => dispose.splice(0).forEach((fn) => fn()));

describe('系统支撑中的供应商配置', () => {
  it('普通准入和变更不设审批，启停清退备用总监与设计总监需不同', async () => {
    api.settings.mockResolvedValue({ data: { version: 0 } });
    const { root } = mount('page');
    await settle();
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toContain('设计总监尚未设置');
    await click(root, '设置启停与清退审批人');
    expect(content(root)).toContain('普通准入和资料变更直接归档');
    expect(content(root)).toContain('仅在该岗位不存在时使用这里指定的供应链总监');
    expect(all(root).filter((item) => item.type === 'people-select').map((item) => item.props.placeholder)).toEqual([
      '请选择供应链总监', '请选择设计总监', '请选择接手人',
    ]);
    update(root, 'people-select', id);
    await settle();
    await click(root, '保存');
    expect(api.warn).toHaveBeenLastCalledWith(expect.stringContaining('请指定设计总监'));
    update(root, 'people-select', id, 1);
    await settle();
    await click(root, '保存');
    expect(api.warn).toHaveBeenLastCalledWith(expect.stringContaining('不能是同一人'));
    expect(api.updateSettings).not.toHaveBeenCalled();
    update(root, 'people-select', '3', 1);
    update(root, 'a-textarea', ' 新配置 ');
    const approvers = { firstDirectorId: id, secondDirectorId: '3' };
    api.settings.mockResolvedValueOnce({ data: { id: '91', ...approvers, version: 1 } });
    await settle();
    await click(root, '保存');
    expect(api.updateSettings).toHaveBeenCalledOnce();
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ ...approvers, version: 0, reason: '新配置' });
    expect(content(root)).not.toContain('设置启停与清退审批人');
    expect(content(root)).not.toContain(id);
    expect(all(root).find((item) => item.type === 'tabs')?.props.modelValue).toBe('审批与交接');
    expect(all(root).filter((item) => item.type === 'people-select')[1].props.value).toBe('3');
    expect(all(root).find((item) => item.type === 'a-textarea')?.props.value).toBeUndefined();
  });
  it('仅修改周期时不要求总监和财务，隐藏的人员不校验、不提示、不提交', async () => {
    denied.add('systemUser.realName');
    const { root } = mount('page');
    await settle();
    expect(content(root)).not.toContain('设置启停与清退审批人');
    await click(root, '设置组织与周期');
    const tabs = all(root).find((item) => item.type === 'tabs')!;
    expect(tabs.props.tabs).not.toContain('审批与交接');
    tabs.props['onUpdate:modelValue']('评估周期');
    await settle();
    update(root, 'a-input-number', 20);
    update(root, 'a-textarea', '调整评估期限');
    await settle();
    await click(root, '保存');
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ id, version: 2, reason: '调整评估期限', reviewDueDays: 20 });
  });
  it('两中心按部门及审批人成对配置，无预览人员仍能保存，人员主键不转换为数字', async () => {
    api.settings.mockResolvedValue({ data: { version: 0, devScorerIds: [], supplyScorerIds: [] } });
    const { root, form } = mount(true);
    await form.showModal(false);
    await settle();
    expect(all(root).filter((item) => item.type === 'department-select').every((item) => item.props.source === 'options')).toBe(true);
    expect(all(root).filter((item) => item.type === 'people-select').map((item) => item.props.multiple)).toEqual([true, false, true, false]);
    update(root, 'department-select', '10');
    expect(content(root)).toContain('人员名单仅用于预览审批路径');
    update(root, 'a-textarea', '映射两个中心');
    await settle();
    await click(root, '保存');
    expect(api.warn).toHaveBeenLastCalledWith('请选择开发评分审批人');
    update(root, 'people-select', id, 1);
    update(root, 'people-select', id, 3);
    await settle();
    await click(root, '保存');
    expect(api.warn).toHaveBeenLastCalledWith('请选择供应链中心部门');
    expect(api.updateSettings).not.toHaveBeenCalled();
    update(root, 'department-select', '11', 1);
    update(root, 'boolean-select', true);
    await settle();
    await click(root, '保存');
    expect(api.updateSettings.mock.calls[0][0]).toEqual({
      version: 0, reason: '映射两个中心', devDepartmentId: '10', supplyDepartmentId: '11', devIncludeChildren: true,
      devApproverId: id, supplyApproverId: id,
    });
  });
  it('已有评分员名单作为预览保留，改变部门范围不会清除或重新提交名单', async () => {
    api.settings.mockResolvedValue({ data: { id, version: 7, devDepartmentId: '10', devScorerIds: ['2'], devApproverId: '8' } });
    const { root, form } = mount(true);
    await form.showModal(false);
    await settle();
    const preview = all(root).find((item) => item.type === 'people-select')!;
    expect(preview.props.placeholder).toContain('开发预览人员（选填）');
    expect(preview.props.value).toEqual(['2']);
    update(root, 'boolean-select', true);
    update(root, 'a-textarea', '扩大开发中心范围');
    await settle();
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toContain('开发中心的部门范围已调整');
    expect(preview.props.value).toEqual(['2']);
    await click(root, '保存');
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ id, version: 7, devIncludeChildren: true, reason: '扩大开发中心范围' });
  });
  it('部门改回原值时取消提示，主动清空只提交对应中心的预览名单', async () => {
    api.settings.mockResolvedValue({
      data: { version: 7, devDepartmentId: '10', supplyDepartmentId: '11', devScorerIds: ['2'], supplyScorerIds: ['3'] },
    });
    const { root, form } = mount(true);
    await form.showModal(false);
    await settle();
    expect(content(root)).not.toContain('清空');
    update(root, 'department-select', '12');
    update(root, 'department-select', '13', 1);
    await settle();
    expect(content(root)).toContain('清空开发预览名单');
    expect(content(root)).toContain('清空供应链预览名单');
    update(root, 'department-select', '10');
    await settle();
    expect(content(root)).not.toContain('清空开发预览名单');
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toContain('不改变评分权限');
    await click(root, '清空供应链预览名单');
    expect(content(root)).not.toContain('清空供应链预览名单');
    expect(all(root).filter((item) => item.type === 'people-select' && item.props.multiple).map((item) => item.props.value)).toEqual([['2'], []]);
    expect(api.updateSettings).not.toHaveBeenCalled();
    update(root, 'a-textarea', '核对预览人员');
    await settle();
    await click(root, '保存');
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ version: 7, supplyDepartmentId: '13', supplyScorerIds: [], reason: '核对预览人员' });
  });
  it('只读名单提示核对但不能清空，不可见名单不提示', async () => {
    denied.add('edit.srmRules.devScorerIds');
    denied.add('srmRules.supplyScorerIds');
    const { root, form } = mount(true);
    await form.showModal(false);
    await settle();
    update(root, 'department-select', '12');
    update(root, 'department-select', '13', 1);
    await settle();
    expect(all(root).filter((item) => item.type === 'a-alert').map((item) => item.props.message)).toEqual([
      expect.stringContaining('开发中心的部门范围已调整'),
    ]);
    expect(content(root)).not.toContain('清空');
  });
  it('无对应审批人查看权时不加载人员选择器，也不展示该中心的审批路径', async () => {
    denied.add('srmRules.supplyApproverId');
    const { root, form } = mount(true);
    await form.showModal(false);
    await settle();
    const staff = all(root).filter((item) => item.type === 'people-select');
    expect(staff.map((item) => item.props.placeholder)).not.toContain('请选择供应链评分审批人');
    expect(all(root).find((item) => item.type === 'rule-table')?.props['data-source']).toEqual([
      expect.objectContaining({ center: 'DEV' }),
    ]);
  });
  it('管理员演练提示仅依赖后端返回，历史配置和演练标志不回传', async () => {
    api.settings.mockResolvedValue({ data: { id, version: 4, relationDual: true, financeId: '5', adminTrial: true, devDepartmentId: '10' } });
    const { root } = mount('page');
    await settle();
    expect(all(root).some((item) => item.type === 'a-alert' && item.props.message.includes('开发库管理员'))).toBe(true);
    expect(content(root)).not.toContain('合作状态双审');
    expect(content(root)).not.toContain('财务审核人');
    await click(root, '设置评分审批人');
    update(root, 'people-select', '8', 1);
    update(root, 'a-textarea', '补充开发评分审批人');
    await settle();
    await click(root, '保存');
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ id, version: 4, devApproverId: '8', reason: '补充开发评分审批人' });
  });
  it('无审批人修改权限时只读，编辑其他配置不能把不可见人员当作未设置或清空', async () => {
    denied.add('edit.srmRules.devApproverId');
    api.settings.mockResolvedValue({ data: { id, version: 5, devDepartmentId: '10', devApproverId: null, devScorerIds: ['2'] } });
    const { root } = mount('page');
    await settle();
    expect(content(root)).not.toContain('设置评分审批人');
    await click(root, '设置组织与周期');
    const staff = all(root).filter((item) => item.type === 'people-select');
    expect(staff[1].props.disabled).toBe(true);
    update(root, 'people-select', ['2', '3']);
    update(root, 'a-textarea', '增加开发预览人员');
    await settle();
    await click(root, '保存');
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ id, version: 5, devScorerIds: ['2', '3'], reason: '增加开发预览人员' });
  });
  it('查看当前设置，修改开关后重新加载，隐藏人员主键', async () => {
    const { root } = mount('page');
    await settle();
    expect(content(root)).toContain('满 180 天');
    expect(content(root)).toContain('15 天');
    expect(content(root)).not.toContain('90071992547409994');
    expect(content(root)).toContain('设置组织与周期');
    await click(root, '设置业务开关');
    update(root, 'boolean-select', false);
    update(root, 'a-textarea', '暂停选商');
    await settle();
    api.settings.mockResolvedValueOnce({ data: { id: '92', material: false, version: 3 } });
    await click(root, '保存');
    expect(api.updateSwitches.mock.calls[0][0]).toEqual({ id, version: 2, material: false, reason: '暂停选商' });
    expect(api.settings).toHaveBeenCalledTimes(3);
    expect(content(root)).toContain('已关闭');
    expect(content(root)).not.toContain('已启用');
    expect(all(root).some((item) => item.type === 'panel')).toBe(true);
    expect(api.resetSettings).toHaveBeenCalledOnce();
    update(root, 'boolean-select', true);
    update(root, 'a-textarea', '重新启用');
    await settle();
    api.settings.mockResolvedValueOnce({ data: { id: '93', material: true, version: 4 } });
    await click(root, '保存');
    expect(api.updateSwitches.mock.calls[1][0]).toEqual({ id: '92', version: 3, material: true, reason: '重新启用' });
    expect(api.resetSettings).toHaveBeenCalledTimes(2);
    expect(content(root)).toContain('已启用');
  });
  it('配置写入成功但读回旧版时保留窗口且不允许重复提交', async () => {
    const { root, form } = mount(true);
    await form.showModal(true);
    await settle();
    update(root, 'boolean-select', false);
    update(root, 'a-textarea', '测试旧版');
    await settle();
    const button = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    await click(root, '保存');
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toContain('已保存，未能读取最新版本');
    expect(all(root).some((item) => item.type === 'panel')).toBe(true);
    expect(all(root).some((item) => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    await button.props.onClick();
    expect(api.updateSwitches).toHaveBeenCalledOnce();
    expect(api.resetSettings).not.toHaveBeenCalled();
  });
  it('配置写入后回读期间撤权，不回填晚到的人员信息', async () => {
    const { root, form } = mount(true);
    await form.showModal(true);
    await settle();
    update(root, 'boolean-select', false);
    update(root, 'a-textarea', '回读前撤权');
    let finish!: (result: unknown) => void;
    api.settings.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await settle();
    const button = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    const request = button.props.onClick();
    await settle();
    denied.add('srm:rules:query');
    await settle();
    finish({ data: { id: '94', version: 3, material: false, reason: '不应显示' } });
    await request;
    await settle();
    expect(content(root)).toBe('');
    expect(api.resetSettings).not.toHaveBeenCalled();
  });
  it('规则查看权是读取配置的前提，撤权后关闭编辑器并清除摘要', async () => {
    denied.add('srm:rules:query');
    const { root } = mount('page');
    await settle();
    expect(api.settings).not.toHaveBeenCalled();
    denied.delete('srm:rules:query');
    await settle();
    await click(root, '设置组织与周期');
    expect(content(root)).toContain('保存');
    denied.add('srm:rules:query');
    await settle();
    expect(content(root)).not.toContain('保存');
    expect(content(root)).not.toContain('满 180 天');
    expect(api.updateSettings).not.toHaveBeenCalled();
  });
  it('无字段权时隐藏整个分组，组织维护权和通用参数权不互相替代', async () => {
    Object.keys(switchLabels).forEach((key) => denied.add('srmRules.' + key));
    denied.add('srm:rules:settings');
    denied.add('systemUser.realName');
    const { root } = mount('page');
    await settle();
    expect(content(root)).not.toContain('业务开关');
    expect(content(root)).not.toContain('已指定');
    await click(root, '查看组织与周期');
    const buttons = all(root)
      .filter((el) => el.type === 'a-button')
      .map(content);
    expect(buttons).not.toContain('保存');
    expect(buttons).toContain('关闭');
  });
  it('请求未完成时撤权，过期响应不会恢复表单', async () => {
    let finish!: (result: unknown) => void;
    api.settings.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { root, form } = mount(true);
    const request = form.showModal(true);
    await settle();
    denied.add('srm:rules:switch');
    await settle();
    finish({ data: { material: true, version: 1 } });
    await request;
    await settle();
    expect(content(root)).toBe('');
  });
});

describe('评分规则面板', () => {
  it('试算只发送已验证项，发布不带入试算数据，重复点击不重发', async () => {
    const { root, form } = mount();
    await form.showModal(id, 'trial');
    await settle();
    await click(root, '部分覆盖样例');
    update(root, 'a-textarea', ' 核对依据 ');
    await settle();
    await Promise.all([click(root, '试算'), click(root, '试算')]);
    expect(api.trial).toHaveBeenCalledOnce();
    expect(api.trial.mock.calls[0][0]).toEqual({
      id,
      version: 0,
      reason: '核对依据',
      scores: { ypjq: '9', sjjg: '8', pz: '9', kfnl: '8', zl: '8', jq: '7' },
    });
    expect(content(root)).toContain('8.15');
    expect(content(root)).not.toContain('重算有效组合');
    api.detail.mockResolvedValueOnce({ data: { ...row, version: 2, status: 'ACTIVE' } });
    await click(root, '发布版本');
    expect(api.publish.mock.calls[0][0]).toEqual({ id, version: 0, reason: '核对依据' });
    expect(content(root)).toContain('重算有效组合');
    expect(content(root)).not.toContain('发布版本');
    expect(all(root).find((item) => item.type === 'tabs')?.props.modelValue).toBe('试算与发布');
    update(root, 'a-textarea', '再次核对');
    await click(root, '试算');
    expect(api.trial.mock.calls[1][0]).toMatchObject({ id, version: 2 });
  });
  it('复制版本后按新主键回读，只保留试算发布入口，重复点击不会再次创建', async () => {
    const { root, form } = mount();
    const created = '90071992547409998';
    const original = { ...row, scope: 'COMPANY' };
    api.detail.mockResolvedValueOnce({ data: original }).mockResolvedValueOnce({ data: { ...original, id: created, version: 4 } });
    api.create.mockResolvedValueOnce({ data: created });
    await form.showModal(id, 'create');
    await settle();
    update(root, 'a-date-picker', '2026-12-30');
    all(root).find((item) => item.type === 'tabs')!.props['onUpdate:modelValue']('等级门槛');
    await settle();
    const save = all(root).find((el) => el.type === 'a-button' && content(el) === '保存')!.props.onClick;
    await save();
    await settle();
    expect(api.detail).toHaveBeenLastCalledWith(created);
    expect(all(root).find((item) => item.type === 'tabs')?.props.modelValue).toBe('等级门槛');
    await save();
    expect(api.create).toHaveBeenCalledTimes(1);
    await click(root, '试算与发布');
    update(root, 'a-textarea', '核对新版本');
    await click(root, '试算');
    expect(api.trial.mock.calls[0][0]).toMatchObject({ id: created, version: 4 });
  });
  it.each(['srmRuleGrade.dev', 'edit.srmRuleGradeCreate.dev'])('缺少 %s 时禁止复制，且不请求原版本', async (permission) => {
    denied.add(permission);
    const { root, form } = mount();
    await form.showModal(id, 'create');
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.warn).toHaveBeenCalledWith(expect.stringContaining('开发下限'));
    expect(content(root)).toBe('');
  });
  it('新增独立授权，原版本无修改权仍可复制成新版本', async () => {
    denied.add('edit.srmRuleGrade.dev');
    denied.add('edit.srmRules.name');
    const { root, form } = mount();
    await form.showModal(id, 'create');
    await settle();
    expect(api.detail).toHaveBeenCalledWith(id);
    expect(
      all(root)
        .filter((el) => el.type === 'a-button')
        .map(content)
    ).toEqual(['取消', '保存']);
  });
  it('评分页只读引用不可发布、重算或试算', async () => {
    const { root, form } = mount(false, true);
    await form.showModal(id, 'trial');
    await settle();
    expect(content(root)).toContain('待发布');
    expect(
      all(root)
        .filter((el) => el.type === 'a-button')
        .map(content)
    ).toEqual(['关闭']);
  });
  it('发布成功却读回原草稿版本时禁止重复发布，并保留已发布提示', async () => {
    const { root, form } = mount();
    await form.showModal(id, 'trial');
    await settle();
    update(root, 'a-textarea', '已复核');
    const publish = all(root).find((el) => el.type === 'a-button' && content(el) === '发布版本')!.props.onClick;
    await publish();
    await settle();
    expect(all(root).find((el) => el.type === 'a-alert')?.props.message).toContain('版本已发布');
    expect(content(root)).not.toContain('发布版本');
    await publish();
    expect(api.publish).toHaveBeenCalledTimes(1);
  });
  it('权限或会话变化后不能继续试算', async () => {
    const { root, form } = mount();
    await form.showModal(id, 'trial');
    await settle();
    update(root, 'a-textarea', '本次试算');
    api.active = false;
    await click(root, '试算');
    expect(api.trial).not.toHaveBeenCalled();
    denied.add('srm:rules:trial');
    await settle();
    expect(content(root)).not.toContain('部分覆盖样例');
  });
  it('只展示已授权中心的实际审批路径', async () => {
    denied.add('srmRules.supplyScorerIds');
    const { root, form } = mount(true);
    await form.showModal(false);
    await settle();
    const table = all(root).find((el) => el.type === 'rule-table');
    expect(table?.props['data-source']).toEqual([expect.objectContaining({ scorerName: '开发样本', approverName: '负责人' })]);
  });
  it('关闭开关仅提交变更值，版本和依据，不混入组织信息', async () => {
    const { root, form } = mount(true);
    await form.showModal(true);
    await settle();
    update(root, 'boolean-select', false);
    update(root, 'a-textarea', '  停用  ');
    await settle();
    await click(root, '保存');
    expect(api.updateSwitches.mock.calls[0][0]).toEqual({ id, version: 2, material: false, reason: '停用' });
    expect(api.updateSettings).not.toHaveBeenCalled();
  });
});
