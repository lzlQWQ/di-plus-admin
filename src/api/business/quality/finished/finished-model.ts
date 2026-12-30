import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Action = 'approve' | 'unapprove' | 'void';
export type Kind = 'SIZE' | 'MATERIAL' | 'CRAFT' | 'RESULT';
export type ResultStatus = 'PASS' | 'FAIL' | 'PENDING' | 'NA';
export interface InspectionLine {
  id?: Id;
  sourceKey?: string;
  criterionId?: Id;
  criterionVersion?: number;
  newResult?: boolean;
  resultStatus?: ResultStatus;
  resultImages?: string;
  resultFiles?: UploadPreviewFile[];
  kind?: Kind;
  label?: string;
  standard?: string;
  tolerance?: string;
  actual?: string | null;
  craftPosition?: string;
  craftImages?: string;
  craftFiles?: UploadPreviewFile[];
  bomInspected?: boolean;
  priorBomInspected?: boolean;
  washActual?: string | null;
  washStandard?: string;
  negativeTolerance?: string;
  minorDefects?: string | number | null;
  majorDefects?: string | number | null;
  qualified?: boolean;
  note?: string;
  rowExtensions?: Values;
}
export interface Inspection {
  readonly itemId?: Id;
  readonly productionId?: Id;
  id: Id;
  version: number;
  number?: string;
  status?: string;
  date?: string;
  mpsId?: Id;
  mpsLineId?: Id;
  pendingResult?: boolean;
  approvedName?: string;
  approvedAt?: string;
  mpsVersion?: number;
  sampleVersion?: number;
  gradeVersion?: number;
  sampleId?: Id;
  sampleLineId?: Id;
  sampleNo?: string;
  inspectionStage?: 'EARLY' | 'MIDDLE' | 'FINAL';
  minorQty?: string | number | null;
  majorQty?: string | number | null;
  mpsNo?: string;
  productionNo?: string;
  itemCode?: string;
  itemName?: string;
  po?: string;
  color?: string;
  sizeName?: string;
  lineQuantity?: string;
  availableQty?: number;
  batchQty?: string | number | null;
  inspectionQty?: string | number | null;
  badQty?: string | number | null;
  goodQty?: number;
  passed?: boolean;
  parentId?: Id;
  parentNo?: string;
  planId?: Id;
  planName?: string;
  requirement?: string;
  defect?: string;
  defectImages?: string;
  defectFiles?: UploadPreviewFile[];
  prenatalImages?: string;
  prenatalFiles?: UploadPreviewFile[];
  hasPrenatal?: boolean;
  remark?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
  lines?: InspectionLine[];
}
export type Source = { sampleId: Id; sampleLineId: Id } | { mpsId: Id; mpsLineId: Id } | { parentId: Id; parentVersion: number };
export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  mpsId?: Id;
  sampleId?: Id;
  parentId?: Id;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
  hasPrenatal?: boolean;
  groupByMps?: boolean;
}

export const path = '/business/quality/finished/list';
export const resource = 'finishedInspection';
export const permission = 'quality:finished:';
export const requiredFields = ['date', 'batchQty', 'inspectionQty', 'badQty'] as const;
export const sourceFields = ['mpsId', 'mpsLineId'] as const;
export const sampleFields = ['sampleId', 'sampleLineId'] as const;
export const headerInputs = [
  ...requiredFields,
  'inspectionStage',
  'minorQty',
  'majorQty',
  'defect',
  'defectImages',
  'prenatalImages',
  'remark',
] as const;
export const lineInputs = [
  'actual',
  'washActual',
  'minorDefects',
  'majorDefects',
  'resultStatus',
  'resultImages',
  'craftPosition',
  'craftImages',
  'bomInspected',
  'qualified',
  'note',
] as const;
export const lineFields = ['kind', 'criterionId', 'label', 'standard', 'tolerance', 'negativeTolerance', 'washStandard', ...lineInputs] as const;

