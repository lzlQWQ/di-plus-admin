import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
import { useUserStore } from '/@/store/modules/system/user';
import type { UserTagNav } from '/@/types/user';
import { visibleArchive } from '../side-menu/use-menu-entries';

// 三种页签外观共用当前菜单名称、关闭顺序和路由守卫。
export function usePageTabs() {
  const route = useRoute();
  const router = useRouter();
  const user = useUserStore();
  const selectedKey = computed(() => (typeof route.name === 'string' ? route.name : ''));
  const routes = computed(() => new Map(user.getMenuRouterList.map((menu) => [menu.id, menu])));
  const tagNav = computed(() =>
    user.getTagNav.map((tag) => {
      const menu = routes.value.get(tag.menuName);
      const archive = visibleArchive(menu, user);
      if (archive) return { ...tag, menuTitle: `${archive.menuName}（书签）`, menuIcon: archive.icon };
      return menu ? { ...tag, menuTitle: menu.menuName, menuIcon: menu.icon } : tag;
    })
  );

  function selectTab(name: string | number) {
    const item = tagNav.value.find((tag) => tag.menuName === name);
    if (item && name !== selectedKey.value) void router.push({ name: item.menuName, query: item.menuQuery });
  }

  async function closeTag(item: UserTagNav) {
    if (item.menuName === HOME_PAGE_NAME) return;
    const tabs = tagNav.value;
    const index = tabs.findIndex((tag) => tag.menuName === item.menuName);
    if (index < 0) return;
    if (item.menuName === selectedKey.value) {
      const previous = tabs.find((tag) => tag.menuName === item.fromMenuName && tag.menuName !== item.menuName);
      const target = previous ?? tabs[index - 1];
      const failure = await router.push({ name: target?.menuName ?? HOME_PAGE_NAME, query: target?.menuQuery });
      if (failure) return;
    }
    user.closeTagNav(item.menuName, false);
  }

  async function closeByMenu(closeAll: boolean) {
    if (closeAll && selectedKey.value !== HOME_PAGE_NAME) {
      const failure = await router.push({ name: HOME_PAGE_NAME });
      if (failure) return;
    }
    user.closeTagNav(closeAll ? null : selectedKey.value, true);
  }

  return { tagNav, selectedKey, selectTab, closeTag, closeByMenu };
}
