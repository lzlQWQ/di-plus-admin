import { describe, it, expect, vi, beforeEach } from 'vitest';
import { admissionIssue, checkedWebsite, profilePatch } from '/@/api/business/srm/profile/profile-model';
import { profileApi } from '/@/api/business/srm/profile/profile-api';
import { renderer, settle, node, content, all, container, click } from '/@/test-utils/renderer';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import ProfileList from '/@/views/business/srm/profile/list.vue';
import ProfileForm from '/@/views/business/srm/profile/form.vue';
import ProfileActions from '/@/views/business/srm/profile/components/profile-actions.vue';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  denied: new Set<string>(),
  warning: vi.fn(),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: 'company-tools' }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'boolean-select' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'table-operator' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'record-table' }));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: 'down-outlined' }));
vi.mock('/@/components/framework/text-ellipsis/index.vue', () => ({ default: 'text-ellipsis' }));
vi.mock('/@/components/framework/record-list', () => ({
  useRecordList: (rows: () => unknown[], callbacks: { open: (row: unknown) => unknown }) => ({
    selected: [],
    get targets() {
      return rows().slice(0, 1);
    },
    clear: vi.fn(),
    open: callbacks.open,
    get single() {
      return rows()[0];
    },
  }),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.get, postRequest: mocks.post, putRequest: mocks.put }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (action: string) => !mocks.denied.has(action),
    canViewField: (resource: string, field: string) => !mocks.denied.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !mocks.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: mocks.warning, info: vi.fn(), success: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('panel') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: 'decimal-number' }));
vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: 'enum-tag' }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: 'enum-select' }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: 'file-upload' }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: 'file-preview' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'common-select' }));
vi.mock('/@/views/business/srm/directory/components/category-select.vue', () => ({ default: 'category-select' }));
vi.mock('/@/views/business/srm/profile/components/profile-fields.vue', () => ({
  default: {
    setup(_: unknown, { expose }: { expose: (v: unknown) => void }) {
      expose({ validate: () => true, patch: () => undefined });
      return () => null;
    },
  },
}));
vi.mock('/@/views/business/srm/profile/components/profile-snapshot.vue', () => ({ default: 'snapshot' }));
function render(component: { render?: unknown }, file: string) {
  if (!component.render) {
    const filename = fileURLToPath(new URL(file, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'profile-form' });
    const template = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: 'profile-form',
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', template.code)(Vue);
  }
}
function mount(archiveId?: string, listProps?: { pending?: boolean; archiveId?: string; archiveType?: 1 | 2 }) {
  render(ProfileForm as { render?: unknown }, '../form.vue');
  render(ProfileActions as { render?: unknown }, '../components/profile-actions.vue');
  if (listProps) render(ProfileList as { render?: unknown }, '../list.vue');
  const root = node('root');
  const app = listProps ? renderer.createApp(ProfileList, listProps) : renderer.createApp(ProfileForm, { archiveId });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-radio-button',
    'a-card',
    'a-pagination',
    'a-result',
    'a-form',
    'a-form-item',
    'a-spin',
    'a-tabs',
    'a-tab-pane',
    'a-row',
    'a-col',
    'a-button',
    'a-space',
    'a-input',
    'a-textarea',
    'a-alert',
    'a-radio',
    'a-radio-group',
    'a-descriptions',
    'a-descriptions-item',
    'a-popconfirm',
    'a-input-number',
    'a-checkbox',
    'a-dropdown',
    'a-menu',
    'a-menu-item',
  ])
    app.component(tag, container(tag));
  const vm = app.mount(root) as unknown as InstanceType<typeof ProfileForm>;
  return { root, vm, app };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.denied.clear();
});

