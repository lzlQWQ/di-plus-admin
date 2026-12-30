import Decimal from 'decimal.js';
import type { Kind, Line } from '/@/api/business/order/order-api';
import type { Id } from '/@/types/id';
import { displayDecimal } from '/@/lib/decimal';

export type ReviewMode = 'rate' | 'price';
export type ReviewKind = Exclude<Kind, 'productionOrder'>;
export type ArchivePrice = { id: Id; version: number; purchasePrice?: string | null };
type Target = 'supplierQty' | 'supplierPrice' | 'price';
export type LinePatch = { key: string; values: Partial<Record<Target, string>> };
export type LineAccess = {
  view: (field: string) => boolean;
  write: (field: string, line: Line) => boolean;
  locked: (line: Line, field: string) => boolean;
  adjust: boolean;
};

// 预览只携带可见字段。保留原始字符串，区分未填、零和高精度小数。
export function reviewLine(key: string, position: number, line: Line, access: LineAccess) {
  const read = <T extends keyof Line>(field: T) => access.view(field) ? line[field] : undefined;
  const block = (field: Target) => {
    if (access.locked(line, field)) return '来源锁定';
    if (field !== 'supplierQty' && !access.adjust && (field === 'price' || line.id || !empty(read(field)))) return '无调价权限';
    return access.view(field) && access.write(field, line) ? '' : '无修改权限';
  };
  return {
    key, position, itemId: read('itemId'),
    item: [read('itemCode'), read('itemName')].filter(Boolean).join(' · '),
    variant: [read('spec'), read('colorCode'), read('color')].filter(Boolean).join(' · '),
    unitName: read('unitName'), supplierUnit: read('supplierUnit'), quantity: read('quantity'),
    price: read('price'), unitRate: read('unitRate'), supplierQty: read('supplierQty'), supplierPrice: read('supplierPrice'),
    quantityBlock: block('supplierQty'), supplierBlock: block('supplierPrice'), priceBlock: block('price'),
  };
}
type Input = ReturnType<typeof reviewLine>;
export interface LineReview {
  mode: ReviewMode;
  kind: ReviewKind;
  total: number;
  fromSelection: boolean;
  rows: Input[];
  view: LineAccess['view'];
  active: () => boolean;
  unchanged: () => boolean;
  checkOrder: () => Promise<boolean>;
  load: (id: Id) => Promise<ArchivePrice>;
}

const Money = Decimal.clone({ precision: 56 });
const empty = (value?: string | null) => value == null || value === '';
// 与申购、采购明细 DTO 的非负 DECIMAL(20,8) 一致。拒绝溢出和正值下溢成零。
function valid(value?: string | null) {
  const text = displayDecimal(value);
  return /^\d{1,12}(?:\.\d{1,8})?$/.test(text);
}
function converted(value: Decimal) {
  const result = value.toDecimalPlaces(8);
  return value.gt(0) && result.isZero() ? undefined : result.toFixed();
}
const differs = (old: string | undefined, next: string) => empty(old) || !valid(old) || !new Money(old!).eq(next);

export function previewLine(line: Input, mode: ReviewMode, overwrite: boolean, archive?: ArchivePrice) {
  const values: LinePatch['values'] = {};
  let newQty: string | undefined;
  let newPrice: string | undefined;
  let replaces = false;
  const result = (reason = '') => ({
    ...line, newQty, newPrice, replaces,
    status: reason || (replaces ? '覆盖原值' : '补空值'),
    patch: reason ? undefined : { key: line.key, values },
  });
  if (mode === 'price') {
    if (line.priceBlock) return result('单价' + line.priceBlock);
    if (!line.itemId) return result('未选择物料');
    if (!archive || archive.id !== line.itemId || !Number.isSafeInteger(archive.version)) return result('档案读取失败');
    if (empty(archive.purchasePrice)) return result('档案未填采购价');
    if (!valid(archive.purchasePrice)) return result('档案采购价无效');
    newPrice = displayDecimal(archive.purchasePrice);
    if (!differs(line.price, newPrice)) return result('单价相同');
    replaces = !empty(line.price);
    values.price = newPrice;
  } else {
    if (!valid(line.unitRate) || !new Money(line.unitRate!).gt(0)) return result('需填写正换算率');
    if (!valid(line.quantity) || !new Money(line.quantity!).gt(0)) return result('需填写正数量');
    newQty = converted(new Money(line.quantity!).div(line.unitRate!));
    if (!newQty || !valid(newQty)) return result('数量超出精度');
    if (differs(line.supplierQty, newQty)) {
      values.supplierQty = newQty;
      replaces = !empty(line.supplierQty);
    }
    if (!empty(line.price)) {
      if (!valid(line.price)) return result('明细单价无效');
      newPrice = converted(new Money(line.price!).mul(line.unitRate!));
      if (!newPrice || !valid(newPrice)) return result('单价超出精度');
      if (differs(line.supplierPrice, newPrice)) {
        values.supplierPrice = newPrice;
        replaces ||= !empty(line.supplierPrice);
      }
    } else if (!empty(line.supplierPrice)) {
      return result('缺少可核对的明细单价');
    }
    // 一行中的数量和价格一起校验，不能只覆盖其中一个而留下冲突的手填值。
    if (values.supplierQty && line.quantityBlock) return result('数量' + line.quantityBlock);
    if (values.supplierPrice && line.supplierBlock) return result('供应商单价' + line.supplierBlock);
    if (!values.supplierQty && !values.supplierPrice) return result('换算值相同');
  }
  if (replaces && !overwrite) return result('需允许覆盖');
  return result();
}
export type ReviewRow = ReturnType<typeof previewLine>;

// 只读所选范围内可改价的物料档案，去重并限制并发。取消后停止分发后续请求。
export async function readPrices(
  rows: Input[],
  load: LineReview['load'],
  active: () => boolean,
  onError: (error: unknown) => void,
) {
  const ids = new Set(rows.flatMap((row) => !row.priceBlock && row.itemId ? [row.itemId] : []));
  const prices = new Map<Id, ArchivePrice>();
  const queue = ids.values();
  async function worker() {
    while (active()) {
      const job = queue.next();
      if (job.done) return;
      const id = job.value;
      try {
        const result = await load(id);
        if (active() && result?.id === id && Number.isSafeInteger(result.version)) {
          prices.set(id, { id, version: result.version, purchasePrice: result.purchasePrice });
        }
      } catch (error) {
        if (active()) onError(error);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, ids.size) }, worker));
  return { prices, failed: ids.size - prices.size };
}
