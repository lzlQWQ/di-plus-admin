import dayjs from 'dayjs';
import { SRM_RELATION_STATE_ENUM } from '/@/constants/business/srm/relation/relation-const';
import type { Batch, MigrationObject, ScoreKey, SourceLine } from '/@/api/business/srm/migration/migration-model';

export const resource = 'srmMigration';
export const SRM_MIGRATION_SOURCE_ENUM = {
  WEAVER: { value: 'WEAVER', desc: '泛微' },
  YIZHI: { value: 'YIZHI', desc: '旧衣智' },
};
export const SRM_MIGRATION_OBJECT_ENUM = {
  CATEGORY: { value: 'CATEGORY', desc: '供货分类' },
  PERSON: { value: 'PERSON', desc: '人员映射' },
  SUPPLIER: { value: 'SUPPLIER', desc: '供应商' },
  FACTORY: { value: 'FACTORY', desc: '加工厂' },
  ACCOUNT: { value: 'ACCOUNT', desc: '收款账户' },
  RELATION: { value: 'RELATION', desc: '供货组合' },
  MATERIAL: { value: 'MATERIAL', desc: '供货物料' },
  SCORE: { value: 'SCORE', desc: '历史评分' },
  HISTORY: { value: 'HISTORY', desc: '历史凭据' },
  RECONCILE: { value: 'RECONCILE', desc: '旧衣智差异' },
};
export const SRM_MIGRATION_STATE_ENUM = {
  CHECKED: { value: 'CHECKED', desc: '已预检', color: 'processing' },
  IMPORTED: { value: 'IMPORTED', desc: '已确认', color: 'success' },
};
export const SRM_MIGRATION_RESULT_ENUM = {
  READY: { value: 'READY', desc: '待确认', color: 'processing' },
  FAILED: { value: 'FAILED', desc: '异常', color: 'error' },
  SKIPPED: { value: 'SKIPPED', desc: '已跳过', color: 'default' },
  SUCCESS: { value: 'SUCCESS', desc: '成功', color: 'success' },
};
export default { SRM_MIGRATION_SOURCE_ENUM, SRM_MIGRATION_OBJECT_ENUM, SRM_MIGRATION_STATE_ENUM, SRM_MIGRATION_RESULT_ENUM };

export const batchLabels = {
  batchNo: '来源批次号',
  sourceSystem: '来源系统',
  objectType: '对象类型',
  state: '批次状态',
  totalCount: '来源行数',
  successCount: '成功',
  skipCount: '跳过',
  failCount: '异常',
  cutoffTime: '增量截止时间',
  templateVersion: '模板版本',
  createTime: '登记时间',
};
export const lineLabels = {
  lineNo: '行号',
  result: '处理结果',
  difference: '逐行差异及核对意见',
  pendingSync: '待同步',
  reason: '跳过原因',
  invoiceAbility: '核定开票能力',
};
export const sourceLabels = {
  sourceId: '源业务键',
  sourceTime: '源更新时间',
  targetId: '目标ID',
  archiveId: '档案ID',
  categoryId: '规范分类ID',
  ownerId: '维护人ID',
  code: '原编码',
  name: '原名称',
  mainName: '主分类',
  firstName: '一级分类',
  primaryFlag: '是否主要',
  cooperationState: '原合作状态',
  grade: '原等级',
  invoice: '原开票值',
  evidence: '凭据编号',
  scores: '原始分项',
  unreadable: '不可读',
  wholeOnly: '仅整档状态',
  erpId: '外部编号',
  creditCode: '信用代码',
  purchaseUnitText: '原采购单位',
  categoryAlias: '原分类别名',
};
const scoreLabels: Record<ScoreKey, string> = {
  ypjq: '样品交期',
  sjjg: '设计价格',
  pz: '品质',
  kfnl: '开发能力',
  zl: '质量',
  jq: '交期',
  scjg: '生产价格',
  cnbz: '产能保障',
  xyph: '响应与配合',
  sclhx: '生产灵活性',
};
export const required = ['batchNo', 'sourceSystem', 'objectType', 'templateVersion', 'cutoffTime', 'lines', 'sourceId', 'sourceTime'] as const;
const objectColumns: Record<MigrationObject, (keyof SourceLine)[]> = {
  CATEGORY: ['targetId', 'mainName', 'firstName', 'name', 'code'],
  PERSON: ['targetId', 'code'],
  SUPPLIER: ['targetId', 'code', 'name', 'erpId', 'creditCode', 'invoice'],
  FACTORY: ['targetId', 'code', 'name', 'erpId', 'creditCode', 'invoice'],
  ACCOUNT: ['targetId', 'archiveId'],
  RELATION: ['archiveId', 'categoryId', 'ownerId', 'primaryFlag', 'cooperationState'],
  MATERIAL: ['targetId', 'archiveId', 'categoryId', 'mainName', 'purchaseUnitText', 'categoryAlias'],
  SCORE: ['targetId', 'archiveId', 'categoryId', 'scores'],
  HISTORY: ['archiveId', 'categoryId', 'code', 'name', 'grade', 'cooperationState'],
  RECONCILE: ['archiveId', 'categoryId', 'categoryAlias', 'code', 'name', 'grade', 'cooperationState', 'wholeOnly'],
};
export const guidance: Record<MigrationObject, string> = {
  CATEGORY: '按主分类、一级、二级名称和原编码核对目标分类，保留原长码。',
  PERSON: '目标为 DI Plus 员工，原编码填登录名。重名和离职人员须人工核实。',
  SUPPLIER: '核对供应商身份与外部编号，原开票值填 0 或 1。缺证据的默认 0 需财务确认。',
  FACTORY: '核对加工厂身份，不合并同名供应商。原开票值填 0 或 1。',
  ACCOUNT: '只填账户与档案的对应标识和凭据编号。请勿粘贴银行账号、证件或附件。',
  RELATION: '同一档案的组合一次提交，恰有一条主要分类。维护人须先完成映射。',
  MATERIAL: '目标为物料，档案为供方。主分类填面料或辅料，保留原采购单位和别名。',
  SCORE: '目标为组合。须提供十项原分及审批凭据编号，每项 0 至 10 分，最多一位小数。缺项请用历史凭据归档。',
  HISTORY: '仅归档有凭据的历史记录，不从历史单值推算分项。',
  RECONCILE: '只读对账。原分类别名填旧二级分类名，原等级填主要组合等级。旧系统只支持整档状态时标记“仅整档状态”。',
};
type SourceKey = keyof SourceLine;
interface InputColumn {
  key: SourceKey;
  label: string;
  score?: ScoreKey;
}
export function inputColumns(type: MigrationObject, allowed: (key: string) => boolean): InputColumn[] {
  const keys: SourceKey[] = ['sourceId', 'sourceTime', ...objectColumns[type], 'evidence', 'unreadable'];
  return keys
    .filter(allowed)
    .flatMap<InputColumn>((key) =>
      key === 'scores'
        ? (Object.keys(scoreLabels) as ScoreKey[]).map((score) => ({ key, score, label: scoreLabels[score] }))
        : [{ key, label: sourceLabels[key] }]
    );
}

