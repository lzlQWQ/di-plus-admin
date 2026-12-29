import { beforeEach, expect, it, vi } from 'vitest';
import { usePageTabs } from '../use-page-tabs';

const app = vi.hoisted(() => ({
  route: { name: 'b' },
  router: { push: vi.fn() },
  user: {
    getMenuRouterList: [
      { id: 'a', menuName: '供应商待办', icon: 'ScheduleOutlined' },
      { id: 'old', visibleFlag: false, path: '/business/material/fabric-library/list', menuName: '面料库（新）' },
      { id: 'fabric', visibleFlag: true, path: '/business/material/item/list', menuName: '面料档案' },
    ],
    getMenuParentIdListMap: new Map([['fabric', []]]),
    getTagNav: [
      { menuName: 'Home', menuTitle: '首页', menuQuery: {} },
      { menuName: 'a', menuTitle: '我的待办', menuQuery: { type: 'review' } },
      { menuName: 'b', menuTitle: '供应商配置', menuQuery: {}, fromMenuName: 'a' },
      { menuName: 'old', menuTitle: '面料库（新）', menuQuery: {} },
    ],
    closeTagNav: vi.fn(),
  },
}));
vi.mock('vue-router', () => ({ useRoute: () => app.route, useRouter: () => app.router }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => app.user }));

beforeEach(() => {
  app.router.push.mockResolvedValue(undefined);
});

it('刷新菜单后采用新名称，保留页签原有筛选且不改写本地记录', () => {
  const tabs = usePageTabs();
  expect(tabs.tagNav.value[1]).toMatchObject({ menuTitle: '供应商待办', menuIcon: 'ScheduleOutlined' });
  expect(tabs.tagNav.value[3]).toMatchObject({ menuName: 'old', menuTitle: '面料档案（书签）' });
  tabs.selectTab('a');
  expect(app.router.push).toHaveBeenCalledWith({ name: 'a', query: { type: 'review' } });
  expect(tabs.selectedKey.value).toBe('b');
  expect(app.user.getTagNav[1].menuTitle).toBe('我的待办');
});

it('关闭后台页签不跳转，首页始终保留', async () => {
  const tabs = usePageTabs();
  await tabs.closeTag(tabs.tagNav.value[0]);
  await tabs.closeTag(tabs.tagNav.value[1]);
  expect(app.router.push).not.toHaveBeenCalled();
  expect(app.user.closeTagNav).toHaveBeenCalledExactlyOnceWith('a', false);
});

it('当前页离开被阻止时不关闭标签或清理其他标签', async () => {
  const tabs = usePageTabs();
  app.router.push.mockResolvedValue({ type: 4 });
  await tabs.closeTag(tabs.tagNav.value[2]);
  await tabs.closeByMenu(true);
  expect(app.user.closeTagNav).not.toHaveBeenCalled();
});

it('关闭当前页回到来源，关闭其他页保留当前页', async () => {
  const tabs = usePageTabs();
  await tabs.closeByMenu(false);
  expect(app.user.closeTagNav).toHaveBeenCalledWith('b', true);
  await tabs.closeTag(tabs.tagNav.value[2]);
  expect(app.router.push).toHaveBeenCalledWith({ name: 'a', query: { type: 'review' } });
  expect(app.user.closeTagNav).toHaveBeenCalledWith('b', false);
});
