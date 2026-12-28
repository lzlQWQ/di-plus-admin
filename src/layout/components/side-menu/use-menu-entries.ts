import { computed } from 'vue';
import type { MenuVo } from '/@/types/user';
import { useUserStore } from '/@/store/modules/system/user';

// 衣智旧称只参与匹配。调拨、盘点共用库存页面，结果仍显示当前菜单名称和完整层级。
const legacyNames = new Map([
  ['/business/stock/finished/list', '成品库存查询'],
  ['/business/stock/month/list', '成品库存月结'],
  ['/business/stock/selfin/list', '成品入库单'],
  ['/business/stock/sale/list', '成品出库单'],
  ['/business/stock/factoryreject/list', '次品退厂单'],
  ['/business/stock/transfer/list', '成品调拨单'],
  ['/business/stock/count/list', '成品盘点单'],
  ['/business/supply/inventory/list', '物料库存查询'],
  ['/business/stock/report/list', '物料进销存报表'],
]);

export function searchMenuEntries<T extends { path: string; title: string; label: string }>(entries: readonly T[], keyword: string) {
  const words = keyword.trim().toLowerCase().split(/\s+/);
  return entries
    .filter((item) => {
      const title = item.title.toLowerCase();
      const legacyName = legacyNames.get(item.path);
      return words.every((word) => title.includes(word) || legacyName?.includes(word));
    })
    .sort((a, b) => Number(b.label.includes(words[0])) - Number(a.label.includes(words[0])));
}

// 首页和侧栏搜索只使用可见菜单树与可访问路由的交集。
export function useMenuEntries() {
  const user = useUserStore();
  return computed(() => {
    const result: { value: string; label: string; title: string; path: string; group: string; groupId: string }[] = [];
    const routes = new Set(user.getMenuRouterList.map((item) => item.id));
    function walk(nodes: MenuVo[], parents: string[], groupId?: string) {
      for (const item of nodes) {
        if (!item.visibleFlag || item.disabledFlag || item.deletedFlag) continue;
        const label = item.menuName || '';
        const chain = [...parents, label];
        if (item.path && routes.has(item.id))
          result.push({ value: item.id, label, title: chain.join(' / '), path: item.path, group: chain[0], groupId: groupId ?? item.id });
        if (item.children?.length) walk(item.children, chain, groupId ?? item.id);
      }
    }
    if (user.permissionsReady) walk(user.getMenuTree, []);
    return result;
  });
}
