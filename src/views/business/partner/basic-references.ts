import { computed, ref, watch } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
import type { Id } from '/@/types/id';

interface Snapshot {
  covenantId?: Id | null;
  currencyId?: Id | null;
  exchangeRate?: string | number | null;
}

/** 币种只在新建和主动换选时带入；打开详情、刷新候选、迟到的异步响应均不改写快照。 */
export function usePartnerBasic(resource: string, current: () => Snapshot, editable: () => boolean,
  record: () => number, original: () => Snapshot | null | undefined) {
  const user = useUserStore();
  const companySource = computed(
    () => user.hasPermission('basic:company:query') && user.canViewField('basicCompany', 'code') && user.canViewField('basicCompany', 'name')
  );
  const covenantSource = computed(() => user.hasPermission('basic:covenant:query') &&
    ['name', 'covenantType'].every(key => user.canViewField('basicCovenant', key)));
  const currencySource = computed(
    () => user.hasPermission('basic:currency:query') && user.canViewField('basicCurrency', 'code') && user.canViewField('basicCurrency', 'name')
  );
  const regionSource = computed(() => user.hasPermission('basic:country:query') && user.canViewField('basicCountry', 'name'));
  const rateSource = computed(() => currencySource.value && user.canViewField('basicCurrency', 'exchangeRate'));
  const loadingRate = ref(false);
  function referenceWritable(field: 'covenantId' | 'currencyId' | 'exchangeRate') {
    const source = field === 'covenantId' ? covenantSource : field === 'currencyId' ? currencySource : rateSource;
    const role = field === 'covenantId' && !original() ? resource + 'Create' : resource;
    return source.value && user.canViewField(resource, field) && user.canEditField(role, field);
  }
  const writeCurrency = () => editable() && referenceWritable('currencyId');
  const writeRate = () => writeCurrency() && referenceWritable('exchangeRate');
  let generation = 0;
  // 保存也检查来源。字段或来源撤权后，恢复本档原值，避免再次获权时提交已隐藏的选择。
  watch(() => [referenceWritable('covenantId'), referenceWritable('currencyId'), referenceWritable('exchangeRate')],
    ([contract, money, rate], [hadContract, hadMoney, hadRate]) => {
      const draft = current(), before = original();
      if (hadContract && !contract) draft.covenantId = before?.covenantId ?? undefined;
      if ((hadMoney && !money) || (hadRate && !rate)) {
        generation++;
        loadingRate.value = false;
      }
      if (hadMoney && !money && (draft.currencyId ?? null) !== (before?.currencyId ?? null)) {
        draft.currencyId = before?.currencyId ?? undefined;
        draft.exchangeRate = before?.exchangeRate ?? null;
      } else if (hadRate && !rate) draft.exchangeRate = before?.exchangeRate ?? null;
    }, { flush: 'sync' });
  async function selectMoney(value: Id | Id[] | undefined) {
    const target = current();
    const seq = ++generation;
    loadingRate.value = false;
    if (Array.isArray(value) || !writeRate()) return;
    target.exchangeRate = null;
    if (!value) return;
    const scope = record(), session = captureSession(), revision = user.permissionVersion;
    loadingRate.value = true;
    try {
      const { data } = await basicCurrencyApi.queryDetail(value);
      if (seq === generation && scope === record() && user.permissionVersion === revision && isCurrentSession(session) && target === current() &&
          target.currencyId === value && data.id === value && writeRate() && target.exchangeRate == null)
        target.exchangeRate = data.exchangeRate ?? null;
    } finally {
      if (seq === generation) loadingRate.value = false;
    }
  }
  async function seedCurrency(active: () => boolean) {
    const target = current();
    const seq = ++generation;
    loadingRate.value = false;
    if (!writeCurrency() || !user.canViewField('basicCurrency', 'defaultFlag')) return;
    const session = captureSession(), revision = user.permissionVersion;
    const { data } = await basicCurrencyApi.defaultCurrency();
    if (!active() || !isCurrentSession(session) || user.permissionVersion !== revision || !data || generation !== seq || !writeCurrency() ||
        !user.canViewField('basicCurrency', 'defaultFlag') || target.currencyId || target !== current()) return;
    target.currencyId = data.id;
    if (writeRate() && target.exchangeRate == null) target.exchangeRate = data.exchangeRate ?? null;
  }
  return { referenceWritable, covenantSource, companySource, currencySource, regionSource, rateSource, selectMoney, seedCurrency, loadingRate };
}
