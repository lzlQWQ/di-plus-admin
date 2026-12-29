import type { Score } from '/@/api/business/srm/score/score-model';

// 后端仅返回当前可评分中心。无可用中心不能单独证明缺少配置或授权。
export function scoreHintFor(row: Score, view: (field: string) => boolean) {
  if (!view('center')) return '缺少评分中心查看权';
  if (!view('ruleId')) return '缺少评分规则查看权';
  if (!row.ruleId) return '未匹配生效规则，请联系管理员在「评分规则」核对适用范围并发布规则。';
  if (row.allowedCenters?.length) return '';
  if (view('cooperationState') && ['PAUSED', 'ELIMINATED'].includes(row.cooperationState ?? '')) {
    return '该组合已暂停合作或淘汰，暂不能评分。请在「供货组合与交接」核对合作状态。';
  }
  return '暂无可评分中心，请联系管理员在「供应商配置 → 组织与周期」核对所属部门和评分人，并检查数据权限与合作状态。';
}
