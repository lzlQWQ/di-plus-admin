import type { DocumentRow, Line } from '../cooperation/cooperation-api';

/** 原单和配码版本分别核对。所有主键以字符串保留，不按款色码合并行。 */
export type SampleRef = { id: string; version: number };
export type ProcessingSource = SampleRef & {
  number: string;
  styleId: string;
  styleName: string;
  factoryId?: string;
  factoryName?: string;
  dueDate: string;
  lines: (SampleRef & { color: string; size: string; quantity: string })[];
};
export type ProcessingRequest = SampleRef & { lines: SampleRef[]; draft: DocumentRow };

interface Actor {
  permissionsReady: boolean;
  hasPermission(key: string): boolean;
  canViewField(resource: string, key: string): boolean;
  canEditField(resource: string, key: string): boolean;
}

/** 列表按钮与打开、提交、回读共用真实权限。外协字段继续由原字段函数检查关联权限。 */
export function canTransferProcessing(actor: Actor, view: (key: string) => boolean) {
  return actor.permissionsReady && [
    'sample:order:query', 'sample:order:transferProcess', 'cooperation:process:query', 'cooperation:process:add',
    'cooperation:process:transfer', 'process:outsource:query', 'partner:factory:query', 'product:item:query',
  ].every(key => actor.hasPermission(key)) &&
    ['number', 'status', 'styleId', 'dueDate', 'factoryId', 'lines', 'color', 'size', 'quantity']
      .every(key => actor.canViewField('sampleOrder', key)) &&
    view('sampleOrderId') && view('status') &&
    ['date', 'dueDate', 'processId', 'factoryId', 'lines', 'lineType', 'styleId', 'color', 'size', 'quantity']
      .every(key => view(key) && actor.canEditField('cooperationProcessCreate', key));
}

const key = (x: unknown): x is string =>
  typeof x === 'string' && /^[1-9]\d{0,18}$/.test(x) && BigInt(x) <= 9223372036854775807n;
const text = (x: unknown): x is string => typeof x === 'string' && !!x.trim();
const valid = (x: SampleRef | undefined) => !!x && key(x.id) && Number.isSafeInteger(x.version) && x.version >= 0;
const decimal = (x: unknown) => {
  if (typeof x !== 'string' || !/^\d{1,18}(\.\d{1,8})?$/.test(x)) return;
  const [whole, fraction = ''] = x.split('.');
  return BigInt(whole + fraction.padEnd(8, '0'));
};
const sameNumber = (x: unknown, y: unknown) => decimal(x) != null && decimal(x) === decimal(y);

function complete(source: ProcessingSource) {
  const seen = new Set<string>();
  if (!valid(source) || !key(source.styleId) || !text(source.styleName) || !text(source.number) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(source.dueDate) ||
      (source.factoryId != null ? !key(source.factoryId) || !text(source.factoryName) : !!source.factoryName) ||
      !Array.isArray(source.lines) || !source.lines.length || source.lines.length > 500) return false;
  return source.lines.every(line => {
    if (!valid(line) || seen.has(line.id) || !text(line.color) || !text(line.size) || (decimal(line.quantity) ?? 0n) <= 0n) return false;
    seen.add(line.id);
    return true;
  });
}

/** 只带入原工厂、有效交期和全部配码。过期交期留给用户重新填写，不复制价格、客户或样单扩展。 */
export function sampleDraft(source: ProcessingSource | undefined, selected: SampleRef, date: string): DocumentRow | undefined {
  if (!source || !complete(source) || source.id !== selected.id || source.version !== selected.version) return;
  return {
    date,
    dueDate: source.dueDate >= date ? source.dueDate : undefined,
    factoryId: source.factoryId,
    factoryName: source.factoryName,
    lines: source.lines.map(({ color, size, quantity }) => ({
      lineType: 'OUTPUT', styleId: source.styleId, styleName: source.styleName, color, size, quantity,
    })),
  };
}

/** 外层主键只来源于预览，向内层提交原加工单表单允许的变更。投入的原料行不消耗配码。 */
export function processingRequest(source: ProcessingSource, draft: DocumentRow): ProcessingRequest | undefined {
  if (!complete(source) || draft.id != null || draft.version != null || !key(draft.processId) || !key(draft.factoryId) ||
      !text(draft.date) || !text(draft.dueDate) || draft.dueDate < draft.date ||
      (source.factoryId && source.factoryId !== draft.factoryId) ||
      ['sampleOrderId', 'sampleOrderVersion', 'productionId', 'mpsId', 'sourceId', 'autoTriggerId'].some(field => field in draft) ||
      !Array.isArray(draft.lines) || draft.lines.length > 500) return;
  let index = 0;
  for (const row of draft.lines) {
    if (!row || ['id', 'sampleLineId', 'sampleLineVersion', 'productionLineId', 'sourceLineId', 'sourceBomId'].some(field => field in row)) return;
    if (row.lineType === 'BOM') {
      if (!key(row.materialId) || (decimal(row.quantity) ?? 0n) <= 0n) return;
      continue;
    }
    const original = source.lines[index++];
    if (row.lineType !== 'OUTPUT' || !original || row.styleId !== source.styleId || row.color !== original.color ||
        row.size !== original.size || !sameNumber(row.quantity, original.quantity)) return;
  }
  if (index !== source.lines.length) return;
  return { id: source.id, version: source.version, lines: source.lines.map(({ id, version }) => ({ id, version })), draft };
}

/** 按实际发出的业务字段回读。扩展值只比较本次提交的键，允许服务器补入设计默认值。 */
function equalValues(sent: Line, actual: Line, ignored: string[]) {
  return Object.keys(sent).filter(field => !ignored.includes(field)).every(field => {
    if (['extensions', 'rowExtensions'].includes(field)) {
      const values = sent[field] as Record<string, string[]> | undefined;
      const result = actual[field] as Record<string, string[]> | undefined;
      return Object.entries(values ?? {}).every(([name, list]) =>
        JSON.stringify(list ?? []) === JSON.stringify(result?.[name] ?? []));
    }
    if (['price', 'extraFee', 'quantity'].includes(field) && sent[field] != null) return sameNumber(sent[field], actual[field]);
    return (sent[field] ?? '') === (actual[field] ?? '');
  });
}

/** 回执不足、跨单或漏行均须回列表人工核对，不能用原草稿重试。 */
export function matchesProcessingDraft(saved: DocumentRow | undefined, id: string, source: ProcessingSource, request: ProcessingRequest) {
  const sent = request.draft;
  if (!key(id) || !saved || saved.id !== id || saved.version !== 0 || saved.status !== 'DRAFT' ||
      request.id !== source.id || request.version !== source.version ||
      saved.sampleOrderId !== source.id || saved.sampleOrderName !== source.number ||
      saved.productionId || saved.mpsId || !equalValues(sent, saved, ['lines']) ||
      !sent.lines?.length || !Array.isArray(saved.lines) || saved.lines.length !== sent.lines.length) return false;
  const seen = new Set<string>();
  return saved.lines.every((row, index) => {
    if (!row || !key(row.id) || seen.has(row.id) || !equalValues(sent.lines![index], row, [])) return false;
    seen.add(row.id);
    return true;
  });
}
