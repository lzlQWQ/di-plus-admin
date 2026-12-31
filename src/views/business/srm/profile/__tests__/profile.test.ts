import { describe, it, expect, vi, beforeEach } from 'vitest';
import { admissionIssue, checkedWebsite, profilePatch } from '/@/api/business/srm/profile/profile-model';
import { profileApi } from '/@/api/business/srm/profile/profile-api';
import { advanceSession } from '/@/lib/session-response';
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
  supplier: vi.fn(),
  factory: vi.fn(),
  leave: vi.fn(),
}));
vi.mock('/@/views/business/partner/supplier/form.vue', () => ({
  default: Vue.defineComponent({
    setup(_, { expose, attrs }) {
      expose({ open: true, openDetail: mocks.supplier, requestClose: mocks.leave });
      return () => Vue.h('supplier-form', attrs);
    },
  }),
}));
vi.mock('/@/views/business/partner/factory/form.vue', () => ({
  default: Vue.defineComponent({
    setup(_, { expose }) {
      expose({ open: true, showDetail: mocks.factory, requestClose: mocks.leave });
      return () => Vue.h('factory-form');
    },
  }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: 'company-tools' }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: 'archive-select' }));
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
    refreshAfterSave: (reload: () => unknown) => reload(),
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
      expose({ validate: () => true, patch: () => undefined, settled: () => Promise.resolve(true) });
      return () => null;
    },
  },
}));
vi.mock('/@/views/business/srm/profile/components/profile-snapshot.vue', () => ({ default: 'snapshot' }));
vi.mock('/@/views/business/srm/profile/components/archived-finance.vue', () => ({ default: 'archived-finance' }));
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
    'a-tag',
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
  it('已有档案筛选只传真实主键，叠加待办与动态条件，换类型和重置后保留未关联准入', async () => {
    mocks.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { app, root } = mount(undefined, {});
    await settle();
    const find = (tag: string) => all(root).find((item) => item.type === tag);
    const picker = () => find('archive-select');
    const input = () => mocks.get.mock.lastCall?.[1];
    expect(picker()).toBeUndefined();
    await find('a-tabs')!.props.onChange('srmProfileChange');
    await settle();
    expect(picker()?.props.kind).toBe('supplier');
    expect(picker()?.props).toHaveProperty('archive-filter');
    expect(picker()?.props).toHaveProperty('include-disabled');
    expect(input().archiveId).toBeUndefined();
    const id = '9223372036854775806';
    picker()!.props.onPick({ id, name: '同名档案', code: 'A', extensions: { private: '不传' } });
    Object.assign(find('a-form')!.props.model, { mine: true, pageNum: 4, pageSize: 50, extensionFilter: '审批标签' });
    await find('a-form')!.props.onFinish();
    await settle();
    expect(picker()?.props.value).toBe(id);
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/srm/profile/changes/page', {
      archiveType: 1, archiveId: id, mine: true, pageSize: 50, pageNum: 1, extensionFilter: '审批标签',
    });
    await find('a-pagination')!.props.onChange(2, 50);
    expect(input()).toMatchObject({ archiveId: id, pageNum: 2, extensionFilter: '审批标签' });
    await find('a-radio-group')!.props.onChange({ target: { value: 2 } });
    await settle();
    expect(picker()?.props.kind).toBe('factory');
    expect(picker()?.props.value).toBeUndefined();
    expect(input()).toEqual({ archiveType: 2, pageNum: 1, pageSize: 50 });
    picker()!.props.onPick({ id: '20' });
    await click(root, '重置');
    expect(picker()?.props.value).toBeUndefined();
    expect(input()).toEqual({ archiveType: 2, pageNum: 1, pageSize: 50 });
    app.unmount();
  });
  it.each(['partnerSupplier.name', 'partnerFactory.code'])('缺 %s 查看权时不挂载申请档案选择器，不随查询重用旧键', async (permission) => {
    mocks.denied.add(permission);
    mocks.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const archiveType = permission === 'partnerFactory.code' ? 2 : 1;
    const { app, root } = mount(undefined, { archiveType });
    await settle();
    await all(root).find((item) => item.type === 'a-tabs')!.props.onChange('srmProfileChange');
    await settle();
    expect(all(root).some((item) => item.type === 'archive-select')).toBe(false);
    const form = all(root).find((item) => item.type === 'a-form')!;
    form.props.model.archiveId = '203';
    await form.props.onFinish();
    expect(mocks.get.mock.lastCall?.[1].archiveId).toBeUndefined();
    app.unmount();
  });
  it.each([{ archiveId: '88' }, { pending: true }])('内嵌申请查询 %j 不提供换档，重置后保留父级范围', async (props) => {
    mocks.get.mockResolvedValue({ data: { list: [], total: 0 } });
    const { app, root } = mount(undefined, props);
    await settle();
    expect(all(root).some((item) => item.type === 'archive-select')).toBe(false);
    await click(root, '重置');
    expect(mocks.get.mock.lastCall?.[1].archiveId).toBe('archiveId' in props ? props.archiveId : undefined);
    expect(mocks.get.mock.lastCall?.[1].mine).toBe('pending' in props ? true : undefined);
    app.unmount();
  });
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
    const mine = all(root).find((n) => n.type === 'a-checkbox' && content(n) === '仅待我审批')!;
    query().status = 'APPROVED';
    mine.props['onUpdate:checked'](true);
    mine.props.onChange();
    expect(query().status).toBe('PENDING');
    Object.assign(query(), { pageNum: 2, headerSort: 'desc', extensionFilter: 'sample' });
    await click(root, '重置');
    expect(query()).toEqual({ pageNum: 1, pageSize: 50, archiveType: 2 });
    app.unmount();
  });
  it('未返回核准范围不额外锁定已准入档案的资料变更和整档申请', async () => {
    mocks.denied.add('partnerSupplier.status');
    mocks.get.mockResolvedValue({ data: { list: [{ id: '123', admitted: true, externalManaged: true }], total: 1 } });
    const { app, root } = mount(undefined, {});
    await settle();
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n).includes(label))!;
    expect(button('资料变更').props.disabled).toBe(false);
    expect(button('关联准入').props.disabled).toBe(true);
    expect(button('关联准入').props.title).toContain('已准入');
    expect(button('启停与清退')).toBeUndefined();
    expect(button('新建准入').props.disabled).toBe(false);
    app.unmount();
  });
  it.each(['MATERIAL', 'DISPLAY', 'SUSPENDED', 'REVOKED'])('外部 %s 未建供货资料时按原档权限修改，关联准入与供货资格单独判断', async (mode) => {
    const row = { id: '90071992547409935', externalManaged: true, externalMode: mode, admitted: false, version: 0, status: mode === 'MATERIAL' ? 1 : 0 };
    const record = { ...row, archiveType: 1, version: 5, extensionVersion: 6 };
    mocks.denied.add('srm:profile:change');
    mocks.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/page')) return { data: { list: [row], total: 1 } };
      if (url === '/admin/partner/supplier/' + row.id) return { data: record };
      if (url.endsWith('/configuration')) return { data: { useIntl: true } };
      if (url.endsWith('/tree')) return { data: [{ id: '11', name: '面料' }] };
      return { data: row };
    });
    const { app, root } = mount(undefined, {});
    await settle();
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n).includes(label))!;
    expect(button('关联准入').props.disabled).toBe(mode !== 'MATERIAL');
    expect(button('启停与清退').props.disabled).toBe(true);
    expect(button('资料变更').props.title).toContain('原档案');
    await click(root, '资料变更');
    expect(mocks.supplier).toHaveBeenCalledWith(row.id, 'basic', record);
    expect(mocks.get.mock.calls.some(([url]) => url === '/admin/srm/profile/' + row.id)).toBe(false);
    const archive = all(root).find((n) => n.type === 'supplier-form')!;
    expect(archive.props.configuration).toEqual({ useIntl: true });
    expect(archive.props.categories).toEqual([{ id: '11', name: '面料' }]);
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
    await archive.props.onReloadList();
    expect(mocks.get.mock.calls.filter(([url]) => url.endsWith('/page'))).toHaveLength(2);
    app.unmount();
  });
  it.each([1, 2] as const)('未准入的类型 %s 先忙态读取原档，只复用实时审核锁和主从版本', async (type) => {
    const row = { id: '22', archiveType: type, admitted: false, version: 0, archiveVersion: 5, basicWritable: true };
    const record = { id: '22', archiveType: type, admitted: false, version: 5, extensionVersion: 6, basicWritable: false };
    const path = type === 1 ? '/admin/partner/supplier/22' : '/admin/partner/factory/22';
    let finish!: () => void;
    mocks.get.mockImplementation(async (url: string) => {
      if (url === path) return new Promise(resolve => { finish = () => resolve({ data: record }); });
      return { data: {} };
    });
    const { vm, root, app } = mount();
    const opening = vm.showModal(type, 'DETAIL', [row.id], row);
    await settle();
    expect(vm.open).toBe(true);
    expect(all(root).some((n) => n.type === 'a-spin' && n.props.spinning && n.props.tip === '正在读取供方资料')).toBe(true);
    expect(mocks.get.mock.calls.map(([url]) => url)).toEqual([path]);
    expect(mocks.supplier).not.toHaveBeenCalled();
    expect(mocks.factory).not.toHaveBeenCalled();
    finish();
    await opening;
    expect(mocks.get.mock.calls.some(([url]) => url.startsWith('/admin/srm/profile/'))).toBe(false);
    expect(mocks.get.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
    expect(type === 1 ? mocks.supplier : mocks.factory).toHaveBeenCalledExactlyOnceWith(row.id, type === 1 ? 'basic' : false, record);
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
    app.unmount();
  });
  it.each([{ admitted: true }, { admitted: undefined }, { archiveType: null }, { extensionVersion: undefined }])(
    '实时原档 %j 不能确认未准入，回查最新供货资料，不读取无关配置和分类',
    async (change) => {
      const row = { id: '22', admitted: false, version: 0 };
      mocks.get.mockResolvedValueOnce({ data: { ...row, archiveType: 1, version: 5, extensionVersion: 6, ...change } })
        .mockResolvedValueOnce({ data: { ...sample, admitted: true } });
      const { vm, root, app } = mount();
      await vm.showModal(1, 'DETAIL', [row.id], row);
      await settle();
      expect(mocks.get.mock.calls.map(([url]) => url)).toEqual(['/admin/partner/supplier/22', '/admin/srm/profile/22']);
      expect(mocks.supplier).not.toHaveBeenCalled();
      expect(content(root)).toContain('提交变更并生效');
      app.unmount();
    }
  );
  it('回查后需进入原档时只传主键，重新读取，不复用回查前的版本和审核锁', async () => {
    const row = { id: '22', admitted: false, version: 0 };
    mocks.get.mockResolvedValueOnce({ data: { id: '22', archiveType: 1, version: 5, extensionVersion: 6 } })
      .mockResolvedValueOnce({ data: { ...row, archiveVersion: 5 } }).mockResolvedValue({ data: {} });
    const { vm, app } = mount();
    await vm.showModal(1, 'DETAIL', [row.id], row);
    expect(mocks.supplier).toHaveBeenCalledExactlyOnceWith('22', 'basic');
    app.unmount();
  });
  it('列表档案类型与当前页不一致时不请求另一类原档', async () => {
    const { vm, root, app } = mount();
    await vm.showModal(1, 'DETAIL', ['22'], { id: '22', archiveType: 2, admitted: false, version: 0 });
    await settle();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(all(root).some((n) => n.props.message?.includes('档案身份不符'))).toBe(true);
    app.unmount();
  });
  it.each([{ id: '23' }, { archiveType: 2 }])('实时原档身份不符 %j 时停止加载', async (change) => {
    const row = { id: '22', admitted: false, version: 0 };
    mocks.get.mockResolvedValue({ data: { ...row, archiveType: 1, version: 5, extensionVersion: 6, ...change } });
    const { vm, root, app } = mount();
    await vm.showModal(1, 'DETAIL', [row.id], row);
    await settle();
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.supplier).not.toHaveBeenCalled();
    expect(all(root).some((n) => n.props.message?.includes('档案身份不符'))).toBe(true);
    app.unmount();
  });
  it.each(['切换用户', 'partner:supplier:query', 'partner:supplier:detail', 'srmProfile.archiveType', 'srmProfile.admitted'])(
    '读取原档期间发生 %s 变化，不加载配置或回填旧用户的数据',
    async (permission) => {
      const row = { id: '22', admitted: false, version: 0 };
      mocks.get.mockImplementationOnce(async () => {
        if (permission === '切换用户') advanceSession();
        else mocks.denied.add(permission);
        return { data: { ...row, archiveType: 1, version: 5, extensionVersion: 6 } };
      });
      const { vm, app } = mount();
      await vm.showModal(1, 'DETAIL', [row.id], row);
      expect(mocks.get).toHaveBeenCalledTimes(1);
      expect(mocks.supplier).not.toHaveBeenCalled();
      app.unmount();
    }
  );
  it('缺少供方档案类型查看权时，列表、操作和表单都不发送必拒请求', async () => {
    mocks.denied.add('srmProfile.archiveType');
    const list = mount(undefined, {});
    await settle();
    expect(all(list.root).some((n) => n.props.status === '403')).toBe(true);
    list.app.unmount();
    const { vm, app } = mount();
    await vm.showModal(1, 'DETAIL', ['22'], { id: '22', admitted: false, version: 0 });
    expect(mocks.warning).toHaveBeenCalledWith('缺少供方档案类型查看权限');
    expect(mocks.get).not.toHaveBeenCalled();
    app.unmount();
  });
  it.each(['已准入', '有供货资料', 'srmProfile.admitted', 'partnerSupplier.archiveType'])(
    '%s 时先按供货资料详情判断，不提前请求原档',
    async (condition) => {
      const row = { id: '22', admitted: condition === '已准入', version: condition === '有供货资料' ? 2 : 0 };
      mocks.denied.add(condition);
      mocks.get.mockResolvedValue({ data: { ...sample, admitted: true } });
      const { vm, app } = mount();
      await vm.showModal(1, 'DETAIL', [row.id], row);
      expect(mocks.get.mock.calls.map(([url]) => url)).toEqual(['/admin/srm/profile/22']);
      app.unmount();
    }
  );
  it('未准入且没有原档修改权时禁用变更按钮，详情仍按原档权限打开，不读取无权分类', async () => {
    const row = { id: '22', version: 0, admitted: false, externalManaged: true, externalMode: 'MATERIAL' };
    const record = { ...row, archiveType: 1, version: 5, extensionVersion: 6 };
    mocks.denied.add('partner:supplier:update');
    mocks.denied.add('partnerSupplier.categoryIds');
    mocks.get.mockResolvedValueOnce({ data: { list: [row], total: 1 } }).mockResolvedValue({ data: record });
    const { app, root } = mount(undefined, {});
    await settle();
    const change = all(root).find((n) => n.type === 'a-button' && content(n) === '资料变更')!;
    expect(change.props.disabled).toBe(true);
    expect(change.props.title).toContain('缺少原档案修改权限');
    await click(root, '详情');
    expect(mocks.supplier).toHaveBeenCalledWith(row.id, 'basic', record);
    expect(mocks.get.mock.calls.some(([url]) => url.endsWith('/tree'))).toBe(false);
    app.unmount();
  });
  it('有当前行时新建准入仍建新档，已有档案准入和资料变更按状态分别开放', async () => {
    mocks.get.mockResolvedValue({ data: { list: [{ id: '123', admitted: false, status: 1 }], total: 1 } });
    const { app, root } = mount(undefined, {});
    await settle();
    const disabled = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n) === label)!.props.disabled;
    expect(disabled('资料变更')).toBe(false);
    expect(disabled('关联准入')).toBe(false);
    await click(root, '新建准入');
    expect(mocks.get).not.toHaveBeenCalledWith('/admin/srm/rules/settings');
    expect(mocks.get).not.toHaveBeenCalledWith('/admin/srm/profile/123');
    expect(all(root).some((n) => n.type === 'panel' && n.props.title === '供应商新建准入' && n.props.open)).toBe(true);
    app.unmount();
  });
  it('04普通准入不依赖审批人配置，08整档申请不能根据备用人员推测岗位缺失', async () => {
    const { app, vm, root } = mount();
    mocks.get.mockResolvedValue({ data: { version: 0 } });
    await vm.showModal(1, 'ADMIT', []);
    await settle();
    expect(content(root)).toContain('无需审批');
    expect(content(root)).toContain('提交准入并生效');
    expect(mocks.get).not.toHaveBeenCalled();
    app.unmount();
    const status = mount();
    await status.vm.showModal(1, 'EXIT', ['100']);
    await settle();
    expect(all(status.root).some((n) => n.type === 'a-alert' && n.props.message?.includes('设计总监未设置'))).toBe(true);
    expect(content(status.root)).toContain('供应链总监会签');
    expect(content(status.root)).not.toContain('财务');
    status.app.unmount();
    mocks.get.mockClear();
    mocks.denied.add('srmRules.secondDirectorId');
    const other = mount();
    await other.vm.showModal(1, 'EXIT', ['100']);
    expect(mocks.get).not.toHaveBeenCalledWith('/admin/srm/rules/settings');
    other.app.unmount();
  });
  it('04普通准入隐藏询价和加工厂字段，票种为无时税率归零并锁定', async () => {
    const { vm, root, app } = mount();
    await vm.showModal(1, 'ADMIT', []);
    await settle();
    const byName = (name: string) => all(root).find((n) => n.type === 'a-form-item' && [n.props.name].flat().at(-1) === name);
    for (const key of ['development', 'processType', 'processCraft']) expect(byName(key)).toBeUndefined();
    expect(byName('licenseFileId')).toBeDefined();
    const draft = all(root).find((n) => n.type === 'a-form')!.props.model.draft;
    draft.actualRate = '10';
    draft.invoiceRate = '13';
    all(byName('invoiceKind')!)
      .find((n) => n.type === 'enum-select')!
      .props['onUpdate:value']('NONE');
    await settle();
    for (const key of ['invoiceRate', 'actualRate']) {
      expect(draft[key]).toBe('0');
      expect(all(byName(key)!).find((n) => n.type === 'decimal-number')!.props.disabled).toBe(true);
    }
    app.unmount();
  });
  it('04加工厂按分类顺序带出工艺并去重，切换不重查，仅无映射时允许填写', async () => {
    const { vm, root, app } = mount();
    mocks.get.mockImplementation(async (url: string) => {
      const id = url.split('/').pop();
      const craftNames = id === '1' ? ['绣花', '锁边'] : id === '2' ? ['锁边', '烫印'] : [];
      return { data: { id, craftIds: craftNames, craftNames } };
    });
    await vm.showModal(2, 'ADMIT', []);
    await settle();
    const byName = (name: string) => all(root).find((n) => n.type === 'a-form-item' && [n.props.name].flat().at(-1) === name);
    expect(byName('supplyType')).toBeUndefined();
    const select = (ids: string[]) =>
      all(root)
        .find((n) => n.type === 'category-select')!
        .props.onChange(
          ids,
          ids.map((id) => ({ id, mainName: '加工厂', name: '加工' }))
        );
    select(['2', '1']);
    await settle();
    expect(content(root)).toContain('锁边、烫印、绣花');
    expect(all(byName('processCraft')!).some((n) => n.type === 'a-textarea')).toBe(false);
    select(['1']);
    await settle();
    expect(content(root)).not.toContain('烫印');
    expect(mocks.get).toHaveBeenCalledTimes(2);
    select(['3']);
    await settle();
    expect(all(byName('processCraft')!).some((n) => n.type === 'a-textarea')).toBe(true);
    app.unmount();
  });
  it('04工艺来源无权时不请求分类工艺，05加工厂隐藏分类调整并锁定工艺', async () => {
    mocks.denied.add('product:craft:query');
    const first = mount();
    await first.vm.showModal(2, 'ADMIT', []);
    await settle();
    all(first.root)
      .find((n) => n.type === 'category-select')!
      .props.onChange(['1'], [{ id: '1', mainName: '加工厂', name: '外协' }]);
    await settle();
    expect(mocks.get).not.toHaveBeenCalled();
    first.app.unmount();
    const second = mount();
    mocks.get.mockResolvedValue({ data: { id: '1', archiveType: 2, version: 1, archiveVersion: 1, admitted: true, supplyType: 'FACTORY', processCraft: '历史工艺' } });
    await second.vm.showModal(2, 'CHANGE', ['1']);
    await settle();
    expect(content(second.root)).not.toContain('变更供货分类');
    expect(all(second.root).some((n) => n.type === 'category-select')).toBe(false);
    const craft = all(second.root).find((n) => n.type === 'a-form-item' && n.props.name?.[1] === 'processCraft')!;
    expect(all(craft).some((n) => n.type === 'a-textarea')).toBe(false);
    second.app.unmount();
  });
  it('08会签仅展示服务端人数，非当前办理人不能重复审批，撤销节点查看权后不展示进度', async () => {
    mocks.get.mockResolvedValue({
      data: {
        id: '91',
        archiveType: 1,
        action: 'EXIT',
        stage: 'DIRECTOR1',
        status: 'PENDING',
        version: 4,
        supplyDirectorCount: 3,
        pendingSupplyDirectorCount: 2,
        canDecide: false,
      },
    });
    const first = mount();
    await first.vm.showModal(1, 'APPLICATION', ['91']);
    await settle();
    expect(content(first.root)).toContain('待签 2 / 共 3');
    expect(content(first.root)).not.toContain('批准');
    first.app.unmount();
    mocks.denied.add('srmProfileChange.stage');
    const second = mount();
    await second.vm.showModal(1, 'APPLICATION', ['91']);
    await settle();
    expect(content(second.root)).not.toContain('待签');
    second.app.unmount();
  });
  it('08开发库试办用户可逐步办理，不显示总监配置错误', async () => {
    mocks.get.mockResolvedValue({ data: { id: '100', adminTrial: true } });
    const { root, vm, app } = mount();
    await vm.showModal(1, 'EXIT', ['100']);
    await settle();
    expect(content(root)).toContain('逐步办理本人发起的申请');
    expect(all(root).some((n) => n.type === 'a-alert' && n.props.message?.includes('未设置'))).toBe(false);
    app.unmount();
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
    await click(root, '提交准入并生效');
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
    mocks.get.mockResolvedValue({ data: { id: '33', archiveType: 1, action: 'ADMIT', stage: 'FINANCE', status: 'PENDING', version: 4, canDecide: true } });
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
    await click(root, '提交准入并生效');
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
    await click(root, '提交准入并生效');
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
  it('外部供应商关联准入必须明确实际引入人，不沿用技术账户', async () => {
    mocks.get.mockResolvedValue({
      data: {
        id: '22', version: 0, archiveVersion: 12, supplyType: 'BOTH', invoiceAbility: 'UNKNOWN', admitted: false,
        status: 1, externalManaged: true, externalMode: 'MATERIAL',
      },
    });
    const { app, root, vm } = mount();
    await vm.showModal(1, 'ADMIT', ['22']);
    await settle();
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    const field = all(root).find((n) => n.type === 'a-form-item' && n.props.label === '引入人')!;
    expect(field.props.required).toBe(true);
    expect(model.draft.introducerId).toBeUndefined();
    model.reason = '启用本地供货管理';
    await click(root, '提交准入并生效');
    expect(mocks.warning).toHaveBeenCalledWith('请填写引入人');
    expect(all(root).find((n) => n.type === 'a-tabs')!.props['active-key']).toBe('cooperation');
    expect(mocks.post).not.toHaveBeenCalled();
    all(field).find((n) => n.type === 'common-select')!.props['onUpdate:value']('88');
    all(root).find((n) => n.type === 'category-select')!.props.onChange(['12'], [{ id: '12', mainName: '面料', name: '网纱' }]);
    all(root).find((n) => n.type === 'a-radio-group')!.props['onUpdate:value']('12');
    await click(root, '提交准入并生效');
    expect(mocks.post).toHaveBeenCalledWith(
      '/admin/srm/profile/admissions',
      expect.objectContaining({ archiveId: '22', introducerId: '88', categoryIds: ['12'], primaryCategoryId: '12' })
    );
    app.unmount();
    mocks.denied.add('system:user:query');
    const limited = mount();
    await limited.vm.showModal(1, 'ADMIT', ['22']);
    await settle();
    expect(all(limited.root).some((n) => n.type === 'a-alert' && n.props.message?.includes('引入人填写权限'))).toBe(true);
    expect(content(limited.root)).not.toContain('提交准入并生效');
    limited.app.unmount();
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
    expect(button('提交变更并生效').props.disabled).toBe(true);
    for (const index of [1, 2, 0]) {
      expect(await vm.requestClose()).toBe(false);
      await vm.showModal(2, 'DETAIL', ['56']);
      await button('提交变更并生效').props.onClick();
      expect(panel().props['save-changes']).toBeUndefined();
      expect(mocks.get).toHaveBeenCalledTimes(1);
      expect(mocks.post).not.toHaveBeenCalled();
      uploads[index].props.onChange([{ id: 'file' + index }]);
      uploads[index].props.onPending(false);
      await settle();
    }
    expect(panel().props.busy).toBe(false);
    await click(root, '提交变更并生效');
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
  const sample = {
    id: '22',
    version: 2,
    archiveVersion: 5,
    admitted: true,
    invoiceAbility: 'YES',
    supplyType: 'BOTH',
    categoryIds: ['100', '101'],
    categoryPaths: ['面料 / 针织 / 网纱', '辅料 / 金属 / 纽扣'],
    primaryCategoryId: '100',
    categoryVersions: { '100': 4, '101': 1, '102': 3 },
  };
  it.each(['DETAIL', 'CHANGE'] as const)('已准入外部档案从 %s 直接变更，只提交授权差异和双版本', async (action) => {
    mocks.get.mockResolvedValue({ data: { ...sample, externalManaged: true, externalMode: 'MATERIAL', createTime: null, updateTime: null } });
    const { vm, root, app } = mount();
    await vm.showModal(1, action, [sample.id]);
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && n.props.description?.includes('保留来源关联'))).toBe(true);
    expect(all(root).some((n) => n.props.label === '创建时间')).toBe(false);
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    model.draft.website = 'https://example.com';
    model.reason = '更新网址';
    await click(root, '提交变更并生效');
    expect(mocks.post).toHaveBeenCalledWith('/admin/srm/profile/changes', {
      archiveId: sample.id, archiveType: 1, action: 'CHANGE', version: 2, archiveVersion: 5, reason: '更新网址', website: 'https://example.com',
    });
    expect(mocks.supplier).not.toHaveBeenCalled();
    app.unmount();
  });
  it.each(['ADMIT', 'ENABLE'] as const)('核准范围已暂停时重新读详情阻止 %s，仍能维护资料', async (action) => {
    mocks.get.mockResolvedValue({ data: { ...sample, externalManaged: true, externalMode: 'SUSPENDED', status: 0 } });
    const { vm, root, app } = mount();
    await vm.showModal(1, action, [sample.id]);
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && n.props.message?.includes('已暂停供货'))).toBe(true);
    expect(content(root)).not.toMatch(/提交准入并生效|提交申请/);
    expect(mocks.post).not.toHaveBeenCalled();
    app.unmount();
    const change = mount();
    await change.vm.showModal(1, 'DETAIL', [sample.id]);
    await settle();
    expect(content(change.root)).toContain('提交变更并生效');
    expect(all(change.root).some((n) => n.type === 'a-alert' && n.props.message?.includes('先启用再调整供货分类'))).toBe(true);
    expect(content(change.root)).not.toContain('变更供货分类');
    change.app.unmount();
  });
  it('外部已准入单位可申请整档停用，不改变现有会签流程', async () => {
    mocks.get.mockResolvedValue({ data: { ...sample, externalManaged: true, externalMode: 'PURCHASE', status: 1 } });
    const { vm, root, app } = mount();
    await vm.showModal(1, 'DISABLE', [sample.id]);
    await settle();
    expect(content(root)).toContain('供应链总监会签');
    all(root).find((n) => n.type === 'a-form')!.props.model.reason = '暂停合作';
    await click(root, '提交申请');
    expect(mocks.post).toHaveBeenCalledWith('/admin/srm/profile/statuses', {
      archiveId: sample.id, archiveType: 1, action: 'DISABLE', version: 2, archiveVersion: 5, reason: '暂停合作',
    });
    app.unmount();
  });
  it('未建供货资料的加工厂双击进入原档，取消离开时阻止上下条覆盖草稿', async () => {
    mocks.get.mockResolvedValue({ data: { id: '22', version: 0, archiveType: 2 } });
    mocks.leave.mockResolvedValue(false);
    const { vm, app } = mount();
    await vm.showModal(2, 'DETAIL', ['22']);
    await settle();
    expect(mocks.factory).toHaveBeenCalledWith('22');
    expect(vm.open).toBe(true);
    await vm.showModal(2, 'DETAIL', ['23']);
    expect(mocks.leave).toHaveBeenCalled();
    expect(mocks.factory).toHaveBeenCalledTimes(1);
    expect(mocks.get).not.toHaveBeenCalledWith('/admin/srm/profile/23', { archiveType: 2 });
    app.unmount();
  });
  it('原档详情权在读取配置期间被撤销，迟到响应不再打开原档', async () => {
    mocks.get.mockResolvedValueOnce({ data: { id: '22', version: 0 } }).mockImplementation(async () => {
      mocks.denied.add('partner:supplier:detail');
      return { data: {} };
    });
    const { vm, app } = mount();
    await vm.showModal(1, 'DETAIL', ['22']);
    expect(mocks.supplier).not.toHaveBeenCalled();
    expect(vm.open).toBe(false);
    app.unmount();
  });
  it('列表里的外部来源状态过期时，按最新详情分流，身份不符时不打开其他原档', async () => {
    mocks.get
      .mockResolvedValueOnce({ data: { list: [{ id: sample.id, externalManaged: true, admitted: false }], total: 1 } })
      .mockResolvedValueOnce({ data: { ...sample, externalManaged: true, externalMode: 'MATERIAL' } });
    const { root, app } = mount(undefined, {});
    await settle();
    await click(root, '资料变更');
    expect(content(root)).toContain('提交变更并生效');
    expect(mocks.supplier).not.toHaveBeenCalled();
    app.unmount();
    mocks.get.mockResolvedValue({ data: { id: '23', version: 0, admitted: false } });
    const different = mount();
    await different.vm.showModal(1, 'DETAIL', [sample.id]);
    await settle();
    expect(mocks.supplier).not.toHaveBeenCalled();
    expect(all(different.root).some((n) => n.props.message?.includes('档案身份不符'))).toBe(true);
    different.app.unmount();
  });
  it('档案双击按权限直接进入变更，只改供货类型时保留兼容分类及主项，不提交组合操作', async () => {
    mocks.get.mockResolvedValue({ data: { ...sample, supplyType: 'FABRIC', categoryIds: ['100'], categoryPaths: [sample.categoryPaths[0]] } });
    const { vm, root, app } = mount();
    await vm.showModal(1, 'DETAIL', ['22']);
    await settle();
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    const type = all(root).find((n) => n.type === 'enum-select' && n.props['enum-name'] === 'SRM_PROFILE_SUPPLY_ENUM')!;
    expect(type.props.disabled).toBe(false);
    type.props['onUpdate:value']('BOTH');
    model.reason = '增加辅料供货能力';
    await settle();
    expect(model.categoryIds).toEqual(['100']);
    expect(model.primaryCategoryId).toBe('100');
    expect(content(root)).toContain('原值 面料');
    await click(root, '提交变更并生效');
    const body = mocks.post.mock.calls[0][1];
    expect(body).toMatchObject({ action: 'CHANGE', supplyType: 'BOTH', archiveVersion: 5, version: 2 });
    expect(body).not.toHaveProperty('categoryIds');
    app.unmount();
  });
  it('准入后按申请归档主键回读，供货类型与分类可继续变更，二次提交使用最新双版本', async () => {
    const { vm, root, app } = mount();
    const id = '90071992547409994';
    const archive = { ...sample, id, archiveType: 1, supplyType: 'FABRIC', categoryIds: ['100'], categoryPaths: [sample.categoryPaths[0]] };
    mocks.post.mockResolvedValueOnce({ data: '96' }).mockResolvedValueOnce({ data: '97' });
    mocks.get.mockResolvedValueOnce({ data: { list: [] } })
      .mockResolvedValueOnce({ data: { id: '96', version: 0, archiveId: id, archiveType: 1, action: 'ADMIT' } })
      .mockResolvedValueOnce({ data: archive })
      .mockResolvedValueOnce({ data: { id: '97', version: 0, archiveId: id, archiveType: 1, action: 'CHANGE' } })
      .mockResolvedValueOnce({ data: { ...archive, version: 3, archiveVersion: 8, supplyType: 'BOTH' } });
    await vm.showModal(1, 'ADMIT', []);
    await settle();
    const form = () => all(root).find((n) => n.type === 'a-form')!.props.model;
    Object.assign(form().draft, { name: '新档测试', supplyType: 'FABRIC', invoiceAbility: 'YES' });
    form().reason = '开始合作';
    all(root).find((n) => n.type === 'a-tabs')!.props['onUpdate:activeKey']('categories');
    await settle();
    all(root).find((n) => n.type === 'category-select')!.props.onChange(['100'], [{ id: '100', mainName: '面料', name: '网纱' }]);
    form().primaryCategoryId = '100';
    await click(root, '提交准入并生效');
    expect(vm.open).toBe(true);
    expect(mocks.get).toHaveBeenCalledWith('/admin/srm/profile/changes/96');
    expect(mocks.get).toHaveBeenLastCalledWith('/admin/srm/profile/' + id, { archiveType: 1 });
    expect(all(root).find((n) => n.type === 'a-tabs')!.props['active-key']).toBe('categories');
    expect(form().reason).toBe('');
    expect(form().categoryIds).toEqual(['100']);
    form().draft.supplyType = 'BOTH';
    form().reason = '增加供货范围';
    await click(root, '提交变更并生效');
    expect(mocks.post).toHaveBeenCalledTimes(2);
    expect(mocks.post.mock.calls[1][1]).toMatchObject({ archiveId: id, version: 2, archiveVersion: 5, supplyType: 'BOTH' });
    expect(form().draft.supplyType).toBe('BOTH');
    expect(form().reason).toBe('');
    expect(vm.open).toBe(true);
    app.unmount();
  });
  it('变更写入后若仍读回原版本，留窗提示并锁住原先的提交动作', async () => {
    const { vm, root, app } = mount();
    mocks.post.mockResolvedValueOnce({ data: '96' });
    mocks.get.mockResolvedValueOnce({ data: sample })
      .mockResolvedValueOnce({ data: { id: '96', version: 1, archiveId: sample.id, archiveType: 1, action: 'CHANGE' } })
      .mockResolvedValueOnce({ data: sample });
    await vm.showModal(1, 'CHANGE', [sample.id]);
    await settle();
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    model.draft.invoiceAbility = 'NO';
    model.reason = '发票资料复核';
    const submit = all(root).find((n) => n.type === 'a-button' && content(n) === '提交变更并生效')!.props.onClick;
    await submit();
    await settle();
    expect(vm.open).toBe(true);
    expect(all(root).find((n) => n.type === 'a-alert')?.props.message).toContain('资料变更已生效');
    await submit();
    expect(mocks.post).toHaveBeenCalledTimes(1);
    app.unmount();
  });
  it('缩小范围时不隐式解除分类，冲突时转到分类页，解除不兼容项后同单生效', async () => {
    mocks.get.mockResolvedValue({ data: sample });
    const { vm, root, app } = mount();
    await vm.showModal(1, 'DETAIL', ['22']);
    await settle();
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    const type = all(root).find((n) => n.type === 'enum-select' && n.props['enum-name'] === 'SRM_PROFILE_SUPPLY_ENUM')!;
    type.props['onUpdate:value']('FABRIC');
    model.reason = '停止供应辅料';
    await settle();
    await click(root, '提交变更并生效');
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('1 个分类不匹配'));
    expect(model.categoryIds).toEqual(['100', '101']);
    all(root).filter((n) => n.type === 'a-button' && content(n) === '解除')[1].props.onClick();
    await settle();
    await click(root, '提交变更并生效');
    expect(mocks.post.mock.calls[0][1]).toMatchObject({ supplyType: 'FABRIC', categoryIds: ['100'], primaryCategoryId: '100' });
    app.unmount();
  });
  it('缺原档修改权或原档已审核时供货类型只读，其他资料仍可编辑', async () => {
    for (const restricted of [true, false]) {
      mocks.denied.clear();
      if (restricted) mocks.denied.add('partner:supplier:update');
      mocks.get.mockResolvedValue({ data: { ...sample, supplyTypeRestriction: restricted ? undefined : '请先撤审' } });
      const { vm, root, app } = mount();
      await vm.showModal(1, 'DETAIL', ['22']);
      await settle();
      const type = all(root).find((n) => n.type === 'enum-select' && n.props['enum-name'] === 'SRM_PROFILE_SUPPLY_ENUM')!;
      expect(type.props.disabled).toBe(true);
      type.props['onUpdate:value']('FABRIC');
      const model = all(root).find((n) => n.type === 'a-form')!.props.model;
      expect(model.draft.supplyType).toBe('BOTH');
      expect(content(root)).toContain('提交变更并生效');
      app.unmount();
    }
  });
  it('无资料变更权、在审、已清退不能从双击进入供货资料编辑', async () => {
    for (const data of [{ ...sample, changeRestriction: '当前档案有在审申请' }, { ...sample, exited: true }, sample]) {
      if (data === sample) mocks.denied.add('srm:profile:change');
      mocks.get.mockResolvedValue({ data: { ...data, externalManaged: true, externalMode: 'MATERIAL' } });
      const { vm, root, app } = mount();
      await vm.showModal(1, 'DETAIL', ['22']);
      await settle();
      expect(content(root)).not.toContain('提交变更并生效');
      expect(all(root).some((n) => n.type === 'snapshot')).toBe(true);
      app.unmount();
    }
  });
  it('05一次变更新增、恢复、解除与切换主项，提交完整旧版本，不另发变更申请', async () => {
    mocks.get.mockResolvedValue({ data: sample });
    const { vm, root, app } = mount();
    await vm.showModal(1, 'CHANGE', ['22']);
    await settle();
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(content(root)).toContain('面料 / 针织 / 网纱');
    expect(all(root).some((n) => n.type === 'category-select')).toBe(false);
    all(root)
      .find((n) => n.type === 'a-checkbox' && content(n) === '变更供货分类')!
      .props['onUpdate:checked'](true);
    await settle();
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    model.reason = '调整供货分类';
    await click(root, '解除');
    await click(root, '提交变更并生效');
    expect(mocks.warning).toHaveBeenCalledWith('请从已选分类中指定一个主要分类');
    expect(mocks.post).not.toHaveBeenCalled();
    all(root)
      .find((n) => n.type === 'category-select')!
      .props.onChange(
        ['102', '103'],
        [
          { id: '102', mainName: '面料', name: '棉' },
          { id: '103', mainName: '辅料', name: '树脂扣' },
        ]
      );
    await settle();
    expect(content(root)).toContain('将恢复');
    expect(content(root)).toContain('将新增');
    // 单选组本身字号为零。变更提示使用自带字号的标签，避免裸文本不可见。
    expect(all(root).filter((n) => n.type === 'a-tag').map(content)).toEqual(['将恢复', '将新增']);
    expect(content(root)).toContain('将解除');
    all(root)
      .find((n) => n.type === 'a-radio-group')!
      .props['onUpdate:value']('102');
    await click(root, '提交变更并生效');
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith('/admin/srm/profile/changes', {
      action: 'CHANGE',
      archiveType: 1,
      archiveId: '22',
      version: 2,
      archiveVersion: 5,
      reason: '调整供货分类',
      categoryIds: ['101', '102', '103'],
      primaryCategoryId: '102',
      categoryVersions: sample.categoryVersions,
    });
    app.unmount();
  });
  it('05缺少恢复权限不能恢复，撤销分类调整后只提交资料差异', async () => {
    mocks.get.mockResolvedValue({ data: sample });
    mocks.denied.add('srm:relation:restore');
    const { vm, root, app } = mount();
    await vm.showModal(1, 'CHANGE', ['22']);
    await settle();
    all(root)
      .find((n) => n.type === 'a-checkbox' && content(n) === '变更供货分类')!
      .props['onUpdate:checked'](true);
    await settle();
    all(root)
      .find((n) => n.type === 'category-select')!
      .props.onChange(['102'], [{ id: '102', mainName: '面料', name: '棉' }]);
    expect(mocks.warning).toHaveBeenCalledWith(expect.stringContaining('恢复'));
    const model = all(root).find((n) => n.type === 'a-form')!.props.model;
    expect(model.categoryIds).toEqual(['100', '101']);
    await click(root, '解除');
    await click(root, '撤销分类调整');
    expect(model.primaryCategoryId).toBe('100');
    model.reason = '测试变更';
    model.draft.sourceProcess = '更新说明';
    await click(root, '提交变更并生效');
    const sent = mocks.post.mock.calls[0][1];
    expect(sent.sourceProcess).toBe('更新说明');
    for (const key of ['categoryIds', 'primaryCategoryId', 'categoryVersions']) expect(sent).not.toHaveProperty(key);
    app.unmount();
  });
  it('05未取得完整版本时不允许编辑分类，移除查看权后隐藏分类页签', async () => {
    mocks.get.mockResolvedValue({ data: { ...sample, categoryVersions: { '100': 4 } } });
    const first = mount();
    await first.vm.showModal(1, 'CHANGE', ['22']);
    await settle();
    expect(all(first.root).some((n) => n.type === 'category-select')).toBe(false);
    expect(content(first.root)).not.toContain('解除');
    expect(all(first.root).some((n) => n.type === 'a-radio-group')).toBe(false);
    first.app.unmount();
    mocks.denied.add('srmRelation.enabled');
    const second = mount();
    await second.vm.showModal(1, 'CHANGE', ['22']);
    await settle();
    expect(content(second.root)).not.toContain('网纱');
    expect(all(second.root).some((n) => n.type === 'a-tab-pane' && n.props.tab === '供货分类')).toBe(false);
    second.app.unmount();
  });
  it('归档记录不开审批按钮，与财务复核历史分开', async () => {
    mocks.get.mockResolvedValue({
      data: { id: '33', archiveType: 1, action: 'CHANGE', status: 'APPROVED', stage: 'ARCHIVE', version: 2, canDecide: true },
    });
    const { vm, root, app } = mount();
    await vm.showModal(1, 'APPLICATION', ['33']);
    await settle();
    expect(content(root)).toContain('归档');
    expect(all(root).find((n) => n.type === 'archived-finance')?.props.application.id).toBe('33');
    expect(content(root)).not.toMatch(/批准|退回|驳回/);
    app.unmount();
  });
  it('批量查看一次最多读取四家，关闭后即使乱序返回也不再发起下一批', async () => {
    mocks.denied.add('srm:rules:query');
    const pending: Array<() => void> = [];
    mocks.get.mockImplementation(
      (url: string) =>
        new Promise((resolve) => {
          pending.push(() => resolve({ data: { id: url.split('/').pop(), archiveVersion: 3, version: 1 } }));
        })
    );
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
  it.each([
    [1, 'EXIT', 'DIRECTOR1', 'partnerSupplier.status'],
    [2, 'DISABLE', 'DIRECTOR2', 'partnerFactory.status'],
    [1, 'ENABLE', 'DIRECTOR1', 'partnerSupplier.name'],
    [2, 'ADMIT', 'DIRECTOR2', 'srm:directory:query'],
    [1, 'ADMIT', 'DIRECTOR1', 'srmDirectory.firstName'],
    [1, 'ADMIT', 'DIRECTOR2', 'srmProfile.primaryCategoryId'],
    [1, 'ADMIT', 'FINANCE', 'srmProfile.actualRate'],
    [1, 'CHANGE', 'FINANCE', 'srmProfile.invoiceRate'],
  ] as const)('申请 %s/%s/%s 缺少 %s 时保留退回、驳回，隐藏批准', async (archiveType, action, stage, field) => {
    mocks.denied.add(field);
    mocks.get.mockResolvedValueOnce({ data: { id: '24', archiveType, action, stage, status: 'PENDING', version: 3, canDecide: true } });
    const { app, vm, root } = mount();
    await vm.showModal(archiveType, 'APPLICATION', ['24']);
    await settle();
    expect(content(root)).not.toContain('批准');
    expect(content(root)).toContain('退回');
    all(root).find((n) => n.type === 'a-textarea')!.props['onUpdate:value']('请补充资料');
    await click(root, '驳回');
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith('/admin/srm/profile/' + (stage === 'FINANCE' ? 'finance' : 'decision'), {
      id: '24', version: 3, decision: 'REJECTED', opinion: '请补充资料',
    });
    app.unmount();
  });
  it('收到可办理标志但原因查看权已撤销时不展示审批操作', async () => {
    mocks.denied.add('srmProfileChange.reason');
    mocks.get.mockResolvedValue({
      data: { id: '24', archiveType: 1, stage: 'DIRECTOR1', status: 'PENDING', version: 3, canDecide: true, reason: '不可见申请原因' },
    });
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
        status: 'PENDING',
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
        data: { id: '96', archiveId: '700', archiveType: 1, action: 'DISABLE', stage: 'DIRECTOR1', status: 'PENDING', version: 1, canDecide: true },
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
