import { itemApi } from '/@/api/business/product/item/item-api';
import { sampleApi, type Option } from '/@/api/business/sample/sample-api';

export type Axis = 'color' | 'size';
export type QuoteVariant = Partial<Record<Axis, string>>;
export type AxisChoice = { name: string; code: string; colorId?: string; sizeId?: string };
export type VariantOptions = Record<Axis, AxisChoice[]> & { excluded: boolean };
export const variantKey = (row: { color?: unknown; size?: unknown }) => JSON.stringify([row.color || '', row.size || '']);
export const axisKeys: Axis[] = ['color', 'size'];

// 报价按名称提交，用料按编码匹配。任一标识有歧义都不能推断该选哪一条档案。
export function uniqueChoices(rows: (AxisChoice & { disabledFlag?: boolean })[] = [], allowed?: Option[]) {
  const enabled = rows.filter((row) => !row.disabledFlag);
  const names = new Map<string, number>();
  const codes = new Map<string, number>();
  const granted = allowed && new Set(allowed.filter((o) => o.id === o.label).map((o) => o.id));
  for (const row of enabled) {
    const name = row.name?.trim();
    const code = row.code?.trim();
    names.set(name, (names.get(name) ?? 0) + 1);
    codes.set(code, (codes.get(code) ?? 0) + 1);
  }
  return enabled.flatMap(({ name, code, colorId, sizeId }) => {
    if (!name || !code || names.get(name) !== 1 || codes.get(code) !== 1 || (granted && !granted.has(name))) return [];
    // id 是款号子行主键，只保留真实颜色/尺码外键供预览读取，仍以名称提交报价。
    return [{ name, code, ...(colorId ? { colorId } : {}), ...(sizeId ? { sizeId } : {}) }];
  });
}

export async function readVariants(id: string, version: number, axes: Axis[]) {
  const [{ data }, results] = await Promise.all([itemApi.detail(id), Promise.all(axes.map((key) => sampleApi('quote').options(key, undefined, id)))]);
  if (data.id !== id || data.version !== version || data.ownerSetId || data.disabledFlag) return;
  const options: VariantOptions = { color: [], size: [], excluded: false };
  axes.forEach((axis, i) => {
    const rows = axis === 'color' ? data.colors : data.sizes;
    options[axis] = uniqueChoices(rows, results[i].data ?? []);
    if (options[axis].length < results[i].data.length) options.excluded = true;
  });
  return options;
}

export function validVariant(options: VariantOptions, row: { color?: unknown; size?: unknown }) {
  return axisKeys.every((axis) => !row[axis] || options[axis].some((c) => c.name === row[axis]));
}
