import { allowed, queryReverseImpact, type DocumentRow, type ReverseImpact } from '/@/api/business/stock/stock-api';

const guidance: Record<ReverseImpact['followUp'], string> = {
  VOID_TO_RELEASE: '回到已审核，保留预占。需要释放时再作废。',
  VOID_BEFORE_REALLOT: '回到已审核，保留预占。先作废，再按通知办理。',
  VOID_BEFORE_REOPEN: '回到已审核，保留预占。先作废调拨，才能恢复原配货。',
  DEMAND_RESTORED: '恢复原抵扣需求，本张调拨直接作废。',
};

export const impactUnavailable = '未能核对冲销影响，请刷新并检查操作及来源权限。';

/** 逐张匹配已授权的选单版本，失权、换单或响应异常时丢弃整批结果。 */
export async function reverseImpact(rows: DocumentRow[], current: () => boolean): Promise<string> {
  const counts = new Map<ReverseImpact['followUp'], number>();
  const seen = new Set<string>();
  if (!rows.length || rows.length > 50) throw new Error(impactUnavailable);
  let lines = 0;
  for (const row of rows) {
    const { id, version } = row;
    if (!id || !/^[1-9]\d*$/.test(id) || seen.has(id) || version == null || !Number.isSafeInteger(version) || version < 0
        || !current() || !allowed('transfer', row, 'reverse')) throw new Error(impactUnavailable);
    seen.add(id);
    const result = await queryReverseImpact(id, version);
    const data = result?.data;
    if (result?.ok !== true || !current() || !allowed('transfer', row, 'reverse') || data?.id !== id || data.version !== version
        || !Number.isSafeInteger(data.lineCount) || data.lineCount < 1 || !Object.prototype.hasOwnProperty.call(guidance, data.followUp)
        || data.statusAfter !== (data.followUp === 'DEMAND_RESTORED' ? 'VOID' : 'APPROVED')) throw new Error(impactUnavailable);
    lines += data.lineCount;
    counts.set(data.followUp, (counts.get(data.followUp) ?? 0) + 1);
  }
  const steps = Array.from(counts, ([key, count]) => (rows.length > 1 ? count + ' 张' : '') + guidance[key]);
  return '共 ' + lines + ' 行。成功后' + steps.join(' ') + '办理时将重新核对期间、批次和占用。';
}
