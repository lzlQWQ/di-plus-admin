import { describe, expect, it, vi } from 'vitest';
import {
  canToggle,
  childSources,
  example,
  hasRecipient,
  hookPayload,
  isLocalChange,
  operationChoices,
  sampleId,
  template,
  type HookDraft,
  type Source,
} from './hooks';
vi.mock('/@/lib/axios', () => ({}));
const fields: Source[] = [
  { path: 'records', type: 'ARRAY', label: '主记录' },
  { path: 'id', type: 'String', label: '主键' },
  { path: 'sizes', type: 'ARRAY', label: '款码' },
  { path: 'sizes.name', type: 'String', label: '尺码' },
  { path: 'sizes.rowExtensions.ext_2', type: 'NUMBER', label: '数值' },
];
describe('Webhook 映射示例', () => {
  it('主记录数组不能递归，明细字段只能在所属数组内选', () => {
    expect(childSources(fields, '', 0).map((s) => s.path)).toEqual(['records', 'id', 'sizes']);
    expect(childSources(fields, '', 1).map((s) => s.path)).toEqual(['id', 'sizes']);
    expect(childSources(fields, 'sizes', 2).map((s) => s.path)).toEqual(['sizes.name', 'sizes.rowExtensions.ext_2']);
  });
  it('单条和多选保留主子层次、请求 ID 和字符串主键', () => {
    const config = template(fields, 'sizes');
    expect(example(config, fields, 0, false)).toEqual({ requestId: sampleId, records: [{ id: '10001', sizes: [{ name: 'S' }, { name: 'M' }] }] });
    expect(example(config, fields, 0, true).records).toHaveLength(2);
  });
});

describe('Webhook 业务动作订阅', () => {
  const resource = 'operation.' + 'a'.repeat(48);
  const op = { resource, key: 'POST /openapi/srm/example', group: '供应商', title: '新建申请', bind: true };
  const draft: HookDraft = { resource, name: '联动', category: '供应商', address: '', headers: [], mapping: template(fields), allowOpen: false };
  const local = {
    ...op,
    resource: resource + '.local',
    key: 'externalRecord.localEdited.productItem',
    recipients: [{ label: '甲应用', value: 'sourceA' }],
  };
  it('本地更正仅在新建时提交明确选中的原应用，固定正文且与主动通知开关互斥', () => {
    const form = { ...draft, resource: local.resource, sourceAppId: 'sourceA', allowOpen: true };
    const data = hookPayload(form, undefined, 0, () => true, local);
    expect(data).toMatchObject({ mapping: [], sourceAppId: 'sourceA' });
    expect(data).not.toHaveProperty('allowOpen');
    expect(hookPayload({ ...form, sourceAppId: 'sourceB' }, form, 8, () => true, local)).toEqual({ resource: local.resource, version: 8 });
    expect(hookPayload(form, undefined, 0, (key) => key !== 'mapping', local)).not.toHaveProperty('sourceAppId');
  });
  it('应用为空、权限不足、跨动作或未在回查授权中时不自动选择或提交来源', () => {
    expect(isLocalChange(op)).toBe(false);
    expect(isLocalChange(local)).toBe(true);
    expect(hasRecipient(local, undefined)).toBe(false);
    expect(hasRecipient(local, 'sourceB')).toBe(false);
    expect(hasRecipient({ ...local, bind: false }, 'sourceA')).toBe(false);
    expect(hasRecipient({ ...local, recipients: [] }, 'sourceA')).toBe(false);
    expect(hasRecipient(local, 'sourceA')).toBe(true);
    expect(hookPayload({ ...draft, sourceAppId: 'sourceA' }, undefined, 0, () => true, local)).not.toHaveProperty('sourceAppId');
    expect(hookPayload({ ...draft, sourceAppId: 'sourceA' }, undefined, 0, () => true, op)).not.toHaveProperty('sourceAppId');
  });
  it('动作按组和授权筛选，检索文字包含分组、标题和完整接口键', () => {
    expect(operationChoices([op, { ...op, bind: false }, { ...op, group: '款号' }], '供应商')).toEqual([
      { value: resource, label: '供应商 · 新建申请 · POST /openapi/srm/example' },
    ]);
  });
  it('已办动作只合并重复的模块名，保留不同子模块及检索路径', () => {
    const group = '外部已办记录·款号档案';
    const key = 'PUT /openapi/external-record/productItem';
    const label = (scope: string) => operationChoices([{ ...op, group, key, title: scope + ' · 更正外部已办记录' }])[0].label;
    expect(label('款号档案')).toBe(group + ' · 更正外部已办记录 · ' + key);
    expect(label('款号档案分类')).toBe(group + ' · 款号档案分类 · 更正外部已办记录 · ' + key);
  });
  it('缺少绑定权或动作不匹配时只允许停用，不限制普通按钮配置', () => {
    const row = { id: '10', version: 1, resource, disabled: true };
    expect(canToggle(row, { ...op, bind: false })).toBe(false);
    expect(canToggle(row, { ...op, resource: resource + '0' })).toBe(false);
    expect(canToggle(row)).toBe(false);
    expect(canToggle(row, op)).toBe(true);
    expect(canToggle({ ...row, disabled: false })).toBe(true);
    expect(canToggle({ ...row, resource: 'productItem' })).toBe(true);
  });
  it('动作新增固定空映射且默认关闭开放应用通知，按钮配置保留原映射', () => {
    expect(hookPayload(draft, undefined, 0, () => true)).toMatchObject({ mapping: [], allowOpen: false });
    const page = hookPayload({ ...draft, resource: 'productItem' }, undefined, 0, () => true);
    expect(page).not.toHaveProperty('allowOpen');
    expect(page.mapping).toEqual(draft.mapping);
  });
  it('未修改时不回传，关闭开放应用保留 false，对映射无修改权时不写入', () => {
    const before = { ...draft, allowOpen: true };
    expect(hookPayload(draft, draft, 3, () => true)).toEqual({ resource, version: 3 });
    expect(hookPayload(draft, before, 3, () => true)).toEqual({ resource, version: 3, allowOpen: false });
    expect(hookPayload(draft, before, 3, (k) => k !== 'mapping')).toEqual({ resource, version: 3 });
    expect(hookPayload({ ...draft, address: 'https://demo.example.test' }, draft, 3, () => true)).toMatchObject({ headers: [] });
  });
});