// 来源表以列名定位。禁止多余列静默错位、越权列透传和主键被浮点转换。
export function parseSource(text: string, columns: InputColumn[]): { lines: SourceLine[]; issue?: string } {
  const fail = (issue: string) => ({ lines: [], issue });
  const rows = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '')
    .split('\n');
  if (rows.length < 2 || rows.length > 501) return fail('请粘贴表头和 1 至 500 行来源数据。');
  const names = rows[0].split('\t');
  const fields = names.map((name) => columns.find((col) => col.label === name));
  if (
    fields.some((col) => !col) ||
    new Set(names).size !== names.length ||
    !['sourceId', 'sourceTime'].every((key) => fields.some((col) => col?.key === key))
  )
    return fail('表头缺少源业务键或源更新时间，或含重复、无权或不属于当前对象的列。请重新复制表头。');
  const lines: SourceLine[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i].split('\t');
    if (cells.length !== fields.length) return fail('第 ' + i + ' 条数据列数与表头不一致。请保留空白单元格。');
    const line: SourceLine = {};
    for (const [index, value] of cells.entries()) {
      if (value === '') continue;
      const { key, score, label } = fields[index]!;
      if (key === 'sourceTime' && (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value) || dayjs(value).format('YYYY-MM-DD HH:mm:ss') !== value))
        return fail('第 ' + i + ' 条的源更新时间无效，请按 YYYY-MM-DD HH:mm:ss 填写。');
      if (['targetId', 'archiveId', 'categoryId', 'ownerId'].includes(key) && !/^[1-9]\d{0,18}$/.test(value))
        return fail('第 ' + i + ' 条的“' + label + '”须为正整数，请保留完整文本，勿使用科学计数法。');
      if (score) {
        if (!/^-?\d+(\.\d+)?$/.test(value)) return fail('第 ' + i + ' 条的“' + label + '”须为十进制数或留空。');
        (line.scores ??= {})[score] = value;
      } else if (key === 'unreadable' || key === 'wholeOnly' || key === 'primaryFlag') {
        if (!['是', '否', '0', '1'].includes(value)) return fail('第 ' + i + ' 条的“' + label + '”请填是、否、1 或 0。');
        line[key] = value === '是' || value === '1';
      } else if (key === 'cooperationState') {
        // 已登记的中文名称对应唯一状态。其他来源原文保留，由预检报告差异。
        line.cooperationState = Object.values(SRM_RELATION_STATE_ENUM).find((item) => item.desc === value)?.value ?? value;
      } else if (key !== 'scores') line[key] = value;
    }
    // 缺项、不可读、重复仍交给预检登记，保留行号和批次总量。
    lines.push(line);
  }
  return { lines };
}

export function sourceText(source: SourceLine | undefined, key: SourceKey) {
  const value = source?.[key];
  if (key === 'cooperationState') return Object.values(SRM_RELATION_STATE_ENUM).find((item) => item.value === value)?.desc ?? value;
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (value && typeof value === 'object')
    return (Object.keys(scoreLabels) as ScoreKey[])
      .filter((k) => value[k] != null)
      .map((k) => scoreLabels[k] + ' ' + value[k])
      .join('、');
  return value;
}
export function checkBalance(batch: Batch) {
  const { totalCount, successCount, skipCount, failCount } = batch;
  if (totalCount == null || successCount == null || skipCount == null || failCount == null) return;
  return totalCount === successCount + skipCount + failCount;
}
