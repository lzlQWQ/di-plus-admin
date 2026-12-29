import Decimal from 'decimal.js';
import { watch } from 'vue';
import type { Line, Order } from '/@/api/business/order/order-api';
import type { MatchQuery } from '/@/api/business/material/pricing/pricing-model';
import { displayDecimal } from '/@/lib/decimal';
import { purchaseMatch } from './rules';

/** 只跟踪本次选料的新行。用户手填、主动应用报价或按档案更新时即退出自动取价。 */
export function usePriceDefaults(current: () => Order, allowed: (line: Line) => boolean, lookup: (query: MatchQuery) => Promise<string | undefined>) {
  const entries = new Map<Line, { archive: () => string | undefined; revision: number; signature?: string; pending?: Promise<void> }>();
  const forget = (line: Line) => {
    entries.delete(line);
  };
  function remember(line: Line, fallback: () => string | undefined) {
    forget(line);
    if (line.id || !allowed(line)) return;
    const { currencyId } = current();
    const { unitName } = line;
    const archive = () => ((current().currencyId ?? null) === (currencyId ?? null) && line.unitName === unitName ? fallback() : undefined);
    entries.set(line, { archive, revision: 0 });
    line.price = archive();
  }
  function resolve(line: Line) {
    const entry = entries.get(line);
    if (!entry || !allowed(line) || line.id || !current().lines?.includes(line)) return;
    const query = purchaseMatch(current(), line);
    const signature = JSON.stringify(query);
    if (entry.signature === signature) return entry.pending;
    const revision = ++entry.revision;
    entry.signature = signature;
    entry.pending = undefined;
    if (!query.quantity || !new Decimal(query.quantity).gt(0) || !query.unitName || !query.date || !query.supplierId || !query.materialId) {
      line.price = entry.archive();
      return;
    }
    const valid = () =>
      !line.id &&
      entries.get(line) === entry &&
      entry.revision === revision &&
      entry.signature === signature &&
      allowed(line) &&
      current().lines?.includes(line) &&
      JSON.stringify(purchaseMatch(current(), line)) === signature;
    entry.pending = lookup(query)
      .then((price) => {
        if (valid()) line.price = price == null ? entry.archive() : displayDecimal(price);
      })
      .catch(() => {
        // 网络失败时不将未经核对的档案价误作手工调价，保留空价由保存接口最终匹配。
        if (valid()) line.price = undefined;
      });
    return entry.pending;
  }
  watch(
    () => current().lines?.map((line) => !line.id && purchaseMatch(current(), line)),
    (_, __, cleanup) => {
      if (!entries.size) return;
      const timer = setTimeout(() => {
        for (const line of entries.keys()) void resolve(line);
      }, 350);
      cleanup(() => clearTimeout(timer));
    }
  );
  return {
    remember,
    forget,
    clear: () => entries.clear(),
    settle: () => Promise.all([...entries.keys()].map(resolve)),
    hasEntries: () => entries.size > 0,
  };
}
