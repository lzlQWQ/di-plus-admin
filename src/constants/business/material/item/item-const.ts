import type { FieldSpec, CatalogColumn } from '/@/components/business/product/catalog';
import type { useUserStore } from '/@/store/modules/system/user';

// 面料与辅料使用相同的选择器，授权仍按各自档案和来源分别校验。
export const materialLinks = [
  { key: 'customerIds', label: 'customerNames', filter: 'customerId', excel: 'customerCodes', title: '适用客户',
    source: 'customer', permission: 'customer:archive:query', requires: ['code', 'name', 'status'] },
  { key: 'bindItemId', label: 'bindItemName', filter: 'bindItemId', excel: 'bindItemCode', title: '绑定款号',
    source: 'productItem', permission: 'product:item:query', requires: ['code', 'name', 'disabledFlag'] },
  { key: 'clothingCategoryId', label: 'clothingCategoryName', filter: 'clothingCategoryId', excel: 'clothingCategoryCode', title: '成衣分类',
    source: 'productCategory', permission: 'product:category:query', requires: ['code', 'name'] },
  { key: 'voucherSubjectId', label: 'voucherSubjectName', filter: 'voucherSubjectId', excel: 'voucherSubjectCode', title: '凭证科目',
    source: 'supplySubject', permission: 'supply:subject:query', requires: ['number', 'name', 'status'] },
] as const;

export type MaterialLink = typeof materialLinks[number];
export function canReadMaterialLink(user: ReturnType<typeof useUserStore>, resource: string, link: MaterialLink) {
  return user.canViewField(resource, link.key) && user.hasPermission(link.permission)
    && link.requires.every((name) => user.canViewField(link.source, name));
}

export const fields: FieldSpec[] = [
  { key: 'elements', title: '成分明细' },
  { key: 'attributes', title: '扩展属性' },
  { key: 'risks', title: '风险评估' },
  { key: 'imageNotes', title: '图片说明' },
  { key: 'attachmentNotes', title: '附件说明' },
  { key: 'code', title: '物料编码' },
  { key: 'imageIds', title: '物料图片' },
  { key: 'name', title: '物料名称', required: true },
  { key: 'categoryId', title: '物料分类', required: true },
  { key: 'specs', title: '规格' },
  { key: 'locations', title: '货位' },
  { key: 'units', title: '辅助单位' },
  { key: 'seasons', title: '年份季节' },
  { key: 'colors', title: '颜色及色号' },
  { key: 'composition', title: '成分' },
  { key: 'gramWeight', title: '克重（g/㎡）' },
  { key: 'fabricWidth', title: '幅宽（cm）' },
  { key: 'shrinkWarp', title: '经缩率（%）' },
  { key: 'shrinkWeft', title: '纬缩率（%）' },
  { key: 'lossRate', title: '损耗率（%）' },
  { key: 'purchaseUnitId', title: '采购单位', required: true },
  { key: 'processUnitId', title: '工艺单位', required: true },
  { key: 'supplierId', title: '供应商关联' },
  { key: 'supplierName', title: '供应商' },
  { key: 'supplierCode', title: '供应商料号' },
  { key: 'costPrice', title: '成本价' },
  { key: 'purchasePrice', title: '含税采购价' },
  { key: 'netPrice', title: '未税采购价' },
  { key: 'minOrder', title: '起订量' },
  { key: 'leadDays', title: '采购周期（天）' },
  { key: 'safetyStock', title: '安全库存' },
  ...materialLinks.map(({ key, title }) => ({ key, title })),
  { key: 'attachmentIds', title: '附件' },
  { key: 'remark', title: '备注' },
];

export function changeLabel(value?: string | null) {
  if (value === 'PENDING') return '待审核';
  if (value === 'APPROVED') return '已审核';
  if (value === 'REVOKED') return '已撤销';
  return '—';
}

export const columns: CatalogColumn[] = [
  { dataIndex: 'code', title: '物料编码', width: 210 },
  { dataIndex: 'imageIds', title: '正面 / 背面', width: 135 },
  { dataIndex: 'name', title: '物料名称', width: 220 },
  { dataIndex: 'categoryId', title: '物料分类', width: 220 },
  { dataIndex: 'normalizeIssue', title: '待整理原因', width: 220 },
  { dataIndex: 'firstName', title: '供货一级分类', width: 150 },
  { dataIndex: 'srmCategoryName', title: '供货二级分类', width: 180 },
  { dataIndex: 'changeState', title: '变更申请', width: 110 },
  { dataIndex: 'specifications', title: '规格', width: 150 },
  { dataIndex: 'colors', title: '颜色及色号', width: 150 },
  { dataIndex: 'locationNames', title: '货位', width: 200, ellipsis: true },
  { dataIndex: 'gramWeight', title: '克重（g/㎡）', width: 150 },
  { dataIndex: 'fabricWidth', title: '幅宽（cm）', width: 150 },
  { dataIndex: 'purchaseUnitId', title: '采购单位', width: 150 },
  { dataIndex: 'processUnitId', title: '工艺单位', width: 150 },
  { dataIndex: 'supplierName', title: '供应商（原值）', width: 170 },
  { dataIndex: 'supplierArchiveCode', title: '供应商编码', width: 150 },
  { dataIndex: 'supplierArchiveName', title: '供应商名称', width: 210 },
  { dataIndex: 'costPrice', title: '成本单价', width: 130 },
  { dataIndex: 'purchasePrice', title: '含税采购价', width: 150 },
  ...materialLinks.map(({ label, title }) => ({ dataIndex: label, title, width: 220, ellipsis: true })),
  { dataIndex: 'remark', title: '备注', width: 220, ellipsis: true },
  { dataIndex: 'disabledFlag', title: '状态', width: 150 },
];

// 供应商详情优先展示识别物料与供货关系所需的信息，字段定义与档案一致。
const libraryKeys = ['disabledFlag', 'imageIds', 'code', 'name', 'purchaseUnitId', 'costPrice', 'supplierArchiveCode', 'supplierArchiveName', 'remark',
  'normalizeIssue', 'firstName', 'srmCategoryName'];
export const libraryColumns: CatalogColumn[] = [
  ...libraryKeys.flatMap(key => columns.filter(column => column.dataIndex === key)),
  ...columns.filter(column => !libraryKeys.includes(column.dataIndex)),
];