describe('供方准入与资料变更', () => {
  it('档案和申请分开查询，切换供方类型清空旧条件，重置保留类型及条数', async () => {
    mocks.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { app, root } = mount(undefined, {});
    await settle();
    const query = () => all(root).find((n) => n.type === 'a-form')!.props.model;
    const table = () => all(root).find((n) => n.type === 'record-table')!;
    const tabs = () => all(root).find((n) => n.type === 'a-tabs')!;
    expect(
      all(tabs())
        .filter((n) => n.type === 'a-tab-pane')
        .map((n) => n.props.tab)
    ).toEqual(['供方档案', '准入与变更申请']);
    expect(table().props.columns.find((col: { dataIndex: string }) => col.dataIndex === 'code').width).toBeGreaterThanOrEqual(180);
    Object.assign(query(), { pageSize: 50, pageNum: 3, keyword: '棉纺', admitted: false });
    await all(root)
      .find((n) => n.type === 'a-form')!
      .props.onFinish();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/srm/profile/page', {
      archiveType: 1,
      pageNum: 1,
      pageSize: 50,
      keyword: '棉纺',
      admitted: false,
    });
    await all(root)
      .find((n) => n.type === 'a-radio-group')!
      .props.onChange({ target: { value: 2 } });
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/srm/profile/page', { archiveType: 2, pageNum: 1, pageSize: 50 });
    query().status = 1;
    await tabs().props.onChange('srmProfileChange');
    await settle();
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/srm/profile/changes/page', { archiveType: 2, pageNum: 1, pageSize: 50 });
    expect(content(root)).not.toMatch(/新建准入|关联准入|资料变更/);
    Object.assign(query(), { pageNum: 2, status: 'PENDING', mine: true, headerSort: 'desc', extensionFilter: 'sample' });
    await click(root, '重置');
    expect(query()).toEqual({ pageNum: 1, pageSize: 50, archiveType: 2 });
    app.unmount();
  });
  it('有当前行时新建准入仍建新档，已有档案准入和资料变更按状态分别开放', async () => {
    mocks.get.mockResolvedValue({ data: { list: [{ id: '123', admitted: false, status: 1 }], total: 1 } });
    const { app, root } = mount(undefined, {});
    await settle();
    const disabled = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n) === label)!.props.disabled;
    expect(disabled('资料变更')).toBe(true);
    expect(disabled('关联准入')).toBe(false);
    await click(root, '新建准入');
    expect(mocks.get).toHaveBeenCalledWith('/admin/srm/rules/settings');
    expect(mocks.get).not.toHaveBeenCalledWith('/admin/srm/profile/123');
    expect(all(root).some((n) => n.type === 'panel' && n.props.title === '供应商新建准入' && n.props.open)).toBe(true);
    app.unmount();
  });
  it('准入缺少配置时先提示三个节点，无组织查看权时不请求公司审批设置', async () => {
    const { app, vm, root } = mount();
    mocks.get.mockResolvedValue({ data: { version: 0 } });
    await vm.showModal(1, 'ADMIT', []);
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && n.props.message?.includes('第一总监、第二总监、财务审核人。'))).toBe(true);
    app.unmount();
    mocks.get.mockClear();
    mocks.denied.add('srmRules.firstDirectorId');
    const other = mount();
    await other.vm.showModal(1, 'ADMIT', []);
    expect(mocks.get).not.toHaveBeenCalled();
    other.app.unmount();
  });
  it('无创建权时可以办理已准入档案的资料变更，不展示新建入口，也不允许重复准入', async () => {
    mocks.denied.add('partner:supplier:create');
    mocks.denied.add('partner:factory:query');
    mocks.get.mockResolvedValue({ data: { list: [{ id: '124', admitted: true, status: 1 }], total: 1 } });
    const { app, root } = mount(undefined, {});
    await settle();
    expect(content(root)).not.toMatch(/新建准入|加工厂/);
    const disabled = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n) === label)!.props.disabled;
    expect(disabled('关联准入')).toBe(true);
    expect(disabled('资料变更')).toBe(false);
    app.unmount();
  });
  it('开票缺项自动转到对应页签并保留已填资料和申请原因', async () => {
    const { app, vm, root } = mount();
    await vm.showModal(1, 'ADMIT', []);
    await settle();
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    const tabs = () => all(root).find((n) => n.type === 'a-tabs')!;
    expect(
      all(tabs())
        .filter((n) => n.type === 'a-tab-pane')
        .map((n) => n.props.tab)
    ).toEqual(['供方资料', '开票与资质', '开发与维护', '供货分类']);
    Object.assign(model.draft, { name: '星海纺织', supplyType: 'FABRIC' });
    model.reason = '试样';
    tabs().props['onUpdate:activeKey']('categories');
    await click(root, '提交申请');
    expect(tabs().props['active-key']).toBe('billing');
    expect(mocks.warning).toHaveBeenCalledWith('请填写开票能力');
    expect(model.draft.name).toBe('星海纺织');
    expect(model.reason).toBe('试样');
    expect(mocks.post).not.toHaveBeenCalled();
    app.unmount();
  });
  it('接受自动编码和60位编码，拒绝特殊字符、空白、重复分类与无效的主要分类', () => {
    expect(admissionIssue('', ['1'], '1')).toBeUndefined();
    expect(admissionIssue('1'.repeat(60), ['1', '2'], '2')).toBeUndefined();
    for (const code of ['1'.repeat(61), ' A', 'A ', 'a/b', 'a*', '?a', 'a~']) expect(admissionIssue(code, ['1'], '1')).toBeTruthy();
    expect(admissionIssue('A', [], undefined)).toBeTruthy();
    expect(admissionIssue('A', ['1', '1'], '1')).toBeTruthy();
    expect(admissionIssue('A', ['1'], '2')).toBeTruthy();
  });
  it('仅提交授权差异，保留零、前导零、长主键并区分清空与缺失', () => {
    const result = profilePatch(
      { ownerId: '9223372036854775807', invoiceRate: '0', website: ' ', contactPhone: '001234', invoiceKind: 'NORMAL', development: '重要' },
      { invoiceRate: '8', website: 'https://example.test', invoiceKind: 'NORMAL' },
      (key) => key !== 'development'
    );
    expect(result).toEqual({ ownerId: '9223372036854775807', invoiceRate: '0', website: null, contactPhone: '001234' });
  });
  it('只呈现HTTP或HTTPS目标域名', () => {
    expect(checkedWebsite('https://example.test/a')?.host).toBe('example.test');
    for (const value of ['javascript:alert(1)', 'data:text/html,a', 'ftp://example.test', '//example.test', 'https://aaa@example.test'])
      expect(checkedWebsite(value)).toBeUndefined();
  });
  it('拒绝缺少必填分类填写权的准入', async () => {
    const { app, vm } = mount();
    mocks.denied.add('srmProfileCreate.primaryCategoryId');
    await vm.showModal(1, 'ADMIT', []);
    expect(vm.open).toBe(false);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.warning).toHaveBeenCalled();
    app.unmount();
  });
  it('审批只能按授权节点提交，财务不能走总监接口', async () => {
    const { app, vm, root } = mount();
    mocks.get.mockResolvedValue({ data: { id: '33', archiveType: 1, stage: 'FINANCE', version: 4, canDecide: true } });
    mocks.denied.add('srm:profile:approve');
    await vm.showModal(1, 'APPLICATION', ['33']);
    await settle();
    expect(content(root)).toContain('批准');
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    all(root)
      .find((n) => n.type === 'a-textarea')!
      .props['onUpdate:value']('已核对');
    expect(model.opinion).toBe('已核对');
    await click(root, '批准');
    expect(mocks.put).toHaveBeenCalledWith('/admin/srm/profile/finance', { id: '33', version: 4, decision: 'APPROVED', opinion: '已核对' });
    expect(vm.open).toBe(false);
    app.unmount();
  });
  it('准入表单在输入、切页及清空时立即读取准确的必填字段值', async () => {
    const { app, root, vm } = mount();
    await vm.showModal(1, 'ADMIT', []);
    await settle();
    const form = () => all(root).find((n) => n.type === 'a-form')!;
    const model = form().props.model;
    const byName = (name: string) => all(root).find((n) => n.type === 'a-form-item' && [n.props.name].flat().at(-1) === name)!;
    const control = (name: string, type: string) => all(byName(name)).find((n) => n.type === type)!;
    const read = (name: string) => [byName(name).props.name].flat().reduce((obj, key) => obj[key], model);
    control('name', 'a-input').props['onUpdate:value']('准入测试');
    control('supplyType', 'enum-select').props['onUpdate:value']('FABRIC');
    control('invoiceAbility', 'enum-select').props['onUpdate:value']('UNKNOWN');
    control('reason', 'a-textarea').props['onUpdate:value']('样品确认');
    expect(read('reason')).toBe('样品确认');
    expect(read('name')).toBe('准入测试');
    expect(read('supplyType')).toBe('FABRIC');
    expect(read('invoiceAbility')).toBe('UNKNOWN');
    all(root)
      .find((n) => n.type === 'a-tabs')!
      .props['onUpdate:activeKey']('categories');
    await settle();
    expect(form().props.model.reason).toBe('样品确认');
    control('categoryIds', 'category-select').props.onChange(['31'], [{ id: '31', mainName: '面料', name: '网纱' }]);
    control('primaryCategoryId', 'a-radio-group').props['onUpdate:value']('31');
    expect(read('categoryIds')).toEqual(['31']);
    expect(read('primaryCategoryId')).toBe('31');
    control('categoryIds', 'category-select').props.onChange([], []);
    expect(read('categoryIds')).toEqual([]);
    expect(read('primaryCategoryId')).toBeUndefined();
    control('reason', 'a-textarea').props['onUpdate:value']('');
    expect(read('reason')).toBe('');
    await click(root, '提交申请');
    expect(mocks.warning).toHaveBeenCalledWith('请填写申请原因');
    expect(mocks.post).not.toHaveBeenCalled();
    app.unmount();
  });
  it('整档停用绑定源档和版本，锁住重复提交', async () => {
    mocks.get.mockResolvedValue({ data: { id: '100', version: 4, archiveVersion: 13, status: 1 } });
    const { app, vm, root } = mount();
    await vm.showModal(2, 'DISABLE', ['100']);
    await settle();
    all(root)
      .find((n) => n.type === 'a-textarea')!
      .props['onUpdate:value']('停用复核');
    const btn = all(root).find((n) => n.type === 'a-button' && content(n) === '提交申请')!;
    await Promise.all([btn.props.onClick(), btn.props.onClick()]);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith('/admin/srm/profile/statuses', {
      archiveType: 2,
      archiveId: '100',
      version: 4,
      archiveVersion: 13,
      action: 'DISABLE',
      reason: '停用复核',
    });
    app.unmount();
  });
  it('关联准入保留原档待确认状态及供货类型，主要分类必须属于本次选择', async () => {
    mocks.get.mockResolvedValue({
      data: { id: '22', version: 0, archiveVersion: 12, supplyType: 'BOTH', invoiceAbility: 'UNKNOWN', admitted: false },
    });
    const { app, root, vm } = mount();
    await vm.showModal(1, 'ADMIT', ['22']);
    await settle();
    all(root)
      .find((n) => n.type === 'category-select')!
      .props.onChange(['12'], [{ id: '12', mainName: '面料', name: '网纱' }]);
    all(root)
      .find((n) => n.type === 'a-radio-group')!
      .props['onUpdate:value']('12');
    all(root)
      .filter((n) => n.type === 'a-textarea')
      .at(-1)!
      .props['onUpdate:value']('历史档案准入');
    await click(root, '提交申请');
    expect(mocks.post).toHaveBeenCalledWith(
      '/admin/srm/profile/admissions',
      expect.objectContaining({
        action: 'ADMIT',
        archiveId: '22',
        invoiceAbility: 'UNKNOWN',
        supplyType: 'BOTH',
        categoryIds: ['12'],
        primaryCategoryId: '12',
        version: 0,
        archiveVersion: 12,
      })
    );
    app.unmount();
  });
  it('资质与申请附件并发上传期间禁止提交、关闭和切换档案，全部回填后才提交', async () => {
    mocks.get.mockResolvedValue({ data: { id: '22', version: 1, archiveVersion: 5, admitted: true, invoiceAbility: 'YES', supplyType: 'BOTH' } });
    const { app, root, vm } = mount();
    await vm.showModal(1, 'CHANGE', ['22']);
    await settle();
    const panel = () => all(root).find((n) => n.type === 'panel')!;
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n) === label)!;
    const uploads = all(root).filter((n) => n.type === 'file-upload');
    expect(uploads).toHaveLength(3);
    all(root).find((n) => n.type === 'a-form')!.props.model.reason = '更新资质';
    uploads.forEach((upload) => upload.props.onPending(true));
    await settle();
    expect(panel().props.busy).toBe(true);
    expect(button('取消').props.disabled).toBe(true);
    expect(button('提交申请').props.disabled).toBe(true);
    for (const index of [1, 2, 0]) {
      expect(await vm.requestClose()).toBe(false);
      await vm.showModal(2, 'DETAIL', ['56']);
      await button('提交申请').props.onClick();
      await panel().props['save-changes']();
      expect(mocks.get).toHaveBeenCalledTimes(1);
      expect(mocks.post).not.toHaveBeenCalled();
      uploads[index].props.onChange([{ id: 'file' + index }]);
      uploads[index].props.onPending(false);
      await settle();
    }
    expect(panel().props.busy).toBe(false);
    await click(root, '提交申请');
    expect(mocks.post).toHaveBeenCalledWith(
      '/admin/srm/profile/changes',
      expect.objectContaining({
        archiveId: '22',
        licenseFileId: 'file0',
        invoiceFileId: 'file1',
        attachmentId: 'file2',
      })
    );
    app.unmount();
  });
  it('批量查看一次最多读取四家，关闭后即使乱序返回也不再发起下一批', async () => {
    const pending: Array<() => void> = [];
    mocks.get.mockImplementation((url: string) => new Promise((resolve) => {
      pending.push(() => resolve({ data: { id: url.split('/').pop(), archiveVersion: 3, version: 1 } }));
    }));
    const { app, vm } = mount();
    const opening = vm.showModal(2, 'DISABLE', ['22', '23', '24', '25', '26']);
    await settle();
    expect(pending).toHaveLength(4);
    app.unmount();
    pending.reverse().forEach((finish) => finish());
    await opening;
    expect(mocks.get).toHaveBeenCalledTimes(4);
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('分档上传分别跟踪，某档失败后重传不影响其他档的提交锁', async () => {
    mocks.get.mockImplementation(async (url: string) => ({ data: { id: url.split('/').pop(), archiveVersion: 3, version: 1 } }));
    const { app, root, vm } = mount();
    await vm.showModal(2, 'DISABLE', ['22', '23']);
    await settle();
    all(root).find((n) => n.type === 'a-form')!.props.model.reason = '停用复核';
    const [first, second] = all(root).filter((n) => n.type === 'file-upload');
    first.props.onPending(true);
    second.props.onPending(true);
    first.props.onPending(false);
    await settle();
    expect(await vm.requestClose()).toBe(false);
    first.props.onPending(true);
    second.props.onChange([{ id: 'proof2' }]);
    second.props.onPending(false);
    await settle();
    await all(root)
      .find((n) => n.type === 'a-button' && content(n) === '提交 2 家申请')!
      .props.onClick();
    expect(mocks.post).not.toHaveBeenCalled();
    first.props.onChange([{ id: 'proof1' }]);
    first.props.onPending(false);
    await settle();
    await click(root, '提交 2 家申请');
    expect(mocks.post.mock.calls.map(([, body]) => [body.archiveId, body.attachmentId])).toEqual([
      ['22', 'proof1'],
      ['23', 'proof2'],
    ]);
    app.unmount();
  });
  it('多家启停申请不复用附件，中途失败后不再提交下一家', async () => {
    mocks.get.mockImplementation(async (url: string) => ({ data: { id: url.split('/').pop(), archiveVersion: 3, version: 1 } }));
    mocks.post.mockResolvedValueOnce({}).mockRejectedValueOnce({ code: 30004 });
    const { app, root, vm } = mount();
    await vm.showModal(2, 'DISABLE', ['22', '23', '24']);
    await settle();
    all(root)
      .filter((n) => n.type === 'file-upload')
      .forEach((n, i) => n.props.onChange([{ id: 'proof' + i }]));
    all(root)
      .find((n) => n.type === 'a-textarea')!
      .props['onUpdate:value']('整档停用');
    await click(root, '提交 3 家申请');
    expect(mocks.post.mock.calls.map((c) => c[1].attachmentId)).toEqual(['proof0', 'proof1']);
    expect(content(root)).toContain('未执行');
    app.unmount();
  });
  it('收到可办理标志但原因查看权已撤销时不展示审批操作', async () => {
    mocks.denied.add('srmProfileChange.reason');
    mocks.get.mockResolvedValue({ data: { id: '24', archiveType: 1, stage: 'DIRECTOR1', version: 3, canDecide: true, reason: '不可见申请原因' } });
    const { app, vm, root } = mount();
    await vm.showModal(1, 'APPLICATION', ['24']);
    await settle();
    expect(content(root)).not.toContain('批准');
    expect(content(root)).not.toContain('不可见申请原因');
    app.unmount();
  });
  it.each([1, 2] as const)('原档案 %s 的申请详情不开放办理、撤回、动态设计或反向更新', async (archiveType) => {
    mocks.get.mockResolvedValueOnce({ data: { list: [{ id: '95' }], total: 1 } }).mockResolvedValueOnce({
      data: {
        id: '95',
        archiveId: '700',
        archiveType,
        action: 'EXIT',
        reason: '原档清退',
        stage: 'DIRECTOR2',
        version: 1,
        canDecide: true,
        canWithdraw: true,
      },
    });
    const { app, root } = mount(undefined, { archiveId: '700', archiveType });
    await settle();
    await click(root, '详情');
    expect(content(root)).toContain('原档清退');
    expect(content(root)).not.toMatch(/批准|驳回|退回|撤回|保存|提交申请/);
    expect(all(root).some((n) => ['company-tools', 'a-tabs', 'a-radio-group', 'a-textarea'].includes(n.type))).toBe(false);
    expect(content(root)).not.toMatch(/新建准入|关联准入|资料变更|启停与清退/);
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
    app.unmount();
  });
  it('只读上下文拒绝写入模式和其他档案，已有供货资料只允许查看', async () => {
    const { app, root, vm } = mount('700');
    for (const action of ['ADMIT', 'CHANGE', 'ENABLE', 'DISABLE', 'EXIT'] as const) await vm.showModal(1, action, ['700']);
    await vm.showModal(1, 'DETAIL', ['701']);
    expect(mocks.get).not.toHaveBeenCalled();
    mocks.get.mockResolvedValue({ data: { id: '700', archiveId: '700', version: 2 } });
    await vm.showModal(1, 'DETAIL', ['700']);
    await settle();
    expect(vm.open).toBe(true);
    expect(content(root)).not.toContain('保存');
    expect(mocks.put).not.toHaveBeenCalled();
    app.unmount();
  });
  it('待办嵌入按我的审批查询且仍可办理', async () => {
    mocks.get
      .mockResolvedValueOnce({ data: { list: [{ id: '96' }], total: 1 } })
      .mockResolvedValueOnce({
        data: { id: '96', archiveId: '700', archiveType: 1, stage: 'DIRECTOR1', version: 1, canDecide: true },
      })
      .mockResolvedValue({ data: { list: [], total: 0 } });
    const { app, root } = mount(undefined, { pending: true });
    await settle();
    expect(mocks.get).toHaveBeenCalledWith('/admin/srm/profile/changes/page', expect.objectContaining({ mine: true }));
    await click(root, '详情');
    all(root)
      .find((n) => n.type === 'a-textarea')!
      .props['onUpdate:value']('已核对');
    await click(root, '批准');
    expect(mocks.put).toHaveBeenCalledWith('/admin/srm/profile/decision', { id: '96', version: 1, decision: 'APPROVED', opinion: '已核对' });
    app.unmount();
  });
  it('审批申请单详情不混入档案查询', async () => {
    await profileApi.change('101');
    expect(mocks.get).toHaveBeenCalledWith('/admin/srm/profile/changes/101');
  });
});
