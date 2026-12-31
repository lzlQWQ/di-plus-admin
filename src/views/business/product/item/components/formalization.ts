import { canReadItem, flowInput, itemStageAccess, type FormalizationInput, type Item } from '/@/api/business/product/item/item-model';
import { skuAccess } from '/@/components/business/product/sku/access';
import type { useUserStore } from '/@/store/modules/system/user';

type Rights = Parameters<typeof skuAccess>[1];
export type NumberMode = 'keep' | 'auto' | 'manual';
export type MissingField = 'colors' | 'sizes' | 'brands';
export type FormalizeOptions = { mode: NumberMode; code: string; generate: boolean };
export type Requirement = { row: Item; field: MissingField; message: string };

/** 原款规格页和转正共用发号准入。精确勾选另由原规格页校验支持范围。 */
export function mayGenerateSkus(
  item: Pick<Item, 'disabledFlag' | 'splitBrandFlag'>,
  user: Rights,
  barcode: ReturnType<typeof skuAccess>['view'],
) {
  const view = (key: string, module = 'productItem') => user.canViewField(module, key);
  return view('disabledFlag') && item.disabledFlag === false && view('splitBrandFlag') && typeof item.splitBrandFlag === 'boolean' &&
    user.hasPermission('product:item:generate') && user.canEditField('productItem', 'skus') && barcode('subItemCode') &&
    view('disabledFlag', 'productItemColor') && view('disabledFlag', 'productItemSize') &&
    (['itemId', 'itemColorId', 'itemSizeId', 'barcode', ...(item.splitBrandFlag ? ['itemBrandId' as const] : [])] as const)
      .every((key) => barcode(key) && user.canEditField('productBarcodeCreate', key));
}

export function formalizationRights(rows: Item[], user: Rights) {
  const view = (key: string) => user.canViewField('productItem', key);
  const edit = (key: string) => user.canEditField('productItem', key);
  const barcode = skuAccess('productBarcode', user);
  const generate = !!rows.length && rows.every(row => mayGenerateSkus(row, user, barcode.view));
  const number = rows.length > 0 && user.hasPermission('product:item:update') && view('code') && edit('code') && view('designNo');
  let lock = '';
  if (number) {
    if (view('skus') && rows.some(row => row.skus?.length)) lock = '已有货品规格，沿用原款号，原有规格和条码保留。';
    else if (view('orderAllowedFlag') && rows.some(row => row.orderAllowedFlag)) lock = '已允许下单。如需改号，请先取消下单。';
    else if (rows.some(row => !row.code?.trim())) lock = '未能核对原款号，请重新读取。';
    else if (!edit('designNo') && rows.some(row => !row.designNo?.trim())) lock = '改号时需将原款号补入空白设计号，请先取得设计号修改权。';
  }
  return { generate, number, lock };
}

/** 只对已读取的款内资料做前置核对。列表不把未加载的子表推断为空。 */
export function prerequisites(rows: Item[]): Requirement[] {
  const result: Requirement[] = [];
  for (const row of rows) {
    if (row.colors && !row.colors.some(value => value.disabledFlag === false)) {
      result.push({ row, field: 'colors', message: '请添加或启用至少一个款色' });
    }
    if (row.sizes && !row.sizes.some(value => value.disabledFlag === false)) {
      result.push({ row, field: 'sizes', message: '请添加或启用至少一个款码' });
    }
    if (row.splitBrandFlag && row.brands && !row.brands.length) {
      result.push({ row, field: 'brands', message: '分品牌生成规格，请先关联可用品牌' });
    }
  }
  return result;
}

export function numberProblem(rows: Item[], draft: FormalizeOptions, access: ReturnType<typeof formalizationRights>) {
  if (draft.mode === 'keep') return '';
  if (!access.number || access.lock) return access.lock || '当前无法改号，请沿用原款号。';
  if (draft.mode === 'auto') return '';
  if (draft.mode !== 'manual' || rows.length !== 1) return '手填款号时只能选择一款。';
  const code = draft.code.trim();
  if (!code) return '请填写正式款号，或选择系统生成新款号。';
  return code.length > 64 ? '正式款号最多 64 个字符。' : '';
}

/** 当前勾选的身份和版本是唯一写入目标，不透传其他批量动作的参数。 */
export function formalizationInput(rows: Item[], draft: FormalizeOptions, user: Rights): FormalizationInput {
  const access = formalizationRights(rows, user);
  const invalid = numberProblem(rows, draft, access);
  if (invalid) throw new Error(invalid);
  if (draft.generate && (!access.generate || prerequisites(rows).length)) throw new Error('请核对规格生成条件。');
  const input: FormalizationInput = { rows: flowInput(rows).rows };
  if (draft.generate) input.generateSkus = true;
  if (draft.mode === 'auto') input.autoGenerateItemCode = true;
  if (draft.mode === 'manual' && draft.code.trim() !== rows[0].code) input.itemCode = draft.code.trim();
  return input;
}

