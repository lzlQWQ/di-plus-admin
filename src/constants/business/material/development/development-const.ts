import type { useUserStore } from '/@/store/modules/system/user';
import type {
  DevelopmentVO,
  DevelopmentInput,
  DevelopmentPatch,
  DevelopmentSource,
  SourceField,
  TemporaryInput,
  TemporaryPatch,
  DevelopmentColor,
  DevelopmentLine,
  Decision,
  Dimension,
  ReviewState,
  TemporaryVO,
} from '/@/api/business/material/development/development-model';

export const resource = 'materialDevelopment';
export const states = { DRAFT: '待审核', APPROVED: '已审核', CLOSED: '已结案' };
export const actions = { approve: '审核', revoke: '撤审', close: '结案', reopen: '重开' };
export type Action = keyof typeof actions;
export const inputs = {
  name: '开发面料',
  fillDate: '开单日期',
  materialId: '关联面料',
  composition: '材质成分',
  spec: '规格',
  yarnCount: '纱支',
  density: '密度',
  weight: '克重说明',
  technique: '工艺要求',
  demand: '开发需求',
  remark: '备注',
};
export const inputKeys = Object.keys(inputs) as (keyof DevelopmentInput)[];
export const audit = { createByName: '创建人', createTime: '创建时间', updateByName: '更新人', updateTime: '更新时间' };
export const title = { number: '开发单号', status: '状态', ...inputs, ...audit };
export const limits = { name: 120, composition: 200, spec: 100, yarnCount: 80, density: 80, weight: 80 };
export const sourceFields: Record<SourceField, string> = { name: 'name', composition: 'composition', spec: 'specifications', weight: 'gramWeight' };
export const sourceKeys = Object.keys(sourceFields) as SourceField[];
export const temporaryLabels = {
  name: '品名',
  categoryId: '物料分类',
  purchaseUnitId: '采购单位',
  processUnitId: '工艺单位',
  spec: '规格',
  composition: '成分',
  gramWeight: '克重（g/㎡）',
  fabricWidth: '幅宽（cm）',
  colors: '颜色及色号',
  costPrice: '成本价',
};
export const temporaryKeys = Object.keys(temporaryLabels) as (keyof TemporaryInput)[];
export const temporaryRequired: (keyof TemporaryInput)[] = ['name', 'categoryId', 'purchaseUnitId', 'processUnitId'];
export const numericKeys = ['gramWeight', 'fabricWidth', 'costPrice'];
export const decisions: Record<Decision, string> = { lineApprove: '明细审批', lineReject: '明细驳回', archive: '正式入档' };
export const dimensions = {
  QUALITY: { label: '质量', state: 'qualityState', reason: 'qualityReason', reviewer: 'qualityByName', time: 'qualityTime' },
  COLOR: { label: '颜色', state: 'colorState', reason: 'colorReason', reviewer: 'colorByName', time: 'colorTime' },
  PRICE: { label: '价格', state: 'priceState', reason: 'priceReason', reviewer: 'priceByName', time: 'priceTime' },
} as const;
export const dimensionKeys = Object.keys(dimensions) as Dimension[];
export const reviewLabels: Record<ReviewState, string> = { PENDING: '待审', APPROVED: '通过', REJECTED: '驳回' };
export const maxLines = 100;
export const maxColors = 100;
const materialField = (key: keyof TemporaryInput) => (key === 'spec' ? 'specifications' : key);
const aliases: Record<string, string> = { createByName: 'createBy', updateByName: 'updateBy' };
type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;

