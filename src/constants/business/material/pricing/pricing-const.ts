import type { PricingInput, PricingStatus } from '/@/api/business/material/pricing/pricing-model';

export const pricingLabels: Record<keyof PricingInput, string> = {
  materialId: '物料',
  supplierId: '供应商',
  currencyId: '币种',
  spec: '规格',
  colorCode: '色号',
  unitName: '单位',
  minQty: '最小适用量',
  lossRate: '损耗率（%）',
  price: '采购单价',
  validFrom: '生效日',
  validTo: '失效日',
  remark: '备注',
};
export const pricingStates: Record<PricingStatus, string> = { DRAFT: '草稿', APPROVED: '已审核', DISABLED: '已停用' };
export const pricingActions = { approve: '审核', disable: '停用' };
export const auditLabels = { createByName: '创建人', createTime: '创建时间', updateByName: '更新人', updateTime: '更新时间' };
export const pricingColumns = {
  status: '状态',
  accessoryFlag: '物料类别',
  materialCode: '物料编码',
  materialName: '物料名称',
  supplierName: '供应商',
  currencyName: '币种',
  spec: '规格',
  colorCode: '色号',
  unitName: '单位',
  minQty: '最小适用量',
  lossRate: '损耗率（%）',
  price: '采购单价',
  validFrom: '生效日',
  validTo: '失效日',
  remark: '备注',
  ...auditLabels,
};
export const pricingSourceKeys: Record<string, string> = {
  createByName: 'createBy',
  updateByName: 'updateBy',
  materialCode: 'materialId',
  materialName: 'materialId',
  accessoryFlag: 'materialId',
  supplierName: 'supplierId',
  currencyName: 'currencyId',
};
export const decimalKeys = ['minQty', 'price', 'lossRate'];
