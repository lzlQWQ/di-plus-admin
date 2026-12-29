import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { FieldPermissionCatalogItem } from './permission-model';

export type AppRow = {
  id: string;
  version: number;
  name?: string;
  account?: string;
  appId?: string;
  enabled?: boolean;
  keyTime?: string;
  level?: string;
  [key: string]: unknown;
};
export type Endpoint = { key: string; group: string; title: string; permissions: string[]; any: boolean };
export type EndpointGroup = { name: string; category: string; count: number };
export type RouteFilter = { keyword: string; verb?: string };
export type OperationDoc = {
  description: string;
  deprecated?: boolean;
  parameters: { name: string; in: string; required: boolean; description?: string; schema: DocSchema }[];
  requestBody?: { content: Record<string, { schema: DocSchema }> };
  responses: Record<string, { description: string; content: Record<string, { schema?: DocSchema; example?: unknown }> }>;
  'x-request-example': unknown;
  'x-response-example': unknown;
};
export type DocSchema = {
  type?: string;
  $ref?: string;
  description?: string;
  format?: string;
  items?: DocSchema;
  properties?: Record<string, DocSchema>;
  required?: string[];
  enum?: unknown[];
};
export type EndpointDoc = { paths: Record<string, Record<string, OperationDoc>>; components: { schemas: Record<string, DocSchema> } };
export type RouteFields = { route: string; resourceCode: string; view: string[]; edit: string[] };
export type FieldResource = { resourceCode: string; resourceName: string; count: number };
export type ResourceField = Pick<FieldResource, 'resourceCode' | 'resourceName'> & FieldPermissionCatalogItem;
export type Grants = { routes?: string[]; routeFields?: RouteFields[]; delegates?: string[]; people?: { value: string; label: string }[] };
const result = <T>(promise: unknown) => promise as Promise<ResponseModel<T>>;
export const platform = {
  list: () => result<AppRow[]>(getRequest('/admin/open-platform/apps')),
  create: (data: object) => result<string>(postRequest('/admin/open-platform/apps', data)),
  update: (id: string, data: object) => result<void>(putRequest(`/admin/open-platform/apps/${id}`, data)),
  grants: (id: string) => result<Grants>(getRequest(`/admin/open-platform/apps/${id}/grants`)),
  assign: (id: string, data: object) => result<void>(putRequest(`/admin/open-platform/apps/${id}/grants`, data)),
  change: (row: AppRow, op: string) => {
    const data = { version: row.version };
    switch (op) {
      case 'issue':
        return result<string>(postRequest(`/admin/open-platform/apps/${row.id}/issue`, data));
      case 'rotate':
        return result<string>(postRequest(`/admin/open-platform/apps/${row.id}/rotate`, data));
      case 'enable':
        return result<string>(postRequest(`/admin/open-platform/apps/${row.id}/enable`, data));
      case 'disable':
        return result<string>(postRequest(`/admin/open-platform/apps/${row.id}/disable`, data));
      default:
        throw new Error('不支持的应用操作');
    }
  },
  catalog: (query: RouteFilter) => result<EndpointGroup[]>(getRequest('/admin/open-platform/catalog', query)),
  fieldResources: () => result<FieldResource[]>(getRequest('/admin/open-platform/catalog/fields')),
  resourceFields: (resourceCode: string) => result<ResourceField[]>(getRequest('/admin/open-platform/catalog/fields', { resourceCode })),
  routes: (group: string, query: RouteFilter) => result<Endpoint[]>(getRequest('/admin/open-platform/catalog/routes', { group, ...query })),
  document: (key: string) => result<EndpointDoc>(getRequest('/admin/open-platform/catalog/document', { key })),
  logs: (query: object) => result<{ list: AppRow[]; total: number }>(getRequest('/admin/open-platform/calls', query)),
};
export const appLabels: Record<string, string> = {
  appId: '应用 ID',
  name: '应用名称',
  account: '专用账号',
  enabled: '启用状态',
  rpm: '每分钟限额',
  successDays: '成功保留天数',
  failureDays: '失败保留天数',
  level: '授权级别',
  routes: '接口清单',
  routeFields: '接口字段范围',
  delegates: '可代办人员',
  keyTime: '密钥签发时间',
  created: '创建时间',
  updated: '修改时间',
};
export const logLabels: Record<string, string> = {
  appId: '应用 ID',
  requestId: '请求 ID',
  route: '接口',
  actor: '执行人',
  delegated: '代办标记',
  code: '结果代码',
  status: 'HTTP 状态',
  duration: '耗时',
  success: '调用成功',
  created: '调用时间',
};
export const actions: Record<string, string> = {
  query: '查看应用',
  add: '新建应用',
  update: '修改配置',
  issue: '签发密钥',
  rotate: '轮换密钥',
  disable: '停用应用',
  enable: '启用应用',
  grant: '配置接口授权',
  logs: '查看调用日志',
  catalog: '查看接口文档',
};
export function visibleRoutes(catalog: Endpoint[], text: string, group?: string, method?: string) {
  const q = text.trim().toLowerCase();
  return catalog.filter(
    (r) =>
      (!group || r.group === group) &&
      (!method || r.key.startsWith(method + ' ')) &&
      [r.key, r.group, r.title, ...r.permissions].join(' ').toLowerCase().includes(q)
  );
}
export function applyVisible(selected: string[], rows: Endpoint[], enable: boolean) {
  const result = new Set(selected);
  for (const row of rows)
    if (enable) result.add(row.key);
    else result.delete(row.key);
  return [...result].sort();
}
