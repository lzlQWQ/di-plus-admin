// 作者：lzl。检查目录下功能点与菜单混排时的递归显示和原勾选联动。
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createPinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import RoleTreeMenu from '../role-tree-menu.vue';
import { useRoleStore } from '/@/store/modules/system/role';

const tree = [
  {
    id: '1',
    parentId: null,
    menuName: '系统管理',
    menuType: 1,
    children: [
      { id: '2', parentId: '1', menuName: '系统概览查询', menuType: 3, contextMenuId: '1' },
      {
        id: '3',
        parentId: '1',
        menuName: '人员管理',
        menuType: 2,
        children: [{ id: '4', parentId: '3', menuName: '人员查询', menuType: 3, contextMenuId: '3' }],
      },
      {
        id: '5',
        parentId: '1',
        menuName: '角色目录',
        menuType: 1,
        children: [
          {
            id: '6',
            parentId: '5',
            menuName: '角色管理',
            menuType: 2,
            children: [{ id: '7', parentId: '6', menuName: '角色授权', menuType: 3 }],
          },
        ],
      },
    ],
  },
];

async function renderTree() {
  const pinia = createPinia();
  const handlers = new Map<string, () => void>();
  const app = createSSRApp({ render: () => h(RoleTreeMenu, { tree }) });
  app.use(pinia);
  app.component(
    'a-checkbox',
    defineComponent({
      props: ['value'],
      setup(props, { attrs, slots }) {
        handlers.set(props.value, attrs.onChange as () => void);
        return () => h('label', { 'data-id': props.value }, slots.default?.());
      },
    })
  );
  const store = useRoleStore(pinia);
  store.initTreeMap(tree);
  const html = await renderToString(app);
  return { html, handlers, store };
}

describe('角色权限混排树', () => {
  it('同层查询功能点不隐藏人员、角色菜单及其下级权限', async () => {
    const { html, handlers } = await renderTree();
    for (const name of ['系统管理', '系统概览查询', '人员管理', '人员查询', '角色目录', '角色管理', '角色授权']) {
      expect(html.split(name)).toHaveLength(2);
    }
    expect([...handlers.keys()].sort()).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('功能点勾选保留父级联动，取消菜单仍清除下级', async () => {
    const { handlers, store } = await renderTree();
    handlers.get('4')!();
    expect(store.checkedData).toEqual(expect.arrayContaining(['1', '3', '4']));
    expect(store.checkedData).not.toContain('2');
    handlers.get('3')!();
    expect(store.checkedData).not.toContain('3');
    expect(store.checkedData).not.toContain('4');
    handlers.get('5')!();
    expect(store.checkedData).toEqual(expect.arrayContaining(['1', '5', '6', '7']));
  });
});
