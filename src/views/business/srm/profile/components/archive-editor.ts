import { nextTick, onBeforeUnmount, shallowRef, type Component } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { categoryApi } from '/@/api/business/partner/category/category-api';
import type { PartnerCategoryVO, PartnerConfigurationVO, PartnerFactoryTypeVO } from '/@/api/business/partner/category/category-model';
import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
import { factoryApi } from '/@/api/business/partner/factory/factory-api';
import type { PartnerSupplierVO } from '/@/api/business/partner/supplier/supplier-model';
import type { PartnerFactoryVO } from '/@/api/business/partner/factory/factory-model';
import type { ArchiveType } from '/@/api/business/srm/profile/profile-model';
import type { Id } from '/@/types/id';

/** 复用往来单位原表单。只复用本次打开读取的完整原档，不跨档案或会话缓存。 */
export function useArchiveEditor() {
  const user = useUserStore();
  const editor = shallowRef<{
    component: Component;
    props: { configuration: PartnerConfigurationVO } & ({ categories: PartnerCategoryVO[] } | { factoryTypes: PartnerFactoryTypeVO[] });
  }>();
  const form = shallowRef<{
    open: boolean;
    requestClose: () => Promise<boolean>;
    openDetail: (id: Id, tab: string, initial?: PartnerSupplierVO) => Promise<void>;
    showDetail: (id: Id, detailOnly?: boolean, initial?: PartnerFactoryVO) => Promise<void>;
  }>();
  let sequence = 0;
  function clear() {
    ++sequence;
    editor.value = undefined;
  }
  onBeforeUnmount(clear);

  function readable(type: ArchiveType) {
    const prefix = type === 1 ? 'partner:supplier:' : 'partner:factory:';
    return user.hasPermission(prefix + 'query') && user.hasPermission(prefix + 'detail');
  }

  async function load(type: ArchiveType) {
    if (type === 1) {
      const [page, config, categories] = await Promise.all([
        import('/@/views/business/partner/supplier/form.vue'),
        supplierApi.queryConfiguration(),
        user.hasPermission('partner:supplierCategory:query') && user.canViewField('partnerSupplier', 'categoryIds')
          ? categoryApi.queryTree('supplier')
          : undefined,
      ]);
      return { component: page.default, props: { configuration: config.data, categories: categories?.data ?? [] } };
    }
    const [page, config, types] = await Promise.all([
      import('/@/views/business/partner/factory/form.vue'),
      factoryApi.queryConfiguration(),
      user.hasPermission('partner:factoryType:query') && user.canViewField('partnerFactory', 'typeIds') ? categoryApi.queryTypes() : undefined,
    ]);
    return { component: page.default, props: { configuration: config.data, factoryTypes: types?.data ?? [] } };
  }

  async function read(type: ArchiveType, id: Id) {
    if (type === 1) return { type, record: (await supplierApi.queryDetail(id)).data } as const;
    return { type, record: (await factoryApi.queryDetail(id)).data } as const;
  }

  async function show(
    type: ArchiveType,
    id: Id,
    tab: 'basic' | 'accounts' | 'payTypes',
    available: () => boolean,
    checkAdmission = false
  ) {
    if (form.value?.open || !id) return;
    const session = captureSession();
    const token = ++sequence;
    const current = () => token === sequence && isCurrentSession(session) && available() && readable(type);
    if (!current()) return;
    editor.value = undefined;
    // 列表只决定先查哪个接口。原档详情同时提供实时准入状态、审核锁和主从版本。
    const source = checkAdmission ? await read(type, id) : undefined;
    if (!current()) return;
    if (source) {
      const { record } = source;
      if (!record || record.id !== id || (record.archiveType != null && record.archiveType !== type)) return 'mismatch';
      if (
        record.admitted !== false ||
        record.archiveType !== type ||
        !Number.isInteger(record.version) ||
        !Number.isInteger(record.extensionVersion)
      ) return 'profile';
    }
    // 已准入、状态被裁剪或版本不完整时，不请求原档配置和分类。
    const page = await load(type);
    if (!current()) return;
    editor.value = page;
    await nextTick();
    if (!current()) return;
    if (source?.type === 1) await form.value?.openDetail(id, tab, source.record);
    else if (source?.type === 2) await form.value?.showDetail(id, false, source.record);
    else if (type === 1) await form.value?.openDetail(id, tab);
    else await form.value?.showDetail(id);
  }
  return { editor, form, clear, show };
}
