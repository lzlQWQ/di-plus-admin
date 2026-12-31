import type { Id } from '/@/types/id';
import type { Draft, Kind, Lot, Operation, ReturnBody, SampleRecord } from '/@/api/business/mps/sample/sample-model';
import { canQueryItem } from '/@/api/business/product/item/item-stage';
import { titles } from '/@/constants/business/mps/sample/sample-const';
import { useUserStore } from '/@/store/modules/system/user';

export const resource = 'mpsSample';
export const validId = (id: unknown): id is Id =>
  typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && (id.length < 19 || id <= '9223372036854775807');
export const versioned = (row: SampleRecord) => validId(row.id) && Number.isSafeInteger(row.version) && row.version >= 0;
export const validQuantity = (quantity?: string | null): quantity is string =>
  typeof quantity === 'string' && /^[1-9]\d{0,11}$/.test(quantity);
export const integerText = (value?: string) => value?.replace(/\.0+$/, '');
// 库存可用量保留原有小数精度，借还只能用整件。比较前仅取非负可用量的整数部分。
export const availableUnits = (value: string) => /^\d+(?:\.\d+)?$/.test(value) ? value.split('.')[0].replace(/^0+(?=\d)/, '') : '';
export const above = (input: string, maximum: string) =>
  input.length > maximum.length || (input.length === maximum.length && input > maximum);
export const uncertain = (error: unknown) => {
  const e = error as { data?: { code?: number }; response?: { status?: number } };
  const code = e?.data?.code;
  return code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403);
};
export const draftKeys = ['date', 'employeeId', 'purpose', 'inspection', 'warehouseId', 'lotId', 'quantity', 'remark'] as const;
const loanRequired = ['date', 'employeeId', 'purpose', 'warehouseId', 'lotId', 'quantity'];
const returnsRequired = ['date', 'employeeId', 'quantity', 'sourceId'];
const lotRequired = ['lotId', 'mpsLineId', 'styleId', 'skuId', 'color', 'size'];
const returnFields = new Set(['date', 'employeeId', 'quantity', 'remark']);

export function useSampleAccess() {
  const user = useUserStore();
  const permission = (key: string) => user.permissionsReady && user.hasPermission(key);
  const can = (key: string) => permission('mps:sample:' + key);
  const view = (key: string) => {
    if (!can('query') || !user.canViewField(resource, key)) return false;
    if (key === 'employeeId') return user.canViewField('systemUser', 'realName');
    if (key === 'returnedQuantity') return user.canViewField(resource, 'kind');
    if (key === 'remainingQuantity') return ['kind', 'quantity', 'returnedQuantity'].every(field => user.canViewField(resource, field));
    if (key === 'inspection') return user.canViewField(resource, 'purpose');
    return true;
  };
  const employee = () => view('employeeId') && permission('system:user:query');
  const warehouse = () => view('warehouseId') && permission('stock:otherout:query') && permission('basic:warehouse:query');
  const canBrowse = () => warehouse() && view('quantity') && lotRequired.every(view) && permission('stock:finished:query') &&
    permission('mps:order:query') && permission('order:productionorder:query') && canQueryItem(user);
  const write = (key: string, creating: boolean) => view(key) && can(creating ? 'add' : 'update') &&
    user.canEditField(resource + (creating ? 'Create' : ''), key) &&
    (key !== 'employeeId' || employee()) && (key !== 'warehouseId' || warehouse()) && (key !== 'lotId' || canBrowse());
  const editable = (row: SampleRecord) => versioned(row) && can('update') && view('status') && view('kind') &&
    row.status === 'DRAFT' && (row.kind === 'LOAN' || row.kind === 'RETURN');
  const canEdit = (key: string, row?: SampleRecord, returning = false) =>
    (!row || editable(row)) && write(key, !row) &&
    (!(row?.kind === 'RETURN' || returning) || returnFields.has(key)) &&
    (key !== 'warehouseId' || write('lotId', !row));
  function newIssue(returning = false) {
    if (!can('query') || !can('add') || (returning && !can('return'))) return '请核对制单样衣账查询、新增和归还权限';
    const missing = (returning ? returnsRequired : loanRequired).filter((key) => !write(key, true));
    if (missing.length) return '请核对新增、查看和来源权限　' + missing.map((key) => titles[key]).join('、');
    if (returning && !view('remainingQuantity')) return '请先取得待还数量查看权';
    return '';
  }
  function stockIssue(kind: Kind, revoke = false) {
    if (!view('stockId')) return '请先取得出入库单查看权';
    if (!employee() || !canBrowse()) return '请核对经办人、生产制单、款号、仓库和成品库存查询权限';
    const side = kind === 'LOAN' ? 'otherout' : 'otherin';
    const keys = revoke ? ['query', 'reverse', 'void'] : ['query', 'add', 'approve', 'post'];
    if (!keys.every((key) => permission('stock:' + side + ':' + key))) {
      return '请核对其他' + (kind === 'LOAN' ? '出库' : '入库') + '单的' + (revoke ? '查询、冲销和作废' : '查询、新增、审核和过账') + '权限';
    }
    return '';
  }
  function autoIssue() {
    if (!can('approve')) return '缺少样衣单审核权限';
    return stockIssue('RETURN');
  }
  function actionIssue(op: Operation, rows: SampleRecord[]) {
    if (!can('query') || !can(op)) return '当前没有操作权限';
    if (!view('kind') || !view('status')) return '请核对单据类型和状态的查看权限';
    if (!rows.length || rows.length > 5) return '一次请选择 1 至 5 张样衣单';
    if (!rows.every(versioned) || new Set(rows.map((row) => row.id)).size !== rows.length) return '单据重复或版本缺失，请刷新后重新选择';
    if (op === 'return' && newIssue(true)) return newIssue(true);
    for (const row of rows) {
      if (row.kind !== 'LOAN' && row.kind !== 'RETURN') return '请先核对单据类型';
      if (row.kind === 'RETURN' && !view('sourceId')) return '请先取得原借出单查看权';
      if (op === 'return') {
        if (row.kind !== 'LOAN' || row.status !== 'APPROVED' || !validQuantity(integerText(row.remainingQuantity))) {
          return '请选择已审核且仍有待还数量的借出单';
        }
      } else {
        const revoke = op === 'revoke';
        if (row.status !== (revoke ? 'APPROVED' : 'DRAFT')) return revoke ? '请选择已审核的样衣单' : '请选择草稿';
        if (op !== 'delete') {
          if (!view('quantity')) return '请核对数量查看权';
          if (revoke && row.kind === 'LOAN' && view('returnedQuantity') && validQuantity(integerText(row.returnedQuantity))) {
            return '请先反审核关联的归还单，再删除归还草稿';
          }
          const issue = stockIssue(row.kind, revoke);
          if (issue) return issue;
        }
      }
    }
    return '';
  }
  return { can, view, write, editable, canEdit, newIssue, actionIssue, autoIssue, canBrowse };
}

