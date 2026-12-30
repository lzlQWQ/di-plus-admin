import { computed, ref } from 'vue';
import { modules } from '/@/components/business/design/modules';
import { useReferenceOptions, type ReferenceOption } from '/@/components/business/design/reference-options';
import { useUserStore } from '/@/store/modules/system/user';

/** 展开时只使用原树允许的节点，标题插槽不改变搜索字段、勾选值和历史标签。 */
export function useCategoryOptions(
  source: () => 'partnerSupplierCategory' | 'partnerFactoryCategory',
  rows: () => readonly ReferenceOption[],
  active: () => boolean,
  tree = false
) {
  const user = useUserStore();
  const opened = ref(false);
  const allowed = computed(() => active() && user.permissionsReady && user.hasPermission(modules[source()].permission + ':query') &&
    (user.canViewField(source(), 'code') || user.canViewField(source(), 'name')));
  const describe = useReferenceOptions({
    source, rows, label: '分类', enabled: () => allowed.value && (tree || opened.value),
  });
  return { opened, allowed, describe };
}
