/** 生产来源按服务器复核过的原行比对。金额、数量和主键均不经过浮点数。 */
export type ProductionMaterial = {
  bomId: string;
  bomVersion: number;
  lineId?: string;
  lineVersion?: number;
  action: 'ADD' | 'UPDATE' | 'SAME' | 'CONFLICT';
  materialId: string;
  materialName: string;
  accessoryFlag: boolean;
  spec?: string;
  unitName: string;
  usageName?: string;
  colorNumber?: string;
  po?: string;
  quantity: string;
  lossRate?: string;
  price: string;
};

export type ProductionSource = { productionOrderId: string; productionOrderVersion: number };
export type MaterialPreview = Partial<ProductionSource> & {
  version: number;
  bound: boolean;
  orderNo?: string;
  rows: ProductionMaterial[];
};
export type MaterialRefresh = ProductionSource & {
  id: string;
  version: number;
  rows: { bomId: string; bomVersion: number; lineId?: string; lineVersion?: number; replace: boolean }[];
};

type Row = Record<string, unknown> & { id?: string };
type Draft = Row & { version?: number; status?: string; lines?: Row[] };
export type MaterialDifference = Row & ProductionMaterial & { seq: number; issue?: string; plan: string };

const validKey = (id: unknown): id is string =>
  typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && (id.length < 19 || id <= '9223372036854775807');
const validVersion = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2147483647;
const sameKey = (row: Row, item: ProductionMaterial) =>
  row.materialId === item.materialId && (row.spec ?? '') === (item.spec ?? '');
const amount = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{1,18}(?:\.\d{1,8})?$/.test(value)) return;
  const [integer, fraction] = value.split('.');
  const dec = fraction?.replace(/0+$/, '');
  return integer.replace(/^0+(?=\d)/, '') + (dec ? '.' + dec : '');
};
const pricing = ['quantity', 'lossRate', 'price'];
const samePrice = (a: Row, b: Row) =>
  pricing.every((key) => {
    if (key === 'lossRate' && a[key] == null && b[key] == null) return true;
    const value = amount(a[key]);
    return value !== undefined && value === amount(b[key]);
  });

/** 草稿和生产单必须来自同一轮选择。保留未匹配原行，不以缺列推断应当删除。 */
export function materialDifferences(draft: Draft, preview: MaterialPreview, order?: ProductionSource) {
  if (
    !validKey(draft.id) || !validVersion(draft.version) || draft.status !== 'DRAFT' || !Array.isArray(draft.lines) ||
    draft.version !== preview.version || !validKey(preview.productionOrderId) || !validVersion(preview.productionOrderVersion) ||
    !preview.orderNo || !Array.isArray(preview.rows) ||
    (order && (order.productionOrderId !== preview.productionOrderId || order.productionOrderVersion !== preview.productionOrderVersion))
  ) return;
  const seen = new Set<string>();
  for (const line of draft.lines) {
    if (!validKey(line.id) || seen.has(line.id) || !validKey(line.materialId) || !line.materialName) return;
    seen.add(line.id);
  }
  const matched = new Set<string>();
  const sources = new Set<string>();
  const rows: MaterialDifference[] = [];
  for (const source of preview.rows) {
    if (
      !validKey(source.bomId) || sources.has(source.bomId) || !validVersion(source.bomVersion) || !validKey(source.materialId) ||
      !source.materialName || typeof source.accessoryFlag !== 'boolean' || !source.unitName || !amount(source.quantity) || amount(source.quantity) === '0' ||
      !amount(source.price) || (source.lossRate != null && !amount(source.lossRate))
    ) return;
    sources.add(source.bomId);
    const same = draft.lines.filter((row) => sameKey(row, source));
    const old = same.length === 1 ? same[0] : undefined;
    const action = same.length === 0 ? 'ADD' : !old ? 'CONFLICT' : samePrice(old, source) ? 'SAME' : 'UPDATE';
    if (action !== source.action || (source.lineId ?? undefined) !== old?.id) return;
    if (old ? !validVersion(source.lineVersion) : source.lineVersion != null) return;
    if (old?.id) matched.add(old.id);
    rows.push({
      ...source, id: source.bomId, seq: rows.length + 1,
      oldQuantity: old?.quantity, oldLoss: old?.lossRate, oldPrice: old?.price,
      issue: action === 'SAME' ? '与原行一致' : action === 'CONFLICT' ? '有多条同料同规格原行，请人工核对' : undefined,
      plan: action === 'ADD' ? '新增缺项' : '更新原行',
    });
  }
  return { rows, unmatched: draft.lines.filter((row) => !matched.has(row.id!)) };
}

