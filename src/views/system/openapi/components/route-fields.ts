import type { RouteFields } from '/@/api/system/open-api';

const key = (item: RouteFields) => item.route + '\0' + item.resourceCode;

// 排序只用于比较与提交。保留空名单，以及其他接口尚未打开的全部授权。
export function sortedFields(items: RouteFields[]) {
  return items
    .map(({ route, resourceCode, view, edit }) => ({ route, resourceCode, view: [...view].sort(), edit: [...edit].sort() }))
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

function describe(scope?: RouteFields) {
  if (!scope) return '继承账号权限';
  if (!scope.view.length) return '全部屏蔽';
  return '查看 ' + scope.view.join('、') + '，修改 ' + (scope.edit.join('、') || '无');
}

export function fieldChanges(before: RouteFields[], after: RouteFields[], routes: string[]) {
  const previous = new Map(before.map((item) => [key(item), item]));
  const next = new Map(after.map((item) => [key(item), item]));
  const selected = new Set(routes);
  const result: string[] = [];
  for (const [id, item] of new Map([...previous, ...next])) {
    const from = previous.get(id);
    const to = next.get(id);
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    const target = selected.has(item.route) ? describe(to) : '随接口移除';
    result.push(item.route + ' · ' + item.resourceCode + ' · ' + describe(from) + ' → ' + target);
  }
  return result;
}
