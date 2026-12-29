import { usageTargets, type UsageField, type UsageTarget, type UsageSource } from '/@/api/business/product/usage-api';
import { modules, workspaceRights } from '/@/components/business/design/modules';
import { skuAccess } from '/@/components/business/product/sku/access';
import { canView as canViewStock } from '/@/api/business/stock/stock-api';
import { isSkuField, titles as stockTitles } from '/@/components/business/stock/report-fields';
import type { Id } from '/@/types/id';

type User = Parameters<typeof workspaceRights>[1];

export function canReadUsage(source: UsageSource, user: User) {
  const prefix = modules[source].permission;
  return (
    user.permissionsReady &&
    user.hasPermission(prefix + ':query') &&
    user.hasPermission(prefix + ':usage') &&
    user.canViewField(source, 'code') &&
    user.canViewField(source, 'name')
  );
}

export function availableUsage(source: UsageSource, user: Parameters<typeof skuAccess>[1]) {
  if (!canReadUsage(source, user)) return [];
  const view = (resource: string, ...fields: string[]) => fields.every((field) => user.canViewField(resource, field));
  const warehouse = () => user.hasPermission('basic:warehouse:query') && view('basicWarehouse', 'code', 'name');
  return usageTargets[source].filter((target) => {
    if (target === 'stockFinished') {
      return user.hasPermission('stock:finished:query') && warehouse() && view(target, 'itemCode', 'itemName', 'batch', 'warehouseName');
    }
    if (!workspaceRights(target, user).query) return false;
    switch (target) {
      case 'productItem':
        return view(target, 'code', 'name', 'materials');
      case 'productBarcode':
      case 'productPrice':
        return view(target, 'itemId');
      case 'supplyFabricQuality':
      case 'supplyAccessoryQuality':
        return view(target, 'number', 'materialId');
      case 'supplyBom':
        return view(target, 'number', 'styleId');
      case 'cooperationProcess':
        return view(target, 'number', 'lines', 'styleId');
      case 'salesOrder':
        return (
          view(target, 'number', 'lines', 'skuId') && (['itemId', 'itemColorId', 'itemSizeId'] as const).every(skuAccess('productBarcode', user).view)
        );
      case 'stockSelfin':
        // 仅查询原单，沿用报工、排产和生产订单的来源条件，不要求转单权。
        return warehouse() && view(target, 'number', 'lines', 'styleId', 'progressId') && canViewStock('selfin', 'progressId');
      case 'stockSale':
      case 'stockSalereturn':
      case 'stockAllocate':
        return warehouse() && view(target, 'number', 'lines', 'styleId');
      case 'materialPlan':
        if (!view('productionOrder', 'orderNo', 'lines', 'status') || !view('productionOrderLine', 'itemId')) return false;
        break;
    }
    return view(target, 'orderNo', 'lines') && view(target + 'Line', 'itemId');
  });
}

export function usageTitle(target: UsageTarget) {
  return target === 'stockFinished' ? '成品库存台账' : modules[target].title;
}

export function usageLocation(target: Exclude<UsageTarget, 'stockFinished'>, id: Id) {
  return { path: modules[target].path, query: target === 'materialPlan' ? { orderId: id } : { usageId: id } };
}

const titles: Record<UsageField, string> = {
  code: '单据编号',
  name: '名称',
  date: '开单日期',
  status: '状态',
  brandName: stockTitles.brandName,
  subItemCode: stockTitles.subItemCode,
  subItemName: stockTitles.subItemName,
  color: '款色',
  size: '款码',
  quantity: '整单数量',
  amount: '整单金额',
};
const skuTitles = { code: '条码', name: '品牌', date: '生效日期', amount: '出货价' };
const customTitles: Partial<Record<UsageTarget, Partial<Record<UsageField, string>>>> = {
  productItem: { code: '款号', name: '款名' },
  productBarcode: skuTitles,
  productPrice: skuTitles,
  supplyBom: { name: '版本名称', date: '业务日期' },
  stockFinished: { name: '仓库', code: '批次', quantity: '实存' },
  salesOrder: { code: '销售单号' },
  materialPlan: { code: '生产单号', date: '交货日期' },
  supplyFabricQuality: { quantity: '检验数量', date: '业务日期' },
  supplyAccessoryQuality: { quantity: '检验数量', date: '业务日期' },
};

// 关联摘要按目标模块分页，只展示服务端授权的列，不能在当前页局部排序或筛选。
export function usageColumns(target: UsageTarget, allowed: readonly UsageField[]) {
  return (Object.keys(titles) as UsageField[])
    .filter((key) => allowed.includes(key) && (!isSkuField(key) || target === 'stockFinished'))
    .map((key) => ({
      dataIndex: key,
      title: customTitles[target]?.[key] ?? titles[key],
      width: key === 'code' || key === 'name' || key === 'subItemCode' || key === 'subItemName' ? 210 : 145,
      align: key === 'quantity' || key === 'amount' ? 'right' : 'left',
    }));
}
