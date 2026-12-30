import { getRequest, postRequest, putRequest } from '/@/lib/axios';

import { modules, type Module } from '/@/components/business/design/modules';
import { draftValue } from '/@/components/framework/record-panel/draft-value';

export const archives = (Object.keys(modules) as Module[])
  .filter((key) => modules[key].source === key && !Object.hasOwn(modules[key], 'extensionOnly'))
  .map((value) => ({ value, label: modules[value].title }));
export interface HookSection {
  value: string;
  label: string;
}
export interface HookRow {
  id: string;
  label: string;
}
export type Source = { path: string; label: string; type: string };
export type Mapping = { key: string; kind: string; path?: string; value?: string; children?: Mapping[] };
export type HookOperation = {
  resource: string;
  key: string;
  group: string;
  title: string;
  bind: boolean;
  recipients?: { value: string; label: string }[];
};
export const isOperation = (resource: string) => resource.startsWith('operation.');
export const isLocalChange = (op?: HookOperation) => !!op?.key.startsWith('externalRecord.localEdited.');
export const hasRecipient = (op: HookOperation | undefined, appId?: string) =>
  !!appId && isLocalChange(op) && !!op?.bind && !!op.recipients?.some((item) => item.value === appId);
export function operationTitle(op: HookOperation | undefined) {
  if (!op) return '业务动作不可用';
  const prefix = op.group.split('·').at(-1)?.trim() + ' · ';
  return [op.group, op.title.startsWith(prefix) ? op.title.slice(prefix.length) : op.title].join(' · ');
}
export const operationLabel = (op: HookOperation) => [operationTitle(op), op.key].join(' · ');
export function operationChoices(rows: HookOperation[], group?: string) {
  return rows.filter((op) => op.bind && (!group || group === op.group)).map((op) => ({ value: op.resource, label: operationLabel(op) }));
}
export const canToggle = (row: Hook, operation?: HookOperation) =>
  !row.disabled || !isOperation(row.resource) || (operation?.resource === row.resource && operation.bind);
