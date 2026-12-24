// 作者：lzl。检查目录下功能点与菜单混排时的递归显示和原勾选联动。
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createPinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import SearchMenu from '/@/views/system/role/components/role-tree/search-menu.vue';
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
  const app = createSSRApp({ render: () => h(SearchMenu, { tree }) });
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
  it('跨页半选先补齐，复点清除，筛选外的授权保留',()=>{
    const store = useRoleStore(createPinia());
    store.initTreeMap(tree);
    store.initCheckedData(['1','2','3']);
    const matches = new Set(['3','4']);
    expect(store.toggle('3',matches)).toBe(true);
    expect(store.checkedData).toEqual(expect.arrayContaining(['1','2','3','4']));
    expect(store.toggle('3',matches)).toBe(true);
    expect(store.checkedData).toEqual(expect.arrayContaining(['1','2']));
    expect(store.checkedData).not.toContain('4');
  });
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
  it('按名称、权限码、类型和状态组合筛选，保留父级路径但只操作命中项', () => {
    const store = useRoleStore(createPinia());
    store.initTreeMap(tree, [{ id: '4', webPerms: 'system:user:query' }]);
    store.initCheckedData(['1', '2', '90071992547409999']);
    const result = store.match('系统管理 USER:query', 'missing', '1', 3);
    expect(result).toEqual(['4']);
    expect(store.pageTree(result)[0].children?.map((node) => node.id)).toEqual(['3']);
    store.apply(store.plan(result, true));
    expect(store.match('', 'changed')).toEqual(['3', '4']);
    expect(store.checkedData).toContain('90071992547409999');
    expect(store.plan(['1', '2'], false).sort()).toEqual(['1', '3', '4', '90071992547409999']);
    store.undo();
    expect(store.checkedData).toEqual(['1', '2', '90071992547409999']);
  });

  it('目录直属功能点与下级菜单分别成组，保留原编码并支持中文检索', () => {
    const store = useRoleStore(createPinia());
    store.initTreeMap([{ ...tree[0], children: [{ ...tree[0].children[0], menuName: 'support:dictData:add' }, ...tree[0].children.slice(1)] }]);
    expect(store.match('字典数据 新增', 'all')).toEqual(['2']);
    expect(store.match('DICTDATA:ADD', 'all')).toEqual(['2']);
    const groups = store.groupMatches(store.match('', 'all'));
    expect(groups).toEqual([['1', '2'], ['3', '4'], ['5'], ['6', '7']]);
    expect(store.pageTree(groups[1])[0].children?.[0].children?.[0].id).toBe('4');
    store.initTreeMap([tree[0].children[1]]);
    expect(store.treeMap.has('1')).toBe(false);
  });

  it('跨菜单关联仅补齐依赖，撤销时保护其他功能仍使用的菜单', () => {
    const store = useRoleStore(createPinia());
    store.initTreeMap([{ ...tree[0], children: [{ ...tree[0].children[0], contextMenuId: '6' }, ...tree[0].children.slice(1)] }]);
    store.initCheckedData([]);
    store.apply(store.plan(['2'], true));
    expect(store.checkedData.sort()).toEqual(['1', '2', '5', '6']);
    expect(store.plan(['5', '6'], false).sort()).toEqual(['1', '2', '5', '6']);
    expect(store.plan(['1', '2', '5', '6'], false)).toEqual([]);
  });
});
