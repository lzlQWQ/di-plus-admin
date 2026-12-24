/** 库位表单、排序及导入列 @author lzl */
import type { LocationAddDTO, LocationImportDTO } from '/@/api/business/basic/location/location-model';
import type { ExcelImportColumn } from '/@/components/support/excel-import/types';

export const LOCATION_ORDER_ENUM = {
  CODE: { value: 'code', desc: '编码' },
  ID: { value: 'id', desc: 'ID' },
  NATURAL: { value: 'natural', desc: '自然顺序' },
};
export const locationLabels = {
  warehouseId: '所属仓库',
  code: '编码',
  name: '名称',
  customerIds: '客户',
  enabled: '状态',
  isEmptyBox: '是否空箱',
  replenishEmptyBox: '是否补空箱',
  boxBackToWarehouse: '料箱回库',
  capacityQty: '容量',
  accessoryIds: '物料',
  shelfNo: '货架号',
  layerNo: '层号',
  layerHeight: '层高',
} satisfies Record<keyof LocationAddDTO, string>;

export const locationColumns = [
  { dataIndex: 'code', title: '库位编码', width: 152 },
  { dataIndex: 'name', title: '库位名称', width: 195 },
  { dataIndex: 'enabled', title: '状态', width: 88 },
  { dataIndex: 'isEmptyBox', title: '是否空箱', width: 100 },
  { dataIndex: 'capacityQty', title: '容量', width: 95 },
  { dataIndex: 'shelfNo', title: '货架号', width: 95 },
  { dataIndex: 'layerNo', title: '层号', width: 95 },
  { dataIndex: 'layerHeight', title: '层高', width: 95 },
  { dataIndex: 'replenishEmptyBox', title: '是否补空箱', width: 115 },
  { dataIndex: 'boxBackToWarehouse', title: '料箱回库', width: 105 },
  { dataIndex: 'customers', field: 'customerIds', title: '客户', width: 180 },
  { dataIndex: 'accessories', field: 'accessoryIds', title: '物料', width: 180 },
  { dataIndex: 'createByName', title: '创建人', field: 'createBy', width: 112 },
  { dataIndex: 'createTime', title: '创建时间', width: 172 },
  { dataIndex: 'updateByName', title: '修改人', field: 'updateBy', width: 112 },
  { dataIndex: 'updateTime', title: '修改时间', width: 172 },
].map((column) => ({ ...column, headerQuery: 'resize' as const, ellipsis: true }));
export const locationImportColumns: ExcelImportColumn<LocationImportDTO>[] = [
  { field: 'warehouseCode', title: '仓库编码' },
  { field: 'warehouseName', title: '仓库名称' },
  { field: 'code', title: '库位编码' },
  { field: 'name', title: '库位名称' },
  { field: 'enabled', title: '是否启用' },
  { field: 'isEmptyBox', title: '是否空箱' },
  { field: 'replenishEmptyBox', title: '是否补空箱' },
  { field: 'shelfNo', title: '货架号' },
  { field: 'layerNo', title: '层号' },
  { field: 'layerHeight', title: '层高' },
];
