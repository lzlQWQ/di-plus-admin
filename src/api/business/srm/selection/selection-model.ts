import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import { useUserStore } from '/@/store/modules/system/user';
import { SRM_RELATION_STATE_ENUM } from '/@/constants/business/srm/relation/relation-const';
import { scoreGrades } from '/@/constants/business/srm/score/score-const';

export const selectionGrades = [...scoreGrades, { value: 'UNRATED', desc: '未定级' }];
export const selectionStates = Object.values(SRM_RELATION_STATE_ENUM);
export const gradeLabel = (value?: string) => selectionGrades.find((g) => g.value === value)?.desc ?? '—';
export const stateLabel = (value?: string) => selectionStates.find((s) => s.value === value)?.desc ?? '—';

function canReadBasis() {
  const user = useUserStore();
  return (
    ['mainName', 'firstName', 'name'].every((key) => user.canViewField('srmDirectory', key)) &&
    user.canViewField('srmScore', 'effectiveGrade') &&
    user.canViewField('srmRelation', 'cooperationState')
  );
}

function canReadPartner(includeFactory: boolean) {
  const user = useUserStore();
  const reference = (kind: 'supplier' | 'factory', resource: string) =>
    user.hasPermission('partner:' + kind + ':query') && user.canViewField(resource, 'code') && user.canViewField(resource, 'name');
  return reference('supplier', 'partnerSupplier') || (includeFactory && reference('factory', 'partnerFactory'));
}
export function canSelect(scene: CandidateQuery['scene']) {
  return useUserStore().hasPermission('srm:selection:select') && canReadPartner(scene === 'BID') && canReadBasis();
}

export function supplierWebsite(value?: string) {
  if (!value) return;
  try {
    const url = new URL(value);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url;
  } catch {
    // 老档案自由文本不应作为可点击地址。
    return;
  }
}

export interface CandidateQuery {
  scene: 'MATERIAL' | 'PURCHASE' | 'BID';
  categoryId?: Id;
  materialCategoryId?: Id;
  itemIds?: string;
  archiveId?: Id;
  keyword?: string;
  grade?: string;
  state?: string;
  sort?: 'code' | 'name' | 'grade' | 'state';
  desc?: boolean;
}
export interface CandidateLine {
  lineNo: number;
  itemId?: Id;
  categoryId: Id;
  mainName: string;
  firstName: string;
  categoryName: string;
  grade: string;
  state: string;
  stateTime?: string;
  restrictionReason?: string;
  explanation?: string;
  stamp: string;
}
export interface Candidate {
  archiveId: Id;
  code: string;
  name: string;
  website?: string;
  grade: string;
  limited: boolean;
  warning: boolean;
  stamp: string;
  lines: CandidateLine[];
}
export interface CandidateResult {
  enabled: boolean;
  strict: boolean;
  candidates: Candidate[];
  conflicts: string[];
}
export interface SupplierChoice extends Candidate {
  confirmed: boolean;
  reason?: string;
}
export interface PickerOptions extends CandidateQuery {
  canConfirm?: boolean;
  canReason?: boolean;
  suggestOnly?: boolean;
}

export type Report = 'DETAIL' | 'RATIO' | 'DISTRIBUTION' | 'EXCEPTION' | 'PARTNERS' | 'HISTORY';
export interface SelectionQuery extends HeaderQuery {
  report: Report;
  editionId?: Id;
  scene?: 'MATERIAL' | 'PURCHASE';
  sourceId?: Id;
  lineId?: Id;
  groupBy?: 'TOTAL' | 'FIRST' | 'CATEGORY';
  mainName?: string;
  firstName?: string;
  categoryId?: Id;
  categoryName?: string;
  archiveId?: Id;
  grade?: string;
  state?: string;
  startDate?: string;
  endDate?: string;
  departmentId?: Id;
  importance?: number;
  pageNum: number;
  pageSize: number;
}

export interface SelectionEdition {
  id: Id;
  report: 'DETAIL' | 'RATIO' | 'DISTRIBUTION';
  createTime: string;
  scene?: SelectionQuery['scene'];
  groupBy?: SelectionQuery['groupBy'];
  startDate?: string;
  endDate?: string;
}

export interface SelectionRow {
  id?: Id;
  scene?: SelectionQuery['scene'];
  event?: string;
  sourceId?: Id;
  sourceNo?: string;
  lineId?: Id;
  itemId?: Id;
  itemCode?: string;
  itemName?: string;
  archiveId?: Id;
  archiveCode?: string;
  archiveName?: string;
  categoryId?: Id;
  mainName?: string;
  firstName?: string;
  categoryName?: string;
  grade?: string;
  state?: string;
  operatorName?: string;
  departmentName?: string;
  occurTime?: string;
  reason?: string;
  confirmed?: boolean;
  qualityCount?: number;
  exception?: string;
  ruleId?: Id;
  scoreVersion?: number;
  totalCount?: number;
  missedCount?: number;
  unratedCount?: number;
  improvableCount?: number;
  ratio?: string;
  importance?: number;
  supplierCount?: number;
  uniqueCount?: number;
}

