import type { Kind, Line, DocumentRow } from './sample-api';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

export interface Section {
  key: string;
  title: string;
  tableId: number;
  keys: string[];
  required: string[];
}

const tables = TABLE_ID_CONST.EMBEDDED;
export const sectionLabels: Record<string, string> = {
  schemeName: '方案名称',
  currency: '币种代码',
  exchangeRate: '汇率（元）',
  projectQty: '报价件数',
  schemePrice: '方案单价',
  schemeTotal: '方案总额',
  "materialId": "面辅料",
  "quantity": "单耗",
  "spec": "规格",
  "usageName": "用途",
  "lossRate": "损耗率（%）",
  "lineRemark": "明细备注",
  "operationName": "工序名称",
  "part": "部位",
  "employeeId": "员工",
  "hours": "工时",
  "price": "工价（元）",
  "measurePart": "尺寸部位",
  "measureSize": "尺码",
  "standardValue": "标准尺寸",
  "actualValue": "实测尺寸",
  "tolerance": "允许偏差",
  "packName": "包装名称",
  "packQuantity": "包装数量",
  "packUnit": "包装单位",
  "photoId": "样衣图片",
  "photoCaption": "图片说明",
  "testPart": "实验部位",
  "testColor": "实验颜色",
  "experimentName": "实验项目",
  "verifyDuration": "验证时长",
  "verifyFrequency": "验证次数",
  "verifyResult": "验证结果",
  "handleScheme": "处理方案",
  "handleResult": "处理结果",
  "failureReason": "不合格原因",
  "responsibilityOwner": "责任归属",
  "taskCode": "任务条码",
  "teamName": "派工组",
  "financeTime": "财审时间",
  "closedTime": "关闭时间",
  "revisionCount": "复议次数"
};
export const sectionNumbers = new Set(["quantity","lossRate","price","hours","standardValue","actualValue","tolerance","packQuantity","verifyFrequency","verifyDuration"]);
for (const key of ['exchangeRate', 'projectQty', 'schemePrice', 'schemeTotal']) sectionNumbers.add(key);
const section = (key: string, title: string, tableId: number, keys: string, required: string): Section =>
  ({ key, title, tableId, keys: keys.split(' '), required: required.split(' ') });

const materials = section('materials', '样单用料', tables.SAMPLE_MATERIALS, 'materialId quantity spec usageName lossRate lineRemark', 'materialId quantity');
const crafts = section('crafts', '工序', tables.SAMPLE_CRAFTS, 'operationName part employeeId hours price lineRemark', 'operationName');
const measurements = section('measurements', '客户尺寸', tables.SAMPLE_MEASUREMENTS, 'measurePart measureSize standardValue actualValue tolerance lineRemark', 'measurePart measureSize standardValue');
const packaging = section('packaging', '包装', tables.SAMPLE_PACKAGING, 'packName packQuantity packUnit lineRemark', 'packName packQuantity');
const pictures = section('pictures', '样衣图档', tables.SAMPLE_PICTURES, 'photoId photoCaption lineRemark', 'photoId');
const experiments = section('experiments', '样衣实验', tables.SAMPLE_EXPERIMENTS, 'testPart testColor experimentName verifyDuration verifyFrequency verifyResult handleScheme handleResult failureReason responsibilityOwner lineRemark', 'experimentName verifyResult');

const quoteSections = [
  section('schemes', '币种方案', tables.SAMPLE_QUOTE_SCHEMES, 'schemeName currency exchangeRate projectQty lineRemark', 'schemeName currency exchangeRate projectQty'),
  section('crafts', '报价工序', tables.SAMPLE_QUOTE_CRAFTS, 'operationName part hours quantity price lineRemark', 'operationName'),
  section('pictures', '特殊工艺图', tables.SAMPLE_QUOTE_PICTURES, 'photoId photoCaption lineRemark', 'photoId'),
];

export function sections(kind: Kind): Section[] {
  if (kind === 'quote') return quoteSections;
  if (kind === 'order') return [materials, crafts, measurements, packaging, pictures];
  if (kind === 'review') return [experiments];
  return [];
}

export function sectionRows(doc: DocumentRow | undefined, key: string): Line[] {
  const value = doc?.[key];
  return Array.isArray(value) ? value : [];
}