/** 退回或原号转正时，原有身份与可见条码须原样保留。列表不推断未加载的子表。 */
export function keptOriginal(before: Item, after: Item, user: Rights, detail: boolean) {
  const view = (key: string) => user.canViewField('productItem', key);
  if (view('code') && before.code && before.code !== after.code) return false;
  if (view('designNo') && (before.designNo || '') !== (after.designNo || '')) return false;
  if (!detail || !view('skus') || !before.skus?.length) return true;
  const current = new Map(after.skus?.map(row => [row.id, row]));
  const barcode = skuAccess('productBarcode', user).view('barcode');
  return before.skus.every(row => current.has(row.id) && (!barcode || !row.barcode || current.get(row.id)?.barcode === row.barcode));
}

/** 回读不得只看阶段。改号须核对编号和设计号；新增规格仅以服务端分配的主键为准。 */
export function verifiedFormalization(before: Item, after: Item, input: FormalizationInput, user: Rights, detail: boolean) {
  const view = (key: string) => user.canViewField('productItem', key);
  if (view('formalTime') && view('designFlag') && !after.formalTime?.trim()) return false;
  if (input.autoGenerateItemCode || input.itemCode) {
    if (!view('code') || !view('designNo') || !after.code?.trim() || before.code === after.code ||
        (input.itemCode && input.itemCode !== after.code) || after.designNo !== (before.designNo?.trim() ? before.designNo : before.code)) return false;
  } else if (!keptOriginal(before, after, user, detail)) return false;
  if (detail && input.generateSkus && view('skus')) {
    if (!after.skus?.length) return false;
    const pairs = new Set(after.skus.filter(sku => !sku.subItemCode && !!sku.itemBrandId === !!before.splitBrandFlag)
      .map(sku => sku.itemColorId + '/' + sku.itemSizeId));
    for (const color of before.colors ?? []) {
      if (!color.id || color.disabledFlag !== false) continue;
      for (const size of before.sizes ?? []) {
        if (size.id && size.disabledFlag === false && !pairs.has(color.id + '/' + size.id)) return false;
      }
    }
  }
  return true;
}

/** 样单回拷和转产只允许原号转正，改号须回到款号档案明确选择。 */
export function canOfferFormalization(user: Rights) {
  const { formal, design } = itemStageAccess(user);
  return formal && design && canReadItem(user) && user.hasPermission('product:item:formalize') &&
    ['designFlag', 'approvedFlag', 'code'].every(key => user.canViewField('productItem', key));
}

export function linkedFormalization(row: Item | undefined, user: Rights) {
  if (!row || !canOfferFormalization(user) || row.designFlag !== true) return;
  const view = (key: string) => user.canViewField('productItem', key);
  let blocked = '';
  if (!row.id || !row.code?.trim() || !Number.isSafeInteger(row.version) || row.version < 0) blocked = '款号资料不完整，请重新读取。';
  else if (row.ownerSetId) blocked = '套装内建款不能单独转正。';
  else if (view('disabledFlag') && row.disabledFlag) blocked = '请先在款号档案启用该款。';
  else if (view('quoteSubmittedFlag') && row.quoteSubmittedFlag) blocked = '请先撤回报价送审。';
  else if (row.approvedFlag !== false) blocked = row.approvedFlag ? '请先在款号档案反审核。' : '未取得款号审核状态，请重新读取。';
  const generate = !blocked && formalizationRights([row], user).generate;
  return { blocked, generate, issues: generate ? prerequisites([row]) : [] };
}

export function verifiedLinkedFormalization(before: Item, after: Item, generate: boolean, user: Rights) {
  if (!after || !canOfferFormalization(user) || before.designFlag !== true || after.designFlag !== false ||
      before.id !== after.id || after.ownerSetId || after.version !== before.version + 1) return false;
  return verifiedFormalization(before, after, { rows: flowInput([before]).rows, generateSkus: generate }, user, true);
}

export function generationPreference(user: Pick<ReturnType<typeof useUserStore>, 'id'>, save?: boolean) {
  if (!user.id) return true;
  const key = 'di-plus:item-formalize-skus:' + import.meta.env.MODE + ':' + user.id;
  try {
    if (save !== undefined) localStorage.setItem(key, save ? 'yes' : 'no');
    return localStorage.getItem(key) !== 'no';
  } catch {
    return true;
  }
}