export const reportPermission: Record<Report, string> = {
  DETAIL: 'srm:selection:query',
  HISTORY: 'srm:selection:query',
  EXCEPTION: 'srm:selection:query',
  RATIO: 'srm:selection:ratio',
  DISTRIBUTION: 'srm:selection:distribution',
  PARTNERS: 'srm:selection:distribution',
};
// 与服务端 sourceScope 的两种档案身份一致，一方无权时不阻断另一方。
function canReadSource(scene: SelectionQuery['scene']) {
  const user = useUserStore();
  return ['fabric', 'accessory'].some((kind) => {
    const entry = kind === 'fabric' ? 'item' : 'accessory';
    const material = kind === 'fabric' ? 'materialItem' : 'materialAccessory';
    const order = kind + 'Purchase';
    if (!user.hasPermission('material:' + entry + ':query') || !['code', 'name', 'categoryId'].every((key) => user.canViewField(material, key)))
      return false;
    if (scene !== 'PURCHASE' && user.canViewField(material, 'supplierName')) return true;
    return (
      scene !== 'MATERIAL' &&
      user.hasPermission('order:' + kind + 'purchase:query') &&
      ['partyId', 'lines', 'orderNo'].every((key) => user.canViewField(order, key)) &&
      ['itemId', 'itemCode', 'itemName'].every((key) => user.canViewField(order + 'Line', key))
    );
  });
}
export function canReadReport(report: Report, groupBy?: SelectionQuery['groupBy'], scene?: SelectionQuery['scene']) {
  const user = useUserStore();
  if (!user.permissionsReady || !user.hasPermission(reportPermission[report]) || !canReadBasis()) return false;
  const distribution = report === 'DISTRIBUTION' || report === 'PARTNERS';
  if (!canReadPartner(distribution) || (!distribution && !canReadSource(report === 'RATIO' ? 'PURCHASE' : scene))) return false;
  const view = (key: string) => user.canViewField('srmSelection', key);
  const path = ['mainName', 'firstName', 'categoryId', 'categoryName'];
  if (report === 'RATIO') {
    if (!['grade', 'totalCount', 'missedCount', 'ratio'].every(view)) return false;
    if (groupBy === 'CATEGORY') return path.every(view);
    return groupBy !== 'FIRST' || path.slice(0, 2).every(view);
  }
  if (report === 'DISTRIBUTION') return [...path, 'grade', 'supplierCount', 'uniqueCount'].every(view);
  if (report === 'PARTNERS') return [...path, 'grade'].every(view);
  if (report === 'DETAIL') return view('grade');
  if (report === 'EXCEPTION') return view('exception');
  return report !== 'HISTORY' || view('sourceId');
}
export function canReadEditions(query: Pick<SelectionQuery, 'report' | 'groupBy' | 'scene'>) {
  const user = useUserStore();
  return (
    user.hasPermission('srm:selection:editions') &&
    user.canViewField('srmSelection', 'occurTime') &&
    canReadReport(query.report, query.groupBy, query.scene)
  );
}
export function drillQuery(parent: SelectionQuery, row: SelectionRow): SelectionQuery | undefined {
  const user = useUserStore();
  const view = (key: string) => user.canViewField('srmSelection', key);
  if (!canReadReport(parent.report, parent.groupBy, parent.scene)) return;
  if (parent.editionId && !canReadEditions(parent)) return;
  const page = { pageNum: 1, pageSize: parent.pageSize, ...(parent.editionId ? { editionId: parent.editionId } : {}) };
  // 同一分类在不同业务发生时间可能更名。按封存时的完整路径下钻，缺失任一分组列时不扩大查询。
  const { mainName, firstName, categoryId, categoryName } = row;
  const category = mainName && firstName && categoryId && categoryName ? { mainName, firstName, categoryId, categoryName } : undefined;
  if (parent.editionId && parent.report === 'RATIO' && canReadReport('DETAIL', undefined, 'PURCHASE')) {
    const details: SelectionQuery = { ...page, report: 'DETAIL', scene: 'PURCHASE' };
    if (parent.groupBy === 'CATEGORY') return category ? { ...details, ...category } : undefined;
    if (parent.groupBy === 'FIRST') return mainName && firstName ? { ...details, mainName, firstName } : undefined;
    return parent.groupBy === 'TOTAL' ? details : undefined;
  }
  if (parent.report === 'DISTRIBUTION' && row.categoryId && row.grade && view('categoryId') && view('grade')) {
    if (parent.editionId && !category) return;
    return {
      ...page,
      report: 'PARTNERS',
      ...(parent.editionId ? category : { categoryId: row.categoryId }),
      grade: row.grade,
      state: parent.state,
      importance: parent.importance,
      archiveId: parent.archiveId,
    };
  }
  if (!parent.editionId && (parent.report === 'DETAIL' || parent.report === 'EXCEPTION') && parent.scene && row.sourceId && view('sourceId')) {
    return { ...page, report: 'HISTORY', scene: parent.scene, sourceId: row.sourceId, lineId: view('lineId') ? row.lineId : undefined };
  }
}
