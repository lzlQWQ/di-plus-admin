import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';
import { statusNames, type Order } from './order-api';

export const sameStyleOrder = (orderNo: string, itemId: string) =>
  getRequest('/admin/order/production-order/snapshots/same-style', { orderNo, itemId }) as unknown as Promise<ResponseModel<Order>>;
export const sandboxSource = (id: string) =>
  getRequest(`/admin/order/production-order/sandbox-source/${id}`) as unknown as Promise<ResponseModel<Order>>;
export const reviewSteps = [
  { key: 'submitted', title: '已提交', approve: 'submit', undo: 'withdraw', enable: '提交生产订单', disable: '撤回生产订单' },
  { key: 'released', title: '已下发', approve: 'release', undo: 'recall', enable: '下发生产订单', disable: '撤回下发' },
  { key: 'colors', title: '款色审核', approve: 'approveColors', undo: 'unapproveColors', enable: '审核款色', disable: '撤审款色' },
  { key: 'packing', title: '箱规配比审核', approve: 'approvePacking', undo: 'unapprovePacking', enable: '审核箱规配比', disable: '撤审箱规配比' },
  { key: 'hours', title: '工时审核', approve: 'approveHours', undo: 'unapproveHours', enable: '审核工时', disable: '撤审工时' },
  {
    key: 'instructions',
    title: '生产说明审核',
    approve: 'approveInstructions',
    undo: 'unapproveInstructions',
    enable: '审核生产说明',
    disable: '撤审生产说明',
  },
  { key: 'fabric', title: '面料用料审核', approve: 'approveFabric', undo: 'unapproveFabric', enable: '审核面料用料', disable: '撤审面料用料' },
  {
    key: 'accessory',
    title: '辅料用料审核',
    approve: 'approveAccessory',
    undo: 'unapproveAccessory',
    enable: '审核辅料用料',
    disable: '撤审辅料用料',
  },
] as const;
export type ReviewAction = (typeof reviewSteps)[number]['approve' | 'undo'];
export function reviewProduction(action: ReviewAction, order: Order, others: Order[] = []) {
  const body = { id: order.id, version: order.version };
  switch (action) {
    case 'submit':
      return putRequest('/admin/order/production-order/reviews/submit', body);
    case 'withdraw':
      return putRequest('/admin/order/production-order/reviews/withdraw', body);
    case 'release':
      return putRequest(
        '/admin/order/production-order/reviews/release',
        others.length ? { ...body, others: others.map(({ id, version }) => ({ id, version })) } : body
      );
    case 'recall':
      return putRequest('/admin/order/production-order/reviews/recall', body);
    case 'approveColors':
      return putRequest('/admin/order/production-order/reviews/approveColors', body);
    case 'unapproveColors':
      return putRequest('/admin/order/production-order/reviews/unapproveColors', body);
    case 'approvePacking':
      return putRequest('/admin/order/production-order/reviews/approvePacking', body);
    case 'unapprovePacking':
      return putRequest('/admin/order/production-order/reviews/unapprovePacking', body);
    case 'approveHours':
      return putRequest('/admin/order/production-order/reviews/approveHours', body);
    case 'unapproveHours':
      return putRequest('/admin/order/production-order/reviews/unapproveHours', body);
    case 'approveInstructions':
      return putRequest('/admin/order/production-order/reviews/approveInstructions', body);
    case 'unapproveInstructions':
      return putRequest('/admin/order/production-order/reviews/unapproveInstructions', body);
    case 'approveFabric':
      return putRequest('/admin/order/production-order/reviews/approveFabric', body);
    case 'unapproveFabric':
      return putRequest('/admin/order/production-order/reviews/unapproveFabric', body);
    case 'approveAccessory':
      return putRequest('/admin/order/production-order/reviews/approveAccessory', body);
    case 'unapproveAccessory':
      return putRequest('/admin/order/production-order/reviews/unapproveAccessory', body);
  }
}
const columns = [
  { field: 'orderNo', title: '生产单号' },
  { field: 'version', title: '单据版本' },
  { field: 'itemCode', title: '款号' },
  { field: 'kind', title: '物料类型' },
  { field: 'materialCode', title: '物料编码' },
  { field: 'quantity', title: '单耗' },
  { field: 'usageName', title: '部位' },
  { field: 'po', title: '适用 PO' },
  { field: 'styleColor', title: '款色' },
  { field: 'styleSize', title: '款码' },
  { field: 'specName', title: '物料规格' },
  { field: 'colorNumber', title: '物料颜色' },
  { field: 'unitName', title: '用量单位' },
  { field: 'lossRate', title: '损耗率（%）' },
  { field: 'price', title: '单价' },
  { field: 'remark', title: '备注' },
  { field: 'mateSource', title: '物料来源' },
  { field: 'spareFlag', title: '是否备料' },
  { field: 'newMaterialName', title: '新料名称' },
  { field: 'newCategoryCode', title: '新料分类编码' },
  { field: 'newPurchaseUnit', title: '新料采购单位' },
  { field: 'newProcessUnit', title: '新料工艺单位' },
] as const;
type Row = Record<(typeof columns)[number]['field'], string>;
type View = (resource: string, field: string) => boolean;
interface Access {
  canViewField: View;
  canEditField: View;
  hasPermission: (permission: string) => boolean;
}

