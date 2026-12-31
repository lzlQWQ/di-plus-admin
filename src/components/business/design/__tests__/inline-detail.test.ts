import { h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { node, renderer } from '/@/test-utils/renderer';
import { useInlineFields } from '/@/components/business/design/inline';
import type { Module } from '/@/components/business/design/modules';
import { openBusinessDetail, provideDesign, type Visible } from '/@/components/business/design/page-design';
import { invalidatePublished, published } from '../published';

const { read, write, warning } = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), warning: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: read, putRequest: write }));
vi.mock('ant-design-vue', () => ({ message: { warning, success: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => session, isCurrentSession: (value: number) => value === session }));

const user = reactive({
  permissionsReady: true, permissionVersion: '1', hasPermission: () => true, canViewField: () => true,
  id: '51', departmentId: '9', sessionGeneration: 1, loginStamp: 'first', pointsList: [{ webPerms: 'system:user:query' }],
  fieldPermissionMap: new Map<string, { canView: boolean; canEdit: boolean }>(),
});
const row = { id: '9223372036854775800', version: 0, extensions: { edit: ['0'], create: ['文本'], hidden: ['隐藏值'], unknown: ['未授权'] } };
function field(code: string): Visible {
  return {
    field: { code, name: code, kind: 'TEXT', anchor: 'record', active: true, searchable: false, inList: true, required: code === 'create' },
    create: code !== 'edit',
    edit: code !== 'create',
    options: [],
  };
}
let revision = 1;
let session = 1;
let unmount: () => void;
async function setup(resource: Module = 'qualityWorkshop') {
  let extra!: ReturnType<typeof useInlineFields>;
  const app = renderer.createApp({
    setup() {
      extra = useInlineFields(resource);
      return () => h('div');
    },
  });
  app.mount(node('root'));
  unmount = () => app.unmount();
  await nextTick();
  return extra;
}
beforeEach(() => {
  session = 1;
  revision = 1;
  user.permissionsReady = true;
  user.sessionGeneration = 1;
  user.loginStamp = 'first';
  user.id = '51';
  user.departmentId = '9';
  user.pointsList = [{ webPerms: 'system:user:query' }];
  user.fieldPermissionMap = new Map([['qualityWorkshop:edit', { canView: true, canEdit: true }]]);
  read.mockImplementation(async (url: string) => {
    if (url.endsWith('/extensions')) return { data: { revision, fields: ['edit', 'create', 'hidden'].map(field), appearance: { formHidden: ['hidden'] } } };
    return { data: { rows: [{ ...row, editable: true }] } };
  });
});
afterEach(() => { unmount(); published.value = {}; });

it('预读不回填也不提前登记详情通知，当前主单与扩展版本核对成功后只通知一次', async () => {
  const extra = await setup('supplyInbound');
  const send = vi.fn();
  await openBusinessDetail('supplyInbound', row.id, async () => {
    const consume = extra.prepareDetail(row.id, row.version)!;
    await nextTick();
    expect(read).toHaveBeenCalledWith('/admin/pageFields/supplyInbound/page', { ids: row.id, size: 1 });
    expect(extra.ready.value).toBe(false);
    expect(extra.design.values.value).toEqual({});
    expect(await consume(row)).toBe(true);
    expect(await consume(row)).toBe(false);
  }, send);
  expect(read).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenCalledExactlyOnceWith(row.id);
  expect(extra.design.values.value.edit).toEqual(['0']);
  expect(extra.dirty.value).toBe(false);
});

it('列表版本落后时用详情版本重新读取，预读旧值不得污染新基线', async () => {
  const extra = await setup('supplyReceipt');
  const consume = extra.prepareDetail(row.id, row.version)!;
  read.mockResolvedValueOnce({ data: { rows: [{ ...row, version: 1, editable: false, extensions: { edit: ['新值'] } }] } });
  expect(await consume({ ...row, version: 1 })).toBe(true);
  expect(read).toHaveBeenCalledTimes(3);
  expect(extra.design.values.value.edit).toEqual(['新值']);
  expect(extra.writable.value).toBe(false);
});

it('原单独立字段、无读取权、空字段、非法版本不预读', async () => {
  let extra = await setup();
  expect(extra.prepareDetail(row.id, 0)).toBeUndefined();
  unmount();
  extra = await setup('supplyIssue');
  expect(extra.prepareDetail(row.id, Number.NaN)).toBeUndefined();
  extra.design.fields.value = [];
  expect(extra.prepareDetail(row.id, 0)).toBeUndefined();
  extra.design.fields.value = [field('edit')];
  user.permissionsReady = false;
  expect(extra.prepareDetail(row.id, 0)).toBeUndefined();
  expect(read.mock.calls.filter(([path]) => path.endsWith('/page'))).toHaveLength(0);
});

it('主单失败、预读失败、扩展版本冲突均不得发送详情通知或启用提交', async () => {
  const extra = await setup('supplyIssue');
  const send = vi.fn();
  const open = (fn: () => unknown) => openBusinessDetail('supplyIssue', row.id, fn, send);
  await open(async () => {
    extra.prepareDetail(row.id, 0);
    await nextTick();
  });
  read.mockRejectedValueOnce(new Error('network'));
  await open(() => extra.prepareDetail(row.id, 0)!(row));
  expect(extra.problem.value).toContain('动态字段加载失败');
  expect(extra.validate()).toBe(false);
  read.mockResolvedValueOnce({ data: { rows: [{ ...row, version: 1 }] } });
  await open(() => extra.prepareDetail(row.id, 0)!(row));
  expect(extra.problem.value).toContain('版本不一致');
  expect(extra.validate()).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it('跨单、换登录及取消后的迟到数据不会回填或发送通知', async () => {
  const extra = await setup('supplyInbound');
  expect(await extra.prepareDetail(row.id, 0)!({ ...row, id: '2' })).toBe(false);
  const old = extra.prepareDetail(row.id, 0)!;
  session++;
  expect(await old(row)).toBe(false);
  let finish!: (value: unknown) => void;
  read.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const send = vi.fn();
  const load = openBusinessDetail('supplyInbound', row.id, () => extra.prepareDetail(row.id, 0)!(row), send);
  extra.discardLoad();
  await extra.load('2', 1);
  finish({ data: { rows: [{ ...row, editable: true }] } });
  await load;
  expect(send).not.toHaveBeenCalled();
  expect(extra.recordId.value).toBeUndefined();
  expect(extra.design.values.value).toEqual({});
  expect(extra.problem.value).toContain('与当前记录不符');
});

it('供方档案变更在原申请保存，审批时即使有动态列修改权限也不能改申请值', async () => {
  const extra = await setup('srmProfileChange');
  await extra.load(undefined, undefined, false, undefined, true);
  extra.design.values.value.create = ['申请说明'];
  expect(extra.attach({ action: 'CHANGE' })).toEqual({ action: 'CHANGE', extensions: { create: ['申请说明'] } });
  await extra.load(row.id, row.version, false, row, false);
  expect(extra.design.values.value.edit).toEqual(['0']);
  expect(extra.writable.value).toBe(false);
  extra.design.values.value.edit = ['覆盖旧申请'];
  expect(() => extra.attach(row)).toThrow('状态已变化');
  expect(read.mock.calls).toEqual([['/admin/pageFields/srmProfileChange/extensions']]);
  expect(write).not.toHaveBeenCalled();
});

it('读取原单且只随原单提交有权改动的字段，禁止通用读取和独立保存', async () => {
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  expect(extra.design.values.value).toEqual({ edit: ['0'], create: ['文本'] });
  expect(extra.attach(row)).toEqual({ id: row.id, version: 0 });
  Object.assign(extra.design.values.value, { edit: [], create: ['篡改'], hidden: ['篡改'] });
  expect(extra.validate()).toBe(true);
  expect(extra.attach(row)).toEqual({ id: row.id, version: 0, extensions: { edit: [] } });
  await expect(extra.saveOnly()).rejects.toThrow('原业务详情');
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('原业务详情'));
  expect(read.mock.calls).toEqual([['/admin/pageFields/qualityWorkshop/extensions']]);
  expect(write).not.toHaveBeenCalled();
  extra.reset();
  expect(extra.design.values.value.edit).toEqual(['0']);
  expect(extra.dirty.value).toBe(false);
});

it('新增必填与复制新增均使用新增授权，复制不沿用原单主键', async () => {
  const extra = await setup();
  await extra.load();
  expect(extra.validate()).toBe(false);
  expect(extra.invalid.value).toBe('create');
  await extra.load(row.id, row.version, true, row, true);
  expect(extra.recordId.value).toBeUndefined();
  expect(extra.validate()).toBe(true);
  expect(extra.attach({})).toEqual({ extensions: { create: ['文本'] } });
});

it('版本不一致、缺少原单和业务锁定都不允许带出变更', async () => {
  const extra = await setup();
  for (const detail of [undefined, { ...row, version: 1 }, { ...row, id: '2' }]) {
    await extra.load(row.id, row.version, false, detail, true);
    expect(extra.validate()).toBe(false);
    expect(extra.problem.value).toContain('业务详情');
    expect(() => extra.attach(row)).toThrow('业务详情');
  }
  await extra.load(row.id, row.version, false, row, false);
  expect(extra.writable.value).toBe(false);
  extra.design.values.value.edit = ['测试'];
  expect(() => extra.attach(row)).toThrow('状态已变化');
  expect(read).toHaveBeenCalledTimes(1);
});

it('发布页面回读完整设计与授权字段时保留设计状态，回读版本不一致则禁止沿用旧稿', async () => {
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  const design = extra.design;
  design.designing.value = true;
  const page = { revision, fields: [], actions: [], appearance: { order: [], hidden: [], buttons: [], formHidden: [] } };
  read.mockImplementation(async (url: string) => url.endsWith('/extensions')
    ? { data: { revision, fields: [field('edit')] } }
    : { data: { page: { ...page, revision: 7 } } });
  revision = 7;
  const saved = await design.publish(page);
  expect(saved?.page.revision).toBe(7);
  expect(design.schema.value?.revision).toBe(7);
  expect(design.designing.value).toBe(true);
  expect(design.values.value.edit).toEqual(['0']);
  expect(extra.dirty.value).toBe(false);
  revision = 8;
  expect(await design.publish(saved!.page)).toBeUndefined();
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('已发布'));
  expect(design.designing.value).toBe(true);
});

it.each(['改布局', '新增字段', '删除字段'])('发布时%s，只有目录增删才通知重新读取授权，保留未提交的合法修改', async change => {
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  extra.design.values.value.edit = ['未保存'];
  const notify = vi.spyOn(await import('../published'), 'invalidatePublished');
  const existing = { ...field('edit').field, inList: false };
  const page = {
    revision, fields: change === '新增字段' ? [existing, { ...existing, name: '新增', code: undefined }] : [existing],
    removed: change === '删除字段' ? ['ext_2'] : [], actions: [],
    appearance: { order: [], hidden: ['edit'], buttons: [], formHidden: [] },
  };
  read.mockImplementation(async (url: string) => url.endsWith('/extensions')
    ? { data: { revision, fields: [field('edit')], appearance: page.appearance } }
    : { data: { page: { ...page, revision } } });
  revision++;
  try {
    await extra.design.publish(page);
    expect(notify).toHaveBeenCalledExactlyOnceWith('qualityWorkshop', page.revision, change !== '改布局');
    expect(extra.design.values.value.edit).toEqual(['未保存']);
  } finally {
    notify.mockRestore();
  }
});

it('发布后干净详情保持原值，未提交的草稿阻止覆盖，切换单据后清除旧值', async () => {
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  revision++;
  await extra.design.refresh();
  expect(extra.design.values.value.edit).toEqual(['0']);
  extra.design.values.value.edit = ['草稿'];
  revision++;
  await extra.design.refresh();
  expect(extra.validate()).toBe(false);
  expect(extra.problem.value).toContain('页面设置');
  expect(extra.design.values.value.edit).toEqual(['草稿']);
  expect(extra.reviewDraft.value).toBe(true);
  expect(() => extra.attach({})).toThrow('页面设置');
  extra.resumeDraft();
  expect(extra.validate()).toBe(true);
  expect(extra.attach({})).toEqual({ extensions: { edit: ['草稿'] } });
  await extra.load('2', 1, false, { id: '2', version: 1 }, true);
  expect(extra.design.values.value).toEqual({});
  expect(extra.validate()).toBe(true);
  expect(read.mock.calls.every(([url]) => url.endsWith('/extensions'))).toBe(true);
});

it('旧布局慢回读和失败的发布后回读不能恢复旧字段，重试后保留未提交的合法修改', async () => {
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  extra.design.values.value.edit = ['未保存'];
  let release!: (data: unknown) => void;
  read.mockImplementationOnce(() => new Promise(done => { release = done; }));
  const old = extra.design.refresh();
  read.mockRejectedValueOnce(new Error('offline'));
  invalidatePublished('qualityWorkshop', revision);
  expect(extra.design.layoutStale.value).toBe(true);
  expect(extra.visible.value).toEqual([]);
  expect(extra.dirty.value).toBe(true);
  expect(extra.validate()).toBe(false);
  expect(await extra.design.retryLayout()).toBe(false);
  release({ data: { revision: 1, fields: [field('hidden')] } });
  await old;
  expect(extra.design.layoutStale.value).toBe(true);
  expect(extra.design.values.value.edit).toEqual(['未保存']);
  revision++;
  expect(await extra.design.retryLayout()).toBe(true);
  await nextTick();
  expect(extra.reviewDraft.value).toBe(true);
  extra.resumeDraft();
  expect(extra.attach({})).toEqual({ extensions: { edit: ['未保存'] } });
});

it.each(['type', 'hidden', 'permission'])('设置变化时丢弃已经失效的草稿项 %s，保留其它可编辑项', async reason => {
  const first = field('edit'), second = field('more');
  read.mockResolvedValueOnce({ data: { revision, fields: [first, second] } });
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  extra.design.values.value.edit = ['受影响内容'];
  extra.design.values.value.more = ['保留内容'];
  const changed = field('edit');
  if (reason === 'type') changed.field.kind = 'DATE';
  if (reason === 'permission') changed.edit = false;
  read.mockResolvedValueOnce({ data: { revision: 2, fields: [changed, second], appearance: { formHidden: reason === 'hidden' ? ['edit'] : [] } } });
  await extra.design.refresh();
  expect(extra.reviewDraft.value).toBe(true);
  expect(JSON.stringify(extra.design.values.value)).not.toContain('受影响内容');
  extra.resumeDraft();
  expect(extra.attach({})).toEqual({ extensions: { more: ['保留内容'] } });
});

it.each(['productItem', 'productionOrder', 'cooperationProcess', 'stockTransfer'] as const)(
  '%s 从原单复制时不带入公司表单隐藏的人员和字典，列表隐藏不影响有权输入',
  async (resource) => {
    let design!: ReturnType<typeof provideDesign>;
    const app = renderer.createApp({
      setup() {
        design = provideDesign(resource, resource !== 'productItem');
        return () => h('div');
      },
    });
    const staff = field('ext_10');
    staff.field.kind = 'USERS';
    staff.options = [{ id: '7', code: '示例', label: '示例' }];
    const choice = field('ext_11');
    choice.field.kind = 'SINGLE';
    choice.field.dictionary = 'sample';
    choice.options = [{ id: '9', code: 'B', label: '蓝' }];
    const visible = field('ext_12');
    const readOnly = { ...field('ext_13'), create: false };
    read.mockResolvedValueOnce({ data: {
      revision, fields: [staff, choice, visible, readOnly],
      appearance: { hidden: ['ext_12'], formHidden: ['ext_10', 'ext_11'] },
    } });
    app.mount(node('root'));
    unmount = () => app.unmount();
    await nextTick();
    const source = { id: row.id, extensions: { ext_10: ['7'], ext_11: ['9'], ext_12: ['0'], ext_13: ['只读'] } };
    design.reset(source, true);
    expect(design.shown('ext_10')).toBe(false);
    expect(design.shown('ext_11')).toBe(false);
    expect(design.shown('ext_12')).toBe(true);
    expect(design.initial.value).toEqual({});
    expect(design.values.value).toEqual({ ext_12: ['0'] });
    expect(design.patch.value).toEqual({ ext_12: ['0'] });
    expect(JSON.parse(design.actionConfig()!.params.pageActions).copy).toBe(true);
    design.values.value.ext_12[0] = '新输入';
    expect(design.patch.value).toEqual({ ext_12: ['新输入'] });
    expect(source.extensions.ext_12).toEqual(['0']);
    design.reset(source, false);
    expect(design.patch.value).toEqual({});
    expect(design.initial.value).toEqual(source.extensions);
    expect(write).not.toHaveBeenCalled();
  }
);

it.each(['productItem', 'materialItem', 'materialAccessory'] as const)('%s 原档发布后保留同类型编辑，移除公司隐藏项，旧设置不能覆盖', async resource => {
  let design!: ReturnType<typeof provideDesign>;
  const app = renderer.createApp({ setup() { design = provideDesign(resource); return () => h('div'); } });
  read.mockResolvedValueOnce({ data: { revision, fields: [field('ext_a'), field('ext_b')] } });
  app.mount(node('root'));
  unmount = () => app.unmount();
  await nextTick();
  design.reset({ id: row.id, extensions: { ext_a: ['原甲'], ext_b: ['原乙'] } }, false);
  design.values.value.ext_a = ['改甲'];
  design.values.value.ext_b = ['改乙'];
  read.mockResolvedValueOnce({ data: { revision: 2, fields: [field('ext_a'), field('ext_b')], appearance: { formHidden: ['ext_b'] } } });
  invalidatePublished(resource, revision);
  expect(design.layoutStale.value).toBe(true);
  expect(design.shown('ext_a')).toBe(false);
  expect(await design.retryLayout()).toBe(true);
  expect(design.patch.value).toEqual({ ext_a: ['改甲'] });
  expect(design.initial.value).toEqual({ ext_a: ['原甲'] });
  expect(design.values.value).toEqual({ ext_a: ['改甲'] });
  await expect(design.publish({ revision: 1, fields: [], actions: [], appearance: { order: [], hidden: [], formHidden: [], buttons: [] } })).rejects.toThrow('页面设置已更新');
  expect(write).not.toHaveBeenCalled();
});

it.each(['字段', '操作', '部门', '会话', '账号', '重登'])('同授权资料回读保留动态输入和手填筛选，%s实际变化才清除', async reason => {
  const note = field('edit');
  note.field.searchable = true;
  read.mockResolvedValueOnce({ data: { revision, fields: [note] } });
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  extra.design.values.value.edit = ['手填内容'];
  extra.design.filters.value = { edit: ['手填查询'] };
  const before = extra.design.schema.value;
  user.fieldPermissionMap = new Map([['qualityWorkshop:edit', { canView: true, canEdit: true }]]);
  user.pointsList = [{ webPerms: 'system:user:query' }];
  await nextTick();
  expect(extra.design.schema.value).toBe(before);
  expect(extra.design.filters.value).toEqual({ edit: ['手填查询'] });
  expect(extra.attach({})).toEqual({ extensions: { edit: ['手填内容'] } });
  expect(extra.recordId.value).toBe(row.id);
  if (reason === '字段') user.fieldPermissionMap = new Map([['qualityWorkshop:edit', { canView: true, canEdit: false }]]);
  if (reason === '操作') user.pointsList = [];
  if (reason === '部门') user.departmentId = '11';
  if (reason === '会话') user.sessionGeneration++;
  if (reason === '账号') user.id = '52';
  if (reason === '重登') user.loginStamp = 'second';
  await nextTick();
  await nextTick();
  expect(extra.ready.value).toBe(false);
  expect(extra.recordId.value).toBeUndefined();
  expect(extra.design.values.value).toEqual({});
  expect(extra.design.filters.value).toEqual({});
  expect(extra.validate()).toBe(false);
});

it('撤权清空详情，恢复权限需重新打开', async () => {
  const extra = await setup();
  await extra.load(row.id, row.version, false, row, true);
  user.permissionsReady = false;
  await nextTick();
  expect(extra.recordId.value).toBeUndefined();
  expect(extra.design.values.value).toEqual({});
  expect(extra.validate()).toBe(false);
  user.permissionsReady = true;
  await nextTick();
  await nextTick();
  expect(extra.ready.value).toBe(false);
  expect(extra.design.values.value).toEqual({});
  await extra.load(row.id, row.version, false, row, true);
  expect(extra.ready.value).toBe(true);
});

it('字段设置加载异常时显示提示并禁止提交', async () => {
  read.mockRejectedValueOnce(new Error('首次加载失败'));
  const extra = await setup();
  read.mockRejectedValueOnce(new Error('网络错误'));
  await extra.load(row.id, row.version, false, row, true);
  expect(extra.problem.value).toContain('加载失败');
  expect(extra.validate()).toBe(false);
});

it('原有工作簿资源保留按版本读取与独立保存能力', async () => {
  const extra = await setup('qualityPlan');
  await extra.load(row.id, row.version);
  extra.design.values.value.edit = ['新值'];
  await extra.saveOnly();
  expect(read).toHaveBeenCalledWith('/admin/pageFields/qualityPlan/page', { ids: row.id, size: 1 });
  expect(write).toHaveBeenCalledWith('/admin/pageFields/qualityPlan/values', { id: row.id, version: 0, revision: 1, values: { edit: ['新值'] } });
});

it('供方独立保存子表后保留动态字段待修改值，读取最新只读值并用新版单独提交', async () => {
  const extra = await setup('partnerSupplier');
  await extra.load(row.id, row.version);
  extra.design.values.value.edit = ['网页新值'];
  read.mockResolvedValueOnce({ data: { rows: [{
    ...row, version: 1, editable: true, extensions: { edit: ['0'], create: ['重新同步的值'] },
  }] } });
  expect(await extra.refreshVersion(row.id, 0, 1, () => true)).toBe(true);
  expect(extra.design.values.value.create).toEqual(['重新同步的值']);
  expect(extra.patch.value).toEqual({ edit: ['网页新值'] });
  await extra.saveOnly();
  expect(write).toHaveBeenCalledWith('/admin/pageFields/partnerSupplier/values', { id: row.id, version: 1, revision: 1, values: { edit: ['网页新值'] } });
});

it.each([
  ['同字段被来源修改', { extensions: { edit: ['来源新值'] } }],
  ['跨记录', { id: '500' }],
  ['版本不符', { version: 2 }],
  ['修改权丢失', { editable: false }],
] as const)('加工厂子表保存后%s，不更新动态版本也不丢输入', async (_, changes) => {
  const extra = await setup('partnerFactory');
  await extra.load(row.id, row.version);
  extra.design.values.value.edit = [];
  read.mockResolvedValueOnce({ data: { rows: [{ ...row, version: 1, editable: true, ...changes }] } });
  expect(await extra.refreshVersion(row.id, 0, 1, () => true)).toBe(false);
  expect(extra.design.initial.value.edit).toEqual(['0']);
  expect(extra.patch.value).toEqual({ edit: [] });
  expect(extra.dirty.value).toBe(true);
});

it('回读中切换目标，迟到的动态字段无法更新新记录', async () => {
  const extra = await setup('partnerSupplier');
  await extra.load(row.id, row.version);
  let finish!: (v: unknown) => void;
  read.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const pending = extra.refreshVersion(row.id, 0, 1, () => true);
  await extra.load();
  finish({ data: { rows: [{ ...row, version: 1, editable: true }] } });
  expect(await pending).toBe(false);
  expect(extra.recordId.value).toBeUndefined();
  expect(extra.design.initial.value).toEqual({});
});

it('字段定义未到时快速切换档案，最后一次打开要等自己的记录加载完成', async () => {
  let resolveSchema!: (value: unknown) => void;
  let resolveEntry!: (value: unknown) => void;
  const schema = new Promise((resolve) => (resolveSchema = resolve));
  const entry = new Promise((resolve) => (resolveEntry = resolve));
  read.mockImplementation((url: string) => (url.endsWith('/extensions') ? schema : entry));
  const extra = await setup('productBrand');
  const first = extra.load('1', 3);
  let done = false;
  const second = extra.load(row.id, row.version).then(() => (done = true));
  resolveSchema({ data: { revision, fields: [field('edit')] } });
  await first;
  await nextTick();
  expect(done).toBe(false);
  expect(extra.ready.value).toBe(false);
  expect(read.mock.calls.filter(([url]) => url.endsWith('/page'))).toEqual([
    ['/admin/pageFields/productBrand/page', { ids: row.id, size: 1 }],
  ]);
  resolveEntry({ data: { rows: [{ ...row, editable: true }] } });
  await second;
  expect(extra.ready.value).toBe(true);
  expect(extra.dirty.value).toBe(false);
  expect(extra.problem.value).toBe('');
  expect(extra.recordId.value).toBe(row.id);
});

it('工作簿撤权后不自动重读旧记录，也不接受撤权前发出的迟到响应', async () => {
  const extra = await setup('productBrand');
  let resolveEntry!: (value: unknown) => void;
  read.mockReturnValueOnce(new Promise((resolve) => (resolveEntry = resolve)));
  const opening = extra.load(row.id, row.version);
  user.permissionsReady = false;
  await nextTick();
  user.permissionsReady = true;
  await nextTick();
  resolveEntry({ data: { rows: [{ ...row, editable: true }] } });
  await opening;
  await nextTick();
  expect(read.mock.calls.filter(([url]) => url.endsWith('/page'))).toHaveLength(1);
  expect(extra.recordId.value).toBeUndefined();
  expect(extra.design.values.value).toEqual({});
  expect(extra.ready.value).toBe(false);
  expect(extra.problem.value).toContain('权限');
  await extra.load(row.id, row.version);
  expect(extra.ready.value).toBe(true);
  expect(extra.problem.value).toBe('');
});

it('首次加载定义期间撤权，旧定义返回时不能误判为无扩展字段的正常详情', async () => {
  let resolveSchema!: (value: unknown) => void;
  const schema = new Promise((resolve) => (resolveSchema = resolve));
  read.mockReturnValue(schema);
  const extra = await setup('productBrand');
  const opening = extra.load(row.id, row.version);
  user.permissionsReady = false;
  await nextTick();
  resolveSchema({ data: { revision, fields: [field('edit')] } });
  await opening;
  expect(extra.problem.value).toContain('权限');
  expect(extra.validate()).toBe(false);
  expect(extra.recordId.value).toBeUndefined();
});

it('卸载时遗留的空响应不再给已关闭的详情回写警告', async () => {
  const extra = await setup('productBrand');
  let finish!: (value: unknown) => void;
  read.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const opening = extra.load(row.id, row.version);
  unmount();
  unmount = vi.fn();
  finish({ data: { rows: [] } });
  await opening;
  expect(extra.ready.value).toBe(false);
  expect(extra.problem.value).toBe('');
});

it.each([
  { rows: [], reason: '查看权限' },
  { rows: [{ ...row, id: '2' }], reason: '记录不符' },
  { rows: [{ ...row, version: 1 }], reason: '版本' },
  { rows: [{ ...row, version: null }], reason: '版本' },
])('工作簿异常响应提示 $reason 并阻止保存', async ({ rows, reason }) => {
  const extra = await setup('productBrand');
  read.mockResolvedValueOnce({ data: { rows } });
  await extra.load(row.id, row.version);
  expect(extra.problem.value).toContain(reason);
  expect(extra.ready.value).toBe(false);
  expect(extra.dirty.value).toBe(false);
  expect(extra.validate()).toBe(false);
  await expect(extra.saveOnly()).rejects.toThrow();
  expect(write).not.toHaveBeenCalled();
});
