import { computed } from 'vue';
import type { MenuVo } from '/@/types/user';
import { useUserStore } from '/@/store/modules/system/user';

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
