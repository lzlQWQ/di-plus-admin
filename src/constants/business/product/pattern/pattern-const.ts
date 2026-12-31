import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { PatternResource, Group, PatternData, PatternVO, Line } from '/@/api/business/product/pattern/pattern-model';
import type { useUserStore } from '/@/store/modules/system/user';

export const labels: Record<string, string> = {
  name: '名称',
  category: '分类',
  remark: '说明',
  number: '单号',
  itemId: '关联款号',
  patternCode: '版号',
  revision: '版次',
  shape: '版型',
  paperId: '样板文件',
  sizes: '部位尺码比例',
  actions: '工艺动作',
  approved: '审核状态',
  ieApproved: '工时审核状态',
  bankId: '来源工艺库',
  totalSeconds: '标准工时（秒）',
  totalPrice: '工价合计',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
  partName: '部位',
  sizeName: '尺码',
  measurement: '尺寸（厘米）',
  ratio: '版型比例',
  sequence: '工序序号',
  node: '工艺节点',
  nodeApproved: '节点组审核',
  operation: '工序说明',
  motion: '动作',
  frequency: '动作频次',
  seconds: '单次秒数',
  rate: '基准费率',
  rateUnit: '费率单位',
  standardSeconds: '标准秒数',
  price: '动作工价',
};
export const commands = {
  approve: '审核',
  unapprove: '撤审',
  approveIe: '审核工时',
  unapproveIe: '撤审工时',
  applyBank: '引用工艺库',
  copy: '复制换版',
};
export const columns = {
  actions: ['sequence', 'node', 'operation', 'motion', 'frequency', 'seconds', 'rate', 'rateUnit', 'standardSeconds', 'price'],
  sizes: ['partName', 'sizeName', 'measurement', 'ratio'],
} as const;
export const decimals = ['measurement', 'ratio', 'frequency', 'seconds', 'rate'];
export const units = [
  { value: 'SECOND', desc: '元 / 秒' },
  { value: 'MINUTE', desc: '元 / 分钟' },
  { value: 'HOUR', desc: '元 / 小时' },
];
export const main = ['name', 'category', 'itemId', 'patternCode', 'revision', 'shape', 'paperId', 'remark'] as const;
export const groups: Group[] = ['actions', 'sizes'];
export const computedKeys = ['standardSeconds', 'price'];

export function nodeGroups(lines: Line[]) {
  const result = new Map<string, { value: string; node: string; approved: boolean; count: number }>();
  for (const row of lines) {
    if (!row.id || !row.node || row.nodeApproved == null) continue;
    const group = result.get(row.node);
    if (group) group.count++;
    else result.set(row.node, { value: row.id, node: row.node, approved: row.nodeApproved, count: 1 });
  }
  return Array.from(result.values(), (g) => ({ ...g, label: g.node + ' · ' + g.count + ' 行 · ' + (g.approved ? '已审' : '待审') }));
}
export const audit = ['number', 'approved', 'ieApproved', 'bankId', 'totalSeconds', 'totalPrice', 'createBy', 'createTime', 'updateBy', 'updateTime'];
type PatternUser = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;
export function access(resource: PatternResource, user: PatternUser) {
  const prefix = resource === 'productPattern' ? 'product:pattern:' : 'product:craftBank:';
  const can = (action: string) => user.permissionsReady && user.hasPermission(prefix + 'query') && user.hasPermission(prefix + action);
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, key) &&
    (key !== 'nodeApproved' || ['actions', 'node'].every((field) => user.canViewField(resource, field))) &&
    (!['totalSeconds', 'totalPrice'].includes(key) || ['actions', 'seconds', 'frequency'].every((field) => user.canViewField(resource, field))) &&
    (key !== 'totalPrice' || ['rate', 'rateUnit'].every((field) => user.canViewField(resource, field))) &&
    (key !== 'itemId' || (canQueryItem(user) && user.canViewField('productItem', 'code'))) &&
    (key !== 'bankId' || (user.hasPermission('product:craftBank:query') && user.canViewField('productCraftBank', 'name')));
  const write = (key: string, add: boolean) =>
    can(add ? 'add' : 'update') && view(key) && user.canEditField(add ? resource + 'Create' : resource, key);
  return { prefix, can, view, write };
}
export function display(row: PatternData, key: string) {
  if (key === 'itemId') return row.itemCode;
  if (key === 'bankId') return row.bankName;
  if (key === 'createBy' || key === 'updateBy') return Reflect.get(row, key + 'Name') || '—';
  const value = Reflect.get(row, key);
  if (typeof value === 'boolean') return value ? '已审' : '未审';
  if (key.endsWith('Time')) return value?.replace('T', ' ');
  return value ?? '—';
}
export function changes(
  draft: PatternData,
  old: PatternVO | undefined,
  writable: (k: string) => boolean,
  patch: (group: string, current: Line, before: Line | undefined, output: object) => boolean
) {
  const result: Record<string, unknown> = {};
  for (const key of main) if (writable(key) && (draft[key] ?? null) !== (old?.[key] ?? null)) result[key] = draft[key] ?? null;
  for (const group of groups) {
    if (!writable(group)) continue;
    const previous = old?.[group] ?? [];
    let changed = previous.length !== (draft[group]?.length ?? 0);
    const submitted = (draft[group] ?? []).map((row, index) => {
      const before = row.id ? previous.find((r) => r.id === row.id) : undefined;
      const output: Record<string, unknown> = row.id ? { id: row.id } : {};
      if (!before || row.id !== previous[index]?.id) changed = true;
      for (const key of columns[group]) {
        if (computedKeys.includes(key) || !writable(key)) continue;
        if ((row[key] ?? null) !== (before?.[key] ?? null)) {
          output[key] = row[key] ?? null;
          changed = true;
        }
      }
      if (patch(group, row, before, output)) changed = true;
      return output;
    });
    if (changed) result[group] = submitted;
  }
  return result;
}
export function uncertain(error: unknown) {
  const e = error as { data?: { code?: number }; response?: { status?: number } };
  return e?.data?.code === 30004 || e?.data?.code === 30038 || (e?.data?.code == null && e?.response?.status !== 403);
}