export const productionPrint = (id: string) => getRequest(`/admin/order/production-order/${id}/print`) as unknown as Promise<ResponseModel<Order>>;
export const bomImport: ExcelImportApi<Row> = {
  downloadTemplate: () => getDownload('/admin/order/production-order/bom/import-template'),
  importExcel: async (file) => {
    const form = new FormData();
    form.append('file', file);
    return (await postRequest('/admin/order/production-order/bom/imports/excel', form)).data as ExcelImportResultVO<Row>;
  },
  importRows: async (rows) => (await postRequest('/admin/order/production-order/bom/imports', { rows })).data as ExcelImportResultVO<Row>,
};

export function bomColumns(user: Access): ExcelImportColumn<Row>[] {
  const view = (k: string) => user.canViewField('productionOrderBom', k);
  const write = (k: string) => view(k) && user.canEditField('productionOrderBomCreate', k);
  if (
    !['query', 'update', 'import'].every((k) => user.hasPermission('order:productionorder:' + k)) ||
    !user.hasPermission('product:item:query') ||
    !['code', 'name'].every((k) => user.canViewField('productItem', k)) ||
    !['orderNo', 'status', 'lines', 'productionBom'].every((k) => user.canViewField('productionOrder', k)) ||
    !user.canEditField('productionOrder', 'productionBom') ||
    !user.canViewField('productionOrderLine', 'itemId') ||
    !['itemId', 'materialId', 'quantity'].every(write) ||
    !['itemCode', 'materialCode', 'accessoryFlag', 'usageName', 'po', 'styleColor', 'styleSize', 'specName', 'colorNumber'].every(view) ||
    !['item', 'accessory'].some(
      (type) =>
        user.hasPermission('material:' + type + ':query') &&
        ['code', 'name'].every((k) => user.canViewField(type === 'item' ? 'materialItem' : 'materialAccessory', k))
    )
  )
    return [];
  const create =
    user.hasPermission('material:category:query') &&
    user.canViewField('materialCategory', 'code') &&
    ['item', 'accessory'].some((type) => {
      const resource = type === 'item' ? 'materialItem' : 'materialAccessory';
      return (
        ['query', 'add', 'import'].every((k) => user.hasPermission('material:' + type + ':' + k)) &&
        ['name', 'code', 'categoryId', 'purchaseUnitId', 'processUnitId'].every(
          (k) => user.canViewField(resource, k) && user.canEditField(resource, k)
        )
      );
    });
  return columns.filter((c) =>
    c.field.startsWith('new') ? create : ['orderNo', 'version', 'itemCode', 'kind', 'materialCode'].includes(c.field) || write(c.field)
  );
}

// 仅复制本次响应中有权打印的文本。二维码不包含主键、客户或登录令牌。
export function printContent(order: Order, view: View) {
  const head = (key: string) => view('productionOrder', key);
  if (!head('orderNo') || !order.orderNo || !head('status') || !order.status) return;
  const facts = [
    ['状态', statusNames[order.status] || order.status],
    ['开单日期', head('orderDate') && order.orderDate],
    ['交货日期', head('deliveryDate') && order.deliveryDate],
    ['客户', head('partyId') && order.partyName],
    ['生产备注', head('productionRemark') && order.productionRemark],
    ['包装备注', head('packingRemark') && order.packingRemark],
  ].filter(([, value]) => !!value);
  const fields = [
    ['po', 'PO'],
    ['itemCode', '款号'],
    ['itemName', '款名'],
    ['colorCode', '色号'],
    ['color', '颜色'],
    ['colorNameEn', '英文颜色'],
    ['sizeName', '尺码'],
    ['quantity', '数量'],
    ['unitName', '单位'],
    ['dueDate', '交期'],
  ] as const;
  const visible = fields.filter(
    ([k]) => head('lines') && view('productionOrderLine', k) && (!['itemCode', 'itemName'].includes(k) || view('productionOrderLine', 'itemId'))
  );
  return {
    number: order.orderNo,
    version: order.version,
    facts,
    titles: visible.map(([, title]) => title),
    rows: visible.length ? (order.lines || []).map((line) => visible.map(([k]) => line[k] || '—')) : [],
  };
}
