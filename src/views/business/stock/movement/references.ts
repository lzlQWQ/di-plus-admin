import type { MovementRow, Mode } from '/@/api/business/stock/movement/movement-model';
import type { Link } from '../reference-columns';

type Material = 'fabric' | 'accessory';

// 按业务分组决定哪些主键仍唯一。明细 id、汇总行号及配码、库存批次、来源行均不能作为单头主键。
export function movementLinks(
  mode: () => Mode,
  styleShown: () => boolean,
  materialAllowed: (type: Material) => boolean
): Link<MovementRow>[] {
  function link(
    key: string,
    label: string,
    source: string,
    authorized?: () => boolean,
    material?: Material
  ): Link<MovementRow> {
    const anchor = key + 'Name';
    return {
      anchor, label, source, authorized,
      id: row => row[anchor]?.trim() && (!material || row.materialType === material) ? row[key + 'Id'] : undefined,
    };
  }
  const detail = () => mode() === 'detail';
  const head = () => mode() !== 'item';
  const item = () => mode() !== 'document';
  return [
    link('warehouse', '仓库', 'basicWarehouse'),
    link('targetWarehouse', '调入仓', 'basicWarehouse'),
    link('customer', '客户', 'customer', head),
    link('factory', '加工厂', 'partnerFactory', head),
    link('style', '款号', 'productItem', item),
    link('material', '面料', 'materialItem', () => item() && materialAllowed('fabric'), 'fabric'),
    link('material', '辅料', 'materialAccessory', () => item() && materialAllowed('accessory'), 'accessory'),
    // SKU 投影与款号取自同一主档，两列同时显示时以款号为准。
    link('sku', 'SKU', 'productBarcode', () => detail() && !styleShown()),
    link('bin', '货位', 'basicLocation', detail),
    link('targetBin', '调入货位', 'basicLocation', detail),
    link('progress', '生产报工', 'supplyProgress', detail),
  ];
}