export function finishedAccess(
  user: Pick<
    ReturnType<typeof import('/@/store/modules/system/user').useUserStore>,
    'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'
  >
) {
  const can = (op: string) =>
    user.permissionsReady && user.hasPermission(permission + 'query') && (op === 'query' || user.hasPermission(permission + op));
  const view = (key: string): boolean => {
    if (!can('query') || !user.canViewField(resource, key)) return false;
    if (key === 'criterionId')
      return (
        view('lines') &&
        user.hasPermission('quality:criterion:query') &&
        ['name', 'kind', 'parentId', 'disabledFlag', 'accepted'].every((field) => user.canViewField('qualityCriterion', field))
      );
    if (key === 'resultStatus' || key === 'resultImages') return view('criterionId');
    if (lineFields.some((field) => field === key)) return view('lines');
    switch (key) {
      case 'hasPrenatal':
        return view('prenatalImages');
      case 'priorBomInspected':
        return view('bomInspected') && view('status');
      case 'availableQty':
        return view('lineQuantity') && view('batchQty');
      case 'goodQty':
        return view('inspectionQty') && view('badQty');
      case 'passed':
        return view('badQty') && view('qualified');
      case 'parentNo':
        return view('parentId') && view('number');
      case 'planId':
        return user.hasPermission('quality:plan:query') && user.canViewField('qualityPlan', 'kind');
      case 'planName':
        return view('planId') && user.canViewField('qualityPlan', 'name');
      case 'requirement':
        return view('planId') && user.canViewField('qualityPlan', 'requirement');
      default:
        return true;
    }
  };
  const write = (key: string, mode: 'add' | 'recheck' | 'update'): boolean => {
    if (!can(mode) || !view(key) || !user.canEditField(resource + (mode === 'update' ? '' : 'Create'), key)) return false;
    if (key === 'date') return mode !== 'update';
    if ([...sourceFields, ...sampleFields].some((field) => field === key)) return mode === 'add';
    if (key === 'criterionId' || lineInputs.some((field) => field === key)) return write('lines', mode);
    return key === 'lines' || headerInputs.some((field) => field === key);
  };
  const sourceVisible = () =>
    sourceFields.every(view) &&
    user.hasPermission('mps:order:query') &&
    ['number', 'productionLineId'].every((key) => user.canViewField('mpsOrder', key));
  const mayPreview = () => sourceVisible() && user.canViewField('productionOrder', 'partyId');
  const sampleVisible = () =>
    sampleFields.every(view) &&
    user.hasPermission('sample:order:query') &&
    user.hasPermission('product:item:query') &&
    ['number', 'status', 'lines', 'quantity', 'styleId'].every((key) => user.canViewField('sampleOrder', key)) &&
    ['code', 'name'].every((key) => user.canViewField('productItem', key));
  const samplePreview = () =>
    sampleVisible() &&
    user.canViewField('sampleOrder', 'customerId') &&
    user.hasPermission('customer:archive:query') &&
    user.canViewField('customer', 'name') &&
    user.canViewField('sampleOrder', 'size') &&
    user.canViewField('productItem', 'sizes');
  const missing = (mode: 'add' | 'recheck', sample = false) => [
    ...['status', 'lineQuantity'].filter((key) => !view(key)),
    ...[...requiredFields, ...(mode === 'add' ? (sample ? sampleFields : sourceFields) : [])].filter((key) => !write(key, mode)),
  ];
  const recheck = (record?: Inspection) =>
    !!record?.id &&
    record.version != null &&
    record.status === 'APPROVED' &&
    record.passed === false &&
    can('recheck') &&
    (record.sampleId ? samplePreview() : mayPreview()) &&
    ['status', 'passed', 'parentId', 'inspectionQty', 'badQty'].every(view);
  return { can, view, write, missing, recheck, sourceVisible, mayPreview, sampleVisible, samplePreview };
}