export type Hook = {
  id: string;
  version: number;
  disabled: boolean;
  resource: string;
  name?: string;
  category?: string;
  origin?: string;
  headers?: string[];
  mapping?: Mapping[];
  allowOpen?: boolean;
  sourceAppId?: string;
};
export type HookDraft = {
  resource: string;
  name: string;
  category: string;
  address: string;
  headers: { key: string; value: string }[];
  mapping: Mapping[];
  allowOpen: boolean;
  sourceAppId?: string;
};
export function hookPayload(
  draft: HookDraft,
  before: HookDraft | undefined,
  version: number,
  can: (key: string) => boolean,
  selected?: HookOperation
) {
  const data: Record<string, unknown> = { resource: draft.resource, version };
  const operation = isOperation(draft.resource);
  // 来源应用只在新建本地更正订阅时明确提交。原动作、按钮、修改配置均不继承该授权。
  const local = operation && selected?.resource === draft.resource && isLocalChange(selected);
  if (local && !before && can('mapping') && hasRecipient(selected, draft.sourceAppId)) data.sourceAppId = draft.sourceAppId;
  for (const key of ['name', 'category', 'address', 'headers', 'mapping', 'allowOpen'] as const) {
    if (!can(key === 'allowOpen' ? 'mapping' : key)) continue;
    if (key === 'allowOpen' && (!operation || local)) continue;
    if (key === 'mapping' && operation) {
      if (!before) data.mapping = [];
      continue;
    }
    // 地址变更时必须明确移除或重填请求头，不能把旧值转给新地址。
    if (!before || (key === 'headers' && draft.address.trim()) || draftValue(before[key]) !== draftValue(draft[key])) data[key] = draft[key];
  }
  return data;
}
export type Options = { items: Hook[]; sources: Source[]; view: string[]; add: string[]; edit: string[] };
export type Delivery = {
  requestId: string;
  time: string;
  count: number;
  name: string;
  category: string;
  resource: string;
  button: string;
  result: string;
};
const base = '/admin/system/webhooks';
export const hooksApi = {
  operations: async (configured = false): Promise<HookOperation[]> =>
    (await getRequest(base + '/operations', configured ? { configured: true } : {})).data,
  sections: async (resource: Module): Promise<HookSection[]> =>
    (await getRequest('/admin/pageFields/' + resource + '/webhook-sections')).data,
  rows: async (resource: Module, id: string, section: string): Promise<HookRow[]> =>
    (await getRequest('/admin/pageFields/' + resource + '/' + encodeURIComponent(id) + '/webhook-rows', { section })).data,
  list: async (resource?: string): Promise<Options> => (await getRequest(base, { resource })).data,
  detail: async (id: string): Promise<Hook> => (await getRequest(base + '/' + id)).data,
  save: async (id: string | undefined, input: object) =>
    id ? (await putRequest(base + '/' + id, input), id) : ((await postRequest(base, input)).data as string),
  status: (item: Hook) => putRequest(base + '/' + item.id + '/status', { disabled: !item.disabled, version: item.version }),
  logs: async (resource?: string, id?: string): Promise<Delivery[]> => (await getRequest(base + '/logs', { resource, id })).data,
};
export const sampleId = 'ff3ab671-41af-4833-81c0-5a801c9c3332';
export function template(sources: Source[], group?: string): Mapping[] {
  const has = (path: string) => sources.some((s) => s.path === path);
  const children: Mapping[] = ['id', 'code', 'name', 'orderNo', 'number'].filter(has).map((key) => ({ key, path: key, kind: 'RAW' }));
  if (group && has(group)) {
    const rows = sources.filter(
      (s) => s.path.startsWith(group + '.') && s.path.split('.').length === 2 && !['ARRAY', 'IMAGE', 'IMAGES'].includes(s.type)
    );
    const common = rows.filter((s) => ['code', 'name', 'id', 'sortOrder', 'unitId', 'unitQty', 'purchaseQty', 'quantity', 'po', 'itemId'].includes(s.path.split('.')[1]));
    children.push({
      key: group,
      path: group,
      kind: 'ARRAY',
      children: (common.length ? common : rows.slice(0, 4))
        .map((s) => ({ key: s.path.split('.')[1], path: s.path, kind: 'RAW' })),
    });
  }
  return [
    { key: 'requestId', kind: 'REQUEST_ID' },
    { key: 'records', kind: 'ARRAY', path: 'records', children },
  ];
}
export function example(nodes: Mapping[], sources: Source[], index = 0, batch = true): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);
  for (const n of nodes) {
    const source = sources.find((s) => s.path === n.path);
    const key = n.path?.split('.').at(-1);
    const values: Record<string, unknown> = {
      REQUEST_ID: sampleId,
      ACTION: 'update',
      TIME: 1798200000000,
      CONST: n.value ?? '',
      URL: 'https://files.example.com/demo.png',
      BASE64: 'iVBORw0KGgoAAAANSUhEUg…',
    };
    let value: unknown = values[n.kind];
    if (n.kind === 'OBJECT') value = example(n.children ?? [], sources, index);
    if (n.kind === 'ARRAY') value = (n.path === 'records' && !batch ? [0] : [0, 1]).map((i) => example(n.children ?? [], sources, i, batch));
    if (n.kind === 'RAW' || n.kind === 'DISPLAY') {
      const display = n.kind === 'DISPLAY';
      const samples: Record<string, unknown> = {
        id: String(10001 + index),
        code: 'KH-00' + (index + 1),
        name: '示例夹克',
        disabledFlag: display ? '启用' : false,
      };
      const type = source?.type;
      value =
        samples[key ?? ''] ??
        (/Id$/.test(key ?? '') || type === 'SINGLE'
          ? display
            ? key === 'seasonId'
              ? '春季'
              : key === 'unitId'
              ? '件'
              : '示例选项'
            : '10001'
          : type === 'MULTI'
          ? display
            ? '蓝、白'
            : ['10001', '10002']
          : type === 'Integer'
          ? 12
          : type === 'BigDecimal'
          ? 12.5
          : type === 'NUMBER'
          ? '12.5'
          : type === 'Boolean'
          ? display
            ? '是'
            : true
          : type === 'DATE'
          ? '2026-12-25'
          : source?.label ?? '示例值');
      if (n.path === 'sizes.name' || n.path === 'sizes.code') value = index ? 'M' : 'S';
      if (n.path === 'colors.name') value = index ? '浅灰' : '藏青';
    }
    if (source?.type === 'IMAGES') value = [value];
    result[n.key || '待命名'] = value;
  }
  return result;
}
export function childSources(sources: Source[], prefix: string, depth: number) {
  const arrays = sources.filter((s) => s.type === 'ARRAY' && s.path !== 'records').sort((a, b) => b.path.length - a.path.length);
  return sources.filter((s) => (s.path !== 'records' || !depth) && (arrays.find((a) => s.path.startsWith(a.path + '.'))?.path ?? '') === prefix);
}
