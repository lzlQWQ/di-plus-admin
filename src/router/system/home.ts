import type { RouteRecordRaw } from 'vue-router';
/* * 首页路由 * * @author lzl * @date 2026-08-19 */ import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
import AdminLayout from '/@/layout/index.vue';
export const homeRouters: Array<RouteRecordRaw> = [
  {
    path: '/',
    name: '_home',
    redirect: { name: HOME_PAGE_NAME },
    component: AdminLayout,
    meta: { title: '首页', menuType: MENU_TYPE_ENUM.CATALOG.value, icon: 'HomeOutlined' },
    children: [
      {
        path: '/home',
        name: HOME_PAGE_NAME,
        meta: { title: '首页', menuType: MENU_TYPE_ENUM.MENU.value, icon: 'HomeOutlined', parentMenuList: [{ name: '_home', title: '首页' }] },
        component: () => import('/@/views/system/home/index.vue'),
      },
      {
        path: '/account',
        name: 'Account',
        component: () => import('/@/views/system/account/index.vue'),
        meta: { title: '个人中心', hideInMenu: false },
      },
    ],
  },
];