export function lotIssue(lot: Lot, view: (key: string) => boolean) {
  const qty = availableUnits(lot.available);
  if (!validId(lot.value) || !validId(lot.mpsLineId) || !validId(lot.styleId) || !validId(lot.skuId) ||
    !qty || !/^[1-9]\d*$/.test(qty) || !lotRequired.every(view) || !view('quantity') ||
    (lot.binId && !view('binId')) || (lot.po && !view('po'))) return '批次缺少必要资料、查看权或可用数量，请重新选择';
  return '';
}

export function draftOf(row: SampleRecord, view: (key: string) => boolean): Draft {
  const draft: Draft = {};
  for (const key of draftKeys) {
    if (!view(key) || (key === 'inspection' && row.purpose !== 'INSPECTION')) continue;
    const value = key === 'quantity' ? integerText(row[key]) : row[key];
    if (value != null) Object.assign(draft, { [key]: value });
  }
  return draft;
}

export function changes(draft: Draft, old: Draft, write: (key: string) => boolean) {
  const patch: Record<string, unknown> = {};
  for (const key of draftKeys) {
    if (!write(key)) continue;
    if (key === 'inspection' && draft.purpose !== 'INSPECTION') {
      if (old.inspection) patch.inspection = null;
      continue;
    }
    const current = draft[key]?.trim() || '';
    if (current !== (old[key]?.trim() || '')) patch[key] = key === 'inspection' && !current ? null : current;
  }
  return patch;
}

export function buildReturn(
  rows: SampleRecord[], draft: Draft, quantities: Record<Id, string | null | undefined>,
  allowRemark: boolean, autoApprove: boolean
): ReturnBody | string {
  if (!draft.date || !validId(draft.employeeId)) return '请填写归还日期并选择经办人';
  const body: ReturnBody = { records: [], date: draft.date, employeeId: draft.employeeId };
  if (autoApprove) body.autoApprove = true;
  if (allowRemark && draft.remark?.trim()) body.remark = draft.remark.trim();
  for (const [index, row] of rows.entries()) {
    const maximum = integerText(row.remainingQuantity);
    const qty = quantities[row.id];
    if (!validQuantity(maximum) || (qty != null && qty !== '' && (!validQuantity(qty) || above(qty, maximum)))) {
      return '第 ' + (index + 1) + ' 张单的归还数量须为正整数且不能超过待还数量';
    }
    const { id, version } = row;
    body.records.push(qty ? { id, version, quantity: qty } : { id, version });
  }
  return body;
}
