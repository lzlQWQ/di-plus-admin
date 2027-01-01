import type { CopyIeInput, Line, PatternVO } from '/@/api/business/product/pattern/pattern-model';
import type { Id } from '/@/types/id';
import { compareNumber } from '/@/lib/decimal';
import { access, columns } from '/@/constants/business/product/pattern/pattern-const';

const inputs = ['sequence', 'node', 'operation', 'motion', 'frequency', 'seconds', 'rate', 'rateUnit'] as const;
const numeric = new Set<string>(['frequency', 'seconds', 'rate', 'price', 'standardSeconds']);
const id = (value: unknown): value is Id => typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value);
export type IeRow = Line & { id: Id; node: string };
export type Sheet = Omit<PatternVO, 'actions'> & { actions: IeRow[] };

export function canCopyIe(user: Parameters<typeof access>[1]) {
  const { view, write, can } = access('productPattern', user);
  return can('copyIe') && can('copy') && can('update') && write('actions', false)
    && inputs.every((key) => write(key, false))
    && ['itemId', 'patternCode', 'revision', 'approved', 'ieApproved', 'nodeApproved', 'standardSeconds', 'price'].every(view);
}

export function editableSheet(row?: PatternVO) {
  return !!row && row.approved === false && row.ieApproved === false && row.bankId == null && id(row.id)
    && Number.isInteger(row.version) && row.version >= 0;
}

export function isSheet(row?: PatternVO): row is Sheet {
  if (!row || !id(row.id) || !id(row.itemId) || !row.itemCode || !row.patternCode || !row.revision
      || typeof row.approved !== 'boolean' || typeof row.ieApproved !== 'boolean' || !Number.isInteger(row.version) || row.version < 0
      || !Array.isArray(row.actions) || row.actions.length > 200) return false;
  const seen = new Set<string>();
  for (const line of row.actions) {
    if (!line || !id(line.id) || seen.has(line.id) || typeof line.nodeApproved !== 'boolean'
        || columns.actions.some((key) => numeric.has(key) ? compareNumber(line[key], 0) == null : !line[key])) return false;
    seen.add(line.id);
  }
  return true;
}

export function blockReplace(row: Sheet) {
  if (!row.actions.length) return '空白目标请使用追加';
  if (row.actions.some((line) => line.nodeApproved)) return '已审核的节点组不能覆盖';
  if (row.actions.some((line) => Object.keys(line.rowExtensions ?? {}).length)) return '原工时有动态列资料，请先核对原单或改用追加';
  return '';
}

function identity(line: IeRow) {
  return JSON.stringify([line.sequence, line.node, line.operation, line.motion]);
}

/** 组选择由页面展开为已核实的来源键。提交顺序与原单一致，目标重读后逐行比对。 */
export function iePlan(target: Sheet | undefined, source: Sheet | undefined, selected: Id[], replace: boolean): {
  issue?: string; input?: CopyIeInput;
} {
  if (!isSheet(target) || !editableSheet(target) || !isSheet(source) || target.id === source.id) return { issue: '请选择另一张有效来源版单' };
  if (replace && blockReplace(target)) return { issue: blockReplace(target) };
  const keys = new Set(selected);
  if (!keys.size) return { issue: '请勾选来源动作或选择工艺节点组' };
  const rows = source.actions.filter((line) => keys.has(line.id));
  if (keys.size !== selected.length || rows.length !== selected.length) return { issue: '所选动作重复或已变化，请重新选择' };
  const old = replace ? [] : target.actions;
  if (old.length + rows.length > 200) return { issue: '复制后工时不能超过 200 行' };
  const locked = new Set(old.filter((line) => line.nodeApproved).map((line) => line.node));
  const prior = new Set(old.map(identity));
  for (const line of rows) {
    if (locked.has(line.node)) return { issue: '所选动作不能并入已审核的节点组' };
    if (prior.has(identity(line))) return { issue: '相同序号、节点、工序和动作已存在，请重新选择' };
    prior.add(identity(line));
  }
  return {
    input: {
      id: target.id,
      version: target.version,
      sourceId: source.id,
      sourceVersion: source.version,
      lineIds: rows.map((line) => line.id),
      replace,
      targetLineIds: target.actions.map((line) => line.id),
    },
  };
}

function sameLine(left: IeRow, right: IeRow, original: boolean) {
  const keys = original ? columns.actions : inputs;
  return keys.every((key) => numeric.has(key) ? compareNumber(left[key], right[key]) === 0 : left[key] === right[key]);
}

/** 不凭 HTTP 成功断定目标正确。保留行须保持键、值和审批，新行须是新键、未审且顺序和输入一致。 */
export function copiedBack(target: Sheet, source: Sheet, request: CopyIeInput, result?: PatternVO) {
  if (!isSheet(result) || !editableSheet(result) || result.id !== target.id || result.version !== target.version + 1
      || result.itemId !== target.itemId || result.patternCode !== target.patternCode || result.revision !== target.revision) return false;
  const old = request.replace ? [] : target.actions;
  const picked = source.actions.filter((line) => request.lineIds.includes(line.id));
  const occupied = new Set([...target.actions, ...source.actions].map((line) => line.id));
  return result.actions.length === old.length + picked.length
    && old.every((line, index) => {
      const actual = result.actions[index];
      return actual.id === line.id && actual.nodeApproved === line.nodeApproved && sameLine(line, actual, true);
    })
    && picked.every((line, index) => {
      const actual = result.actions[index + old.length];
      return !occupied.has(actual.id) && actual.nodeApproved === false && sameLine(line, actual, false);
    });
}
