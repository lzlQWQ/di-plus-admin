import { getCurrentInstance, inject, onScopeDispose, provide, shallowReactive, type InjectionKey, type VNodeChild } from 'vue';

// 一张列表的查询区和表格共享筛选入口。作用域随页面销毁，同一模块开多个页签也不串条件。
type Render = (field: string, disabled: boolean, search: () => void) => VNodeChild;
const filters: InjectionKey<Map<string, Render>> = Symbol('record-header-filters');

export function provideHeaderFilters() {
  if (getCurrentInstance()) provide(filters, shallowReactive(new Map<string, Render>()));
}

export function useHeaderFilters() {
  return inject(filters, undefined);
}

export function registerHeaderFilter(group: string, render: Render) {
  const registry = useHeaderFilters();
  if (!registry) return;
  registry.set(group, render);
  onScopeDispose(() => {
    if (registry.get(group) === render) registry.delete(group);
  });
}
