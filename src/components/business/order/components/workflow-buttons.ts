import { actions } from '/@/api/business/order/order-api';

const pairs = [['submit', 'withdraw'], ['approve', 'unapprove'], ['reject'], ['finance', 'unfinance']];

export function groupWorkflowButtons(operations: string[]) {
  const primary = pairs.map((pair) => pair.filter((op) => operations.includes(op))).filter((pair) => pair.length);
  const more = operations.filter((op) => !pairs.some((pair) => pair.includes(op)));
  return { primary, more };
}

export function workflowButtons(
  transitions: Record<string, string[]>,
  can: (op: string) => boolean,
  view: (key: string) => boolean,
  canReject: () => boolean
) {
  if (!view('status')) return [];
  const supported = new Set(Object.values(transitions).flat());
  return Object.keys(actions).filter((op) => {
    if (!supported.has(op) || !can(op)) return false;
    if (op === 'reject') return canReject();
    if (op === 'recheck' || op === 'unrecheck') return view('recheckedAt');
    if (op === 'factoryFinance' || op === 'unfactoryFinance') return view('factoryFinancedAt');
    return true;
  });
}