/** 只发送选择、版本与明确覆盖确认，不回传预览中的金额、扩展或名称。 */
export function materialRequest(draft: Draft, preview: MaterialPreview, selected: number[], replace: boolean) {
  const data = materialDifferences(draft, preview);
  if (!data || selected.length === 0 || selected.length > 500) return;
  const seen = new Set<string>();
  const rows: MaterialRefresh['rows'] = [];
  for (const seq of selected) {
    const row = data.rows[seq - 1];
    if (!row || row.issue || row.seq !== seq) return;
    const key = JSON.stringify([row.materialId, row.spec ?? '']);
    if (seen.has(key) || (row.action === 'UPDATE' && !replace)) return;
    seen.add(key);
    rows.push({
      bomId: row.bomId, bomVersion: row.bomVersion,
      ...(row.action === 'UPDATE' ? { lineId: row.lineId, lineVersion: row.lineVersion, replace: true } : { replace: false }),
    });
  }
  if (draft.lines!.length + rows.filter((row) => !row.replace).length > 500) return;
  return {
    id: draft.id!, version: draft.version!,
    productionOrderId: preview.productionOrderId!, productionOrderVersion: preview.productionOrderVersion!, rows,
  };
}

/** 扩展列的键顺序可变，值及多选数组顺序必须相同。 */
function sameValues(a: unknown, b: unknown) {
  const values = (entry: unknown) => JSON.stringify(Object.entries(entry ?? {}).sort(([x], [y]) => x.localeCompare(y)));
  return values(a) === values(b);
}

/** 写后重新获取草稿。旧行逐个按主键核对，追加行须有新的唯一主键和选中的单耗、损耗、单价。 */
export function refreshedMaterials(before: Draft, preview: MaterialPreview, request: MaterialRefresh, after: Draft) {
  if (
    request.id !== before.id || request.version !== before.version || after.id !== before.id ||
    after.version !== request.version + 1 || after.status !== 'DRAFT' || !before.lines || !after.lines ||
    after.styleId !== before.styleId || after.customerId !== before.customerId || after.color !== before.color ||
    after.size !== before.size || !sameValues(after.extensions, before.extensions) ||
    after.lines.length !== before.lines.length + request.rows.filter((row) => !row.replace).length ||
    after.lines.some((row) => !validKey(row.id)) || new Set(after.lines.map((row) => row.id)).size !== after.lines.length
  ) return false;
  const expected = new Map<string, ProductionMaterial>();
  const added: ProductionMaterial[] = [];
  for (const choice of request.rows) {
    const source = preview.rows.find((row) => row.bomId === choice.bomId && row.bomVersion === choice.bomVersion);
    if (!source || (source.lineId ?? undefined) !== choice.lineId || (source.lineVersion ?? undefined) !== choice.lineVersion || choice.replace !== (source.action === 'UPDATE')) return false;
    if (choice.lineId) expected.set(choice.lineId, source);
    else added.push(source);
  }
  for (const [index, old] of before.lines.entries()) {
    const line = after.lines[index];
    const pricingRow = expected.get(old.id!) ?? old;
    if (
      line.id !== old.id || line.materialId !== old.materialId || (line.spec ?? '') !== (old.spec ?? '') ||
      line.lineRemark !== old.lineRemark || !sameValues(line.rowExtensions, old.rowExtensions) || !samePrice(line, pricingRow)
    ) return false;
  }
  return added.every((source, idx) => {
    const line = after.lines![before.lines!.length + idx];
    return sameKey(line, source) && samePrice(line, source);
  });
}
