import type { Id } from '/@/types/id';
import type { Order } from '/@/api/business/order/order-api';
import type { PricingDecision, PricingSelection, PricingSource } from '/@/api/business/material/pricing/pricing-model';
import { colorNumber } from '/@/components/business/material/pricing/rules';
import { compareNumber } from '/@/lib/decimal';

export const decisions: Record<PricingDecision, { text: string; color: string; blocked?: boolean }> = {
  ADD: { text: '新增草稿', color: 'green' },
  MERGE: { text: '同批同价合并', color: 'blue' },
  EXISTS: { text: '同价已存在', color: 'default' },
  CONFLICT: { text: '同档价格冲突', color: 'red', blocked: true },
  UNAVAILABLE: { text: '物料不可用或无权引用', color: 'orange', blocked: true },
  INVALID: { text: '核对规格、色号、单位和价格精度', color: 'orange', blocked: true },
};

export function orderIssue(order: Order, kind: PricingSource, supplierId?: Id) {
  if (!order.id || !order.orderNo || order.version == null) return '原单资料不完整';
  if (!['APPROVED', 'FINANCED', 'CLOSED'].includes(order.status ?? '')) return '仅可引入已审核、已财审或已结案的原单';
  if (kind === 'PRODUCTION_ORDER') return '';
  if (!order.partyId && kind.endsWith('PURCHASE')) return '缺少原单供应商';
  if (supplierId && order.partyId && supplierId !== order.partyId) return '与报价供应商不符';
  return '';
}

// 仅投影引价必要的已授权列。生产订单沿用服务端的括号色号提取规则，单价保持十进制原文。
export function sourceLines(order: Order, kind: PricingSource, canRead: (field: string) => boolean) {
  const { id: orderId, orderNo, version } = order;
  if (!orderId || !orderNo || version == null) return [];
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const rows =
    kind === 'PRODUCTION_ORDER'
      ? order.productionBom?.map((row) => ({
          lineId: row.id,
          materialId: row.materialId,
          accessoryFlag: canRead('accessoryFlag') ? row.accessoryFlag : undefined,
          code: canRead('materialCode') ? row.materialCode : undefined,
          name: canRead('materialName') ? row.materialName : undefined,
          unit: text(row.unitName),
          spec: text(row.specName),
          color: colorNumber(text(row.colorNumber)),
          price: text(row.price),
        }))
      : order.lines?.map((row) => ({
          lineId: row.id,
          materialId: row.itemId,
          accessoryFlag: kind === 'ACCESSORY_PURCHASE' || kind === 'ACCESSORY_REQUISITION',
          code: canRead('itemCode') ? row.itemCode : undefined,
          name: canRead('itemName') ? row.itemName : undefined,
          unit: text(row.unitName),
          spec: text(row.spec),
          color: text(row.colorCode),
          price: text(row.price),
        }));
  return (rows ?? []).map((row, index) => ({
    ...row,
    id: row.lineId ?? `${orderId}-missing-${index}`,
    orderId,
    orderNo,
    version,
    // 生产订单往来方是客户。报价供应商是另选的目标，不是生产订单的供应商。
    supplierId: kind === 'PRODUCTION_ORDER' ? undefined : order.partyId,
    currencyId: order.currencyId,
    position: index + 1,
    currency: order.currencyId ? order.currencyName : '通用',
    issue: !row.lineId
      ? '原单行缺失'
      : !row.materialId
      ? '物料不可用'
      : !row.unit
      ? '缺少单位'
      : !row.price
      ? '原单未定价'
      : compareNumber(row.price, '0') === -1
      ? '单价为负数'
      : '',
  }));
}

export type SourceLine = ReturnType<typeof sourceLines>[number];
export function selectedPrices(kind: PricingSource, supplierId: Id, validFrom: string, lines: SourceLine[]): PricingSelection | undefined {
  if (!supplierId || !validFrom || !lines.length || lines.length > 100 || lines.some((row) => row.issue || !row.lineId)) return;
  const orderNos = [...new Set(lines.map((line) => line.orderNo))];
  if (orderNos.length > 20 || new Set(lines.map((line) => line.lineId)).size !== lines.length) return;
  return {
    kind,
    supplierId,
    validFrom,
    orderNos,
    rows: lines.map(({ orderId, lineId, version }) => ({ orderId, lineId: lineId!, version })),
  };
}

// 批量粘贴和选单详情均分组读取，避免二十份明细瞬间并发，也不让已关闭的窗口继续发起下一组请求。
export async function loadSources<T, R>(items: T[], load: (item: T) => Promise<R>, current: () => boolean) {
  const results: R[] = [];
  for (let i = 0; i < items.length && current(); i += 3) {
    results.push(...(await Promise.all(items.slice(i, i + 3).map(load))));
  }
  return results;
}
