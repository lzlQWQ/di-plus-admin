import type { FieldSpec, CatalogColumn } from '/@/components/business/product/catalog';

export const fields: FieldSpec[] = [
  { key: 'name', title: '换算名称', required: true },
  { key: 'purchaseUnitId', title: '采购单位', required: true },
  { key: 'processUnitId', title: '工艺单位', required: true },
  { key: 'byWeight', title: '按克重幅宽换算' },
  { key: 'purchaseQty', title: '采购数量' },
  { key: 'processQty', title: '工艺数量' },
  { key: 'remark', title: '备注' },
];

export const columns: CatalogColumn[] = [
  { dataIndex: 'name', title: '换算名称', width: 220 },
  { dataIndex: 'sortOrder', title: '排序号', width: 100 },
  { dataIndex: 'purchaseUnitId', title: '采购单位', width: 150 },
  { dataIndex: 'processUnitId', title: '工艺单位', width: 150 },
  { dataIndex: 'byWeight', title: '按克重幅宽换算', width: 150 },
  { dataIndex: 'purchaseQty', title: '采购数量', width: 150 },
  { dataIndex: 'processQty', title: '工艺数量', width: 150 },
  { dataIndex: 'remark', title: '备注', width: 220, ellipsis: true },
  { dataIndex: 'disabledFlag', title: '状态', width: 150 },
];

/** 点击示例只填入草稿，仍以单位字典主键和服务端校验为准。 */
export const presets = [
  { label: '码转米', purchase: '码', process: '米', factor: '0.9144' },
  { label: '米转厘米', purchase: '米', process: '厘米', factor: '100' },
  { label: '公斤转克', purchase: '公斤', process: '克', factor: '1000' },
  { label: '打转件', purchase: '打', process: '件', factor: '12' },
  { label: '公斤转米（按克重）', purchase: '公斤', process: '米', factor: undefined },
  { label: '公斤转码（按克重）', purchase: '公斤', process: '码', factor: undefined },
  { label: '磅转米（按克重）', purchase: '磅', process: '米', factor: undefined },
  { label: '磅转码（按克重）', purchase: '磅', process: '码', factor: undefined },
  { label: '公斤转平方米', purchase: '公斤', process: '平方米', factor: undefined },
] as const;
