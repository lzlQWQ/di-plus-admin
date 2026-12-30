import { nextTick, onBeforeUnmount, shallowRef, type Component } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { categoryApi } from '/@/api/business/partner/category/category-api';
import type { PartnerCategoryVO, PartnerConfigurationVO, PartnerFactoryTypeVO } from '/@/api/business/partner/category/category-model';
import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
import { factoryApi } from '/@/api/business/partner/factory/factory-api';
import type { ArchiveType } from '/@/api/business/srm/profile/profile-model';
import type { Id } from '/@/types/id';

/** 未建立供货资料及归档后补录财务资料都复用原档案。只交接主键，数据、权限、版本和保存均由原表单处理。 */
export function useArchiveEditor() {
  const user = useUserStore();
  const editor = shallowRef<{
    component: Component;
    props: { configuration: PartnerConfigurationVO } & ({ categories: PartnerCategoryVO[] } | { factoryTypes: PartnerFactoryTypeVO[] });
  }>();
  const form = shallowRef<{
    open: boolean;
    requestClose: () => Promise<boolean>;
    openDetail: (id: Id, tab: string) => Promise<void>;
    showDetail: (id: Id) => Promise<void>;
  }>();
  let sequence = 0;
  function clear() {
    ++sequence;
    editor.value = undefined;
  }
  onBeforeUnmount(clear);

  async function show(type: ArchiveType, id: Id, tab: 'basic' | 'accounts' | 'payTypes', available: () => boolean) {
    if (form.value?.open || !id) return;
    const session = captureSession();
    const token = ++sequence;
    const prefix = type === 1 ? 'partner:supplier:' : 'partner:factory:';
    const current = () =>
      token === sequence && isCurrentSession(session) && available() && user.hasPermission(prefix + 'query') && user.hasPermission(prefix + 'detail');
    if (!current()) return;
    editor.value = undefined;
    if (type === 1) {
      const [page, config, categories] = await Promise.all([
        import('/@/views/business/partner/supplier/form.vue'),
        supplierApi.queryConfiguration(),
        user.hasPermission('partner:supplierCategory:query') && user.canViewField('partnerSupplier', 'categoryIds')
          ? categoryApi.queryTree('supplier')
          : undefined,
      ]);
      if (!current()) return;
      editor.value = { component: page.default, props: { configuration: config.data, categories: categories?.data ?? [] } };
    } else {
      const [page, config, types] = await Promise.all([
        import('/@/views/business/partner/factory/form.vue'),
        factoryApi.queryConfiguration(),
        user.hasPermission('partner:factoryType:query') && user.canViewField('partnerFactory', 'typeIds') ? categoryApi.queryTypes() : undefined,
      ]);
      if (!current()) return;
      editor.value = { component: page.default, props: { configuration: config.data, factoryTypes: types?.data ?? [] } };
    }
    await nextTick();
    if (!current()) return;
    if (type === 1) await form.value?.openDetail(id, tab);
    else await form.value?.showDetail(id);
  }
  return { editor, form, clear, show };
}
