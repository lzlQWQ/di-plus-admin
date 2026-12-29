import { materialAccessoryApi, materialItemApi } from '/@/api/business/material/item/item-api';
import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
import { useDictStore } from '/@/store/modules/system/dict';

export async function resolveMaterials<T>(rows: T[], source: (row: T) => { id: string; accessory: boolean }, current: () => boolean) {
  const units = useDictStore()
    .getDictData(MATERIAL_UNIT)
    .filter((unit) => !unit.disabledFlag && !unit.dictDisabledFlag);
  const materials = new Map<string, {
    name?: string; code?: string; unitName?: string; processName?: string;
    convert?: (quantity: string) => Promise<string>;
  }>();
  const entries = rows.map(source);
  const key = (item: (typeof entries)[number]) => (item.accessory ? 'accessory' : 'fabric') + item.id;
  const unique = [...new Map(entries.map((item) => [key(item), item])).values()];
  // 同物料不同款色尺码复用档案，限制并发。关闭弹窗或权限变化时停止后续读取。
  for (let i = 0; i < unique.length; i += 5) {
    if (!current()) return;
    await Promise.all(
      unique.slice(i, i + 5).map(async (item) => {
        const { data } = await (item.accessory ? materialAccessoryApi : materialItemApi).queryDetail(item.id);
        if (!current()) return;
        if (data.id !== item.id || data.disabledFlag) throw new Error('物料不可用，请刷新后重新选择');
        const fromUnitId = data.processUnitId;
        const toUnitId = data.purchaseUnitId;
        const api = item.accessory ? materialAccessoryApi : materialItemApi;
        materials.set(key(item), {
          name: data.name ?? undefined,
          code: data.code ?? undefined,
          unitName: units.find((unit) => unit.id === data.purchaseUnitId)?.dataLabel,
          processName: units.find((unit) => unit.id === fromUnitId)?.dataLabel,
          convert: fromUnitId && toUnitId ? async (quantity) =>
            (await api.calculate({ id: item.id, version: data.version, fromUnitId, toUnitId, quantity })).data : undefined,
        });
      })
    );
  }
  if (current()) return entries.map((item) => materials.get(key(item))!);
}
