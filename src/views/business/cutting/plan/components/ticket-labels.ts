import type { Id } from '/@/types/id';
import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
import type { Bundle, CuttingPlan } from '/@/api/business/cutting/plan/plan-model';
import { access, cardAccess, states } from '/@/constants/business/cutting/plan/plan-const';
import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { useUserStore } from '/@/store/modules/system/user';

type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;
type Ticket = Bundle & { ticketNo: string; ticketStatus: 'READY' | 'SCANNED'; ticketQty: number };
export type Label = { code: string; order: string; item: string; quantity: string };
export type Preview = { id: Id; label: Label };
const batchSize = 100;
const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807');

export function canPrintTickets(user: Access) {
  const { can, view } = access(user);
  return can('print') && canQueryItem(user) && user.hasPermission('mps:order:query') && user.hasPermission('order:productionorder:query') &&
    [...cardAccess, 'status', 'mpsLineId', 'mpsNumber'].every(view) &&
    ['number', 'status', 'productionId', 'lines', 'productionLineId', 'quantity'].every(key => user.canViewField('mpsOrder', key)) &&
    ['orderNo', 'status', 'adjustmentStatus', 'lines'].every(key => user.canViewField('productionOrder', key)) &&
    ['itemId', 'quantity'].every(key => user.canViewField('productionOrderLine', key)) &&
    user.canViewField('productItem', 'code');
}

// 与制单明细查看规则一致。打印只使用服务端返回的当前授权值，不拿计划的旧快照补字段。
export function viewTicketLabel(user: Access, key: string) {
  if (!access(user).view(key)) return false;
  if (!['itemCode', 'color', 'sizeName'].includes(key)) return true;
  return user.canViewField('productionOrderLine', key) &&
    user.canViewField('productItem', key === 'itemCode' ? 'code' : key === 'color' ? 'colors' : 'sizes');
}

export function printable(row: Bundle): row is Ticket {
  return validId(row.id) && (row.ticketStatus === 'READY' || row.ticketStatus === 'SCANNED') &&
    typeof row.ticketNo === 'string' && row.ticketNo.length > 0 && row.ticketNo.length <= 18 &&
    row.ticketNo.trim() === row.ticketNo && Number.isSafeInteger(row.ticketQty) && (row.ticketQty ?? 0) > 0;
}

function label(plan: CuttingPlan, row: Ticket, view: (key: string) => boolean): Label {
  const display = (key: string, text?: string) => view(key) && text || '';
  const order = [display('mpsNumber', plan.mpsNumber), display('number', plan.number)].filter(Boolean).join(' · ');
  const item = [display('itemCode', plan.itemCode), display('color', plan.color), display('sizeName', plan.sizeName)].filter(Boolean).join(' · ');
  const sequence = view('seq') && row.seq != null ? '第 ' + row.seq + ' 扎 · ' : '';
  return { code: row.ticketNo, order, item, quantity: sequence + row.ticketQty + ' 件 · ' + states[row.ticketStatus] };
}

/** 每次预览和打开系统打印窗口前重新校验整批。主键、版本、原票号及数量必须完全一致。 */
export async function ticketPreview(user: Access, plan: CuttingPlan, ids: Id[], current: () => boolean): Promise<Preview[]> {
  const allowed = () => current() && canPrintTickets(user);
  if (!allowed() || !validId(plan.id) || plan.status !== 'APPROVED' || !Number.isSafeInteger(plan.version) || plan.version < 0 ||
    !ids.length || new Set(ids).size !== ids.length) return [];
  const stored = new Map(plan.tickets?.map(row => [row.id, row]));
  if (stored.size !== plan.tickets?.length || !ids.every(id => {
    const row = stored.get(id);
    return row && printable(row);
  })) return [];
  const view = (key: string) => viewTicketLabel(user, key);
  const labels: Preview[] = [];
  const codes = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    if (!allowed()) return [];
    const keys = ids.slice(offset, offset + batchSize);
    const { data } = await cuttingApi.labels(plan.id, plan.version, keys);
    if (!allowed() || data?.id !== plan.id || data.version !== plan.version || data.status !== 'APPROVED' ||
      !data.mpsNumber || data.tickets?.length !== keys.length) return [];
    for (const [index, row] of data.tickets.entries()) {
      const before = stored.get(keys[index]);
      if (!before || !printable(row) || row.id !== before.id || row.ticketNo !== before.ticketNo || row.ticketQty !== before.ticketQty ||
        row.ticketStatus !== before.ticketStatus || codes.has(row.ticketNo)) return [];
      codes.add(row.ticketNo);
      labels.push({ id: row.id, label: label(data, row, view) });
    }
  }
  return labels;
}