export function developmentAccess(user: Access) {
  const can = (op: string) => user.permissionsReady && user.hasPermission('material:development:' + op);
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, aliases[key] || key) &&
    (key !== 'materialId' || (user.hasPermission('material:item:query') && ['code', 'name'].every((k) => user.canViewField('materialItem', k))));
  const edit = (row: Partial<DevelopmentVO>) => (row.id ? can('update') && view('status') && row.status === 'DRAFT' : can('add') && can('query'));
  const write = (key: string, row: Partial<DevelopmentVO>) =>
    edit(row) && view(key) && user.canEditField(row.id ? resource : resource + 'Create', key);
  const allow = (op: Action, row?: DevelopmentVO) =>
    !!row &&
    can(op) &&
    view('status') &&
    (op !== 'revoke' || row.revokeAllowed !== false) &&
    row.status === ({ approve: 'DRAFT', revoke: 'APPROVED', close: 'APPROVED', reopen: 'CLOSED' } as const)[op];
  const materialView = (key: string) => can('query') && user.hasPermission('material:item:query') && user.canViewField('materialItem', key);
  const lineView = (key: keyof TemporaryInput) => materialView(materialField(key));
  const lineWrite = (key: keyof TemporaryInput) => lineView(key) && user.canEditField('materialItem', materialField(key));
  const categoryView = () =>
    lineView('categoryId') && user.hasPermission('material:category:query') && ['name', 'code'].some((k) => user.canViewField('materialCategory', k));
  // 分类树按物料类型字典区分面辅料，两个单位选择器也需要字典查看权。既有临时料的其他字段仍可独立维护。
  const canReadDictionary = () => can('query') && user.hasPermission('support:dict:query');
  const temporaryView = (key: keyof TemporaryInput) => {
    if (key === 'categoryId') return categoryView() && canReadDictionary() && user.canViewField('materialCategory', 'kindId');
    if (key === 'purchaseUnitId' || key === 'processUnitId') return lineView(key) && canReadDictionary();
    return lineView(key);
  };
  const canCreateTemporary = () => can('temporary') && view('temporaryCode') && temporaryRequired.every((key) => temporaryView(key) && lineWrite(key));
  const canLines = () => view('lines') && view('temporaryCode') && lineView('name');
  const canChooseTemporary = () => canLines() && ['lines', 'name', 'fillDate'].every((key) => write(key, {}));
  const canManageTemporary = () => can('temporaryEdit') && view('temporaryCode') && lineView('name');
  const canReview = (dimension: Dimension) => {
    const { state } = dimensions[dimension];
    return (
      view(state) &&
      user.canEditField(resource, state) &&
      (dimension !== 'COLOR' || lineView('colors')) &&
      (dimension !== 'PRICE' || lineView('costPrice'))
    );
  };
  const canDecide = (op: Decision, head: Partial<DevelopmentVO>) => {
    if (!head.id || head.version == null || !can(op) || !view('status') || !canLines()) return false;
    if (op === 'archive')
      return (
        head.status === 'DRAFT' &&
        ['archived', 'materialId'].every(view) &&
        user.hasPermission('material:item:add') &&
        categoryView() &&
        temporaryRequired.every(lineWrite)
      );
    return head.status === 'DRAFT' && dimensionKeys.some(canReview);
  };
  return {
    can,
    view,
    write,
    edit,
    allow,
    materialView,
    lineView,
    lineWrite,
    categoryView,
    canReadDictionary,
    temporaryView,
    canCreateTemporary,
    canLines,
    canChooseTemporary,
    canManageTemporary,
    canReview,
    canDecide,
  };
}

export function developmentPatch(draft: Partial<DevelopmentVO>, original: Partial<DevelopmentVO>, write: (k: keyof DevelopmentInput) => boolean) {
  const patch: DevelopmentPatch = {};
  for (const key of inputKeys) {
    if (!write(key) || (draft[key] ?? '') === (original[key] ?? '')) continue;
    patch[key] = draft[key] || null;
  }
  return patch;
}

export const materialLabel = (row: Partial<DevelopmentVO>) => [row.materialCode, row.materialName].filter(Boolean).join(' · ');

// 临时面料只能提交当前表中可写的色号、颜色和自然顺序，不能沿用来源的色行主键。
export const colorPayload = (colors?: DevelopmentColor[]) =>
  (colors ?? []).map((color, sortOrder) => ({ code: color.code?.trim() || '', name: color.name?.trim() || '', sortOrder }));

export function temporaryPatch(draft: Partial<TemporaryInput>, original: Partial<TemporaryInput>, write: (key: keyof TemporaryInput) => boolean) {
  const patch: TemporaryPatch = {};
  for (const key of temporaryKeys) {
    if (!write(key)) continue;
    if (key === 'colors') {
      const values = colorPayload(draft.colors);
      if (JSON.stringify(values) !== JSON.stringify(colorPayload(original.colors))) patch.colors = values.length ? values : null;
    } else {
      const value = draft[key]?.trim() || null;
      if (value !== (original[key]?.trim() || null)) patch[key] = value;
    }
  }
  return patch;
}

/** 仅提取本次勾选且仍可写入的空字段。候选规格和默认标记各自核验来源权限。 */
export function sourcePreview(
  source: DevelopmentSource,
  draft: Partial<DevelopmentInput>,
  writable: (key: SourceField) => boolean,
  visible: (key: string) => boolean,
  selectedSpec?: string
) {
  const available = (key: SourceField) => visible(sourceFields[key]) && writable(key);
  const suggested = available('spec') && visible('defaultSpec') ? source.spec : undefined;
  const specs = available('spec')
    ? [...new Set([suggested, ...(source.specifications ?? [])].filter((value): value is string => !!value?.trim()))]
    : [];
  const rows = sourceKeys.filter(available).map((key) => {
    const proposed = key === 'spec' ? (selectedSpec != null && specs.includes(selectedSpec) ? selectedSpec : suggested) : source[key];
    const current = draft[key];
    const reason = current?.trim()
      ? '保留已填值'
      : !proposed?.trim()
      ? key === 'spec' && specs.length
        ? '请选择规格'
        : '暂无可带入值'
      : proposed.length > limits[key]
      ? '超出长度限制'
      : '';
    return { key, label: inputs[key], current, proposed, reason };
  });
  return { rows, specs, suggested };
}

export function temporaryLine({ id, version, ...fields }: TemporaryVO): DevelopmentLine {
  return { ...fields, temporaryId: id, temporaryVersion: version };
}

export function dimensionIssue(lines: DevelopmentLine[], key: Dimension) {
  const { state } = dimensions[key];
  if (lines.some((line) => line[state] === 'APPROVED')) return '含已通过项';
  if (key === 'QUALITY' && lines.some((line) => line.qualityAvailable !== true)) return '含不可办理项';
  if (lines.some((line) => line[state] !== 'PENDING' && line[state] !== 'REJECTED')) return '状态不可用';
  return '';
}
