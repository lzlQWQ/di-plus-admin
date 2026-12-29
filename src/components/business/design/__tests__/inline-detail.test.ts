import { h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { node, renderer } from '/@/test-utils/renderer';
import { useInlineFields } from '/@/components/business/design/inline';
import type { Module } from '/@/components/business/design/modules';
import type { Visible } from '/@/components/business/design/page-design';

const { read, write, warning } = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), warning: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: read, putRequest: write }));
vi.mock('ant-design-vue', () => ({ message: { warning } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));

const user = reactive({ permissionsReady: true, permissionVersion: '1', hasPermission: () => true, canViewField: () => true });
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
  revision = 1;
  user.permissionsReady = true;
  read.mockImplementation(async (url: string) => {
    if (url.endsWith('/extensions')) return { data: { revision, fields: ['edit', 'create', 'hidden'].map(field), appearance: { formHidden: ['hidden'] } } };
    return { data: { rows: [{ ...row, editable: true }] } };
  });
});
afterEach(() => unmount());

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
  await extra.load('2', 1, false, { id: '2', version: 1 }, true);
  expect(extra.design.values.value).toEqual({});
  expect(extra.validate()).toBe(true);
  expect(read.mock.calls.every(([url]) => url.endsWith('/extensions'))).toBe(true);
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
