import type { FieldSpec, CatalogColumn } from '/@/components/business/product/catalog';

export const fields: FieldSpec[] = [
  { key: 'code', title: '分类编码' },
  { key: 'name', title: '分类名称', required: true },
  { key: 'parentId', title: '上级分类' },
  { key: 'kindId', title: '物料类型', required: true },
  { key: 'sortOrder', title: '排序号' },
  { key: 'inspectionFree', title: '免检' },
  { key: 'shelfLife', title: '保质期（天）' },
  { key: 'remark', title: '备注' },
];

export const columns: CatalogColumn[] = [
  { dataIndex: 'code', title: '分类编码', width: 150 },
  { dataIndex: 'name', title: '分类名称', width: 220 },
  { dataIndex: 'kindId', title: '物料类型', width: 150 },
  { dataIndex: 'sortOrder', title: '排序号', width: 150 },
  { dataIndex: 'inspectionFree', title: '免检', width: 150 },
  { dataIndex: 'shelfLife', title: '保质期（天）', width: 150 },
  { dataIndex: 'remark', title: '备注', width: 220, ellipsis: true },
  { dataIndex: 'disabledFlag', title: '状态', width: 150 },
];
