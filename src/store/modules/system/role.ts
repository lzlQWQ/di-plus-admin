import { defineStore } from 'pinia';
import { markRaw } from 'vue';
import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
import type { Id } from '/@/types/id';

import type { PermissionMenuNode as RoleMenuNode } from '/@/api/system/permission-model';
export type { RoleMenuNode };

export interface MenuDetail {
  id: Id;
  menuNo?: string;
  webPerms?: string;
  apiPerms?: string;
  path?: string;
}

export type PermissionFilter = 'all' | 'granted' | 'missing' | 'changed';

// 初始化菜单中部分功能点以权限码为名称。只翻译已知含义，业务自定义名称原样保留。
const actions: Record<string, string> = {
  query: '查询',
  add: '新增',
  update: '修改',
  delete: '删除',
  batchDelete: '批量删除',
  updateDisabled: '启用 / 禁用',
  detail: '查看详情',
  export: '导出',
  manage: '管理',
  upload: '上传',
  send: '发送',
  generate: '生成',
  record: '生成记录',
  keys: '查看缓存键',
  result: '查看结果',
  disabled: '启用 / 禁用',
  updateDepartment: '调整部门',
  'password:reset': '重置密码',
  'dataScope:update': '设置数据范围',
  'menu:update': '设置功能权限',
  'user:add': '添加员工',
  'user:delete': '移除员工',
  'user:batch:delete': '批量移除员工',
};
const sharedResources: Record<string, string> = {
  dataMasking: '数据脱敏',
  dictData: '字典数据',
  message: '消息',
  tableColumn: '表格列配置',
};
function pointLabel(name: string, parent?: RoleMenuNode) {
  const match = /^(system|support):([a-zA-Z]+):([a-zA-Z:]+)$/.exec(name);
  if (!match) return name;
  const action = actions[match[3]];
  if (!action) return name;
  if (parent?.menuType !== MENU_TYPE_ENUM.CATALOG.value) return action;
  const resource = sharedResources[match[2]];
  return resource ? resource + ' · ' + action : name;
}

export const useRoleStore = defineStore('role', {
  state: () => ({
    treeMap: new Map<Id, RoleMenuNode>(),
    index: [] as { id: Id; moduleId: Id; text: string; code: string }[],
    checkedData: [] as Id[],
    original: new Set<Id>(),
    previous: null as Id[] | null,
  }),
  getters: {
    checked: (state) => new Set(state.checkedData),
    changes(): { added: Id[]; removed: Id[] } {
      return {
        added: this.checkedData.filter((id) => !this.original.has(id)),
        removed: [...this.original].filter((id) => !this.checked.has(id)),
      };
    },
  },
  actions: {
    initTreeMap(tree: RoleMenuNode[], details: MenuDetail[] = []) {
      const nodes = new Map<Id, RoleMenuNode>();
      const metadata = new Map(details.map((item) => [item.id, item]));
      const index: typeof this.index = [];
      function visit(node: RoleMenuNode, moduleId: Id, path: string) {
        const label =
          node.menuType === MENU_TYPE_ENUM.POINTS.value
            ? pointLabel(node.menuName, node.parentId ? nodes.get(node.parentId) : undefined)
            : node.menuName;
        nodes.set(node.id, label === node.menuName ? node : { ...node, menuName: label });
        const detail = metadata.get(node.id);
        const name = path + ' ' + label;
        const code = [
          ...new Set(
            [label !== node.menuName ? node.menuName : '', detail?.webPerms, detail?.apiPerms, detail?.menuNo, detail?.path].filter(Boolean)
          ),
        ].join(' · ');
        index.push({ id: node.id, moduleId, text: (name + ' ' + node.id + ' ' + code).toLowerCase(), code });
        node.children?.forEach((child) => visit(child, moduleId, name));
      }
      tree.forEach((node) => visit(node, node.id, ''));
      this.treeMap = markRaw(nodes);
      this.index = markRaw(index);
    },
    initCheckedData(ids: Id[]) {
      this.original = markRaw(new Set(ids));
      this.checkedData = [...this.original];
      this.previous = null;
    },
    match(keyword: string, state: PermissionFilter, moduleId?: Id, type?: number) {
      const terms = keyword.trim().toLowerCase().split(/\s+/);
      const checked = this.checked;
      return this.index
        .filter(({ id, text, moduleId: root }) => {
          if (moduleId && moduleId !== root) return false;
          if (type !== undefined && this.treeMap.get(id)?.menuType !== type) return false;
          if (state === 'granted' && !checked.has(id)) return false;
          if (state === 'missing' && checked.has(id)) return false;
          if (state === 'changed' && checked.has(id) === this.original.has(id)) return false;
          return terms.every((term) => text.includes(term));
        })
        .map((item) => item.id);
    },
    // 一个菜单和它的直接功能点为一组，翻页不拆行，目录直属功能点也遵循相同规则。
    groupMatches(ids: Id[]) {
      const groups = new Map<Id, Id[]>();
      for (const id of ids) {
        const node = this.treeMap.get(id)!;
        const key = node.menuType === MENU_TYPE_ENUM.POINTS.value && node.parentId && this.treeMap.has(node.parentId) ? node.parentId : id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(id);
      }
      return [...groups.values()];
    },
    // 仅裁剪展示树。跨页或未命中的父级保留为路径，不成为批量操作目标。
    pageTree(ids: Id[]) {
      const page = new Map<Id, RoleMenuNode>();
      const roots: RoleMenuNode[] = [];
      const include = (id: Id): RoleMenuNode | undefined => {
        if (page.has(id)) return page.get(id);
        const source = this.treeMap.get(id);
        if (!source) return;
        const node = { ...source, children: [] as RoleMenuNode[] };
        page.set(id, node);
        const parent = source.parentId ? include(source.parentId) : undefined;
        (parent?.children ?? roots).push(node);
        return node;
      };
      ids.forEach(include);
      return roots;
    },
    // 授权补齐上级和关联菜单。撤销时只保护仍被其他已选项使用的依赖，不补授权历史缺项。
    plan(ids: Id[], grant: boolean) {
      const next = new Set(this.checkedData);
      if (!grant) ids.forEach((id) => next.delete(id));
      const visited = new Set<Id>();
      const include = (id: Id) => {
        if (visited.has(id)) return;
        visited.add(id);
        if (grant || this.checked.has(id)) next.add(id);
        const node = this.treeMap.get(id);
        if (node?.parentId && this.treeMap.has(node.parentId)) include(node.parentId);
        if (node?.contextMenuId && node.contextMenuId !== '0') include(node.contextMenuId);
      };
      (grant ? ids : next).forEach(include);
      return [...next];
    },
    apply(ids: Id[]) {
      this.previous = this.checkedData;
      this.checkedData = ids;
    },
    undo() {
      if (this.previous) this.checkedData = this.previous;
      this.previous = null;
    },
    toggle(id: Id, matches?: Set<Id>) {
      const targets: Id[] = [];
      function collect(node: RoleMenuNode) {
        if (!matches || matches.has(node.id)) targets.push(node.id);
        node.children?.forEach(collect);
      }
      const source = this.treeMap.get(id);
      if (!source || (matches && !matches.has(id))) return false;
      collect(source);
      // 半选时先补齐匹配项，只有全部选中时才撤销。
      const grant = targets.some((key) => !this.checked.has(key));
      const result = this.plan(targets, grant);
      if (result.length === this.checkedData.length) return false;
      this.apply(result);
      return true;
    },
  },
});
