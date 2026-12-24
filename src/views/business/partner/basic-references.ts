import { computed, ref } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
import type { Id } from '/@/types/id';

interface Snapshot {
  currencyId?: Id | null;
  exchangeRate?: string | number | null;
}

/** 币种只在新建和主动换选时带入；打开详情、刷新候选、迟到的异步响应均不改写快照。 */
export function usePartnerBasic(resource: string, current: () => Snapshot, editable: () => boolean) {
  const user = useUserStore();
  const companySource = computed(
    () => user.hasPermission('basic:company:query') && user.canViewField('basicCompany', 'code') && user.canViewField('basicCompany', 'name')
  );
  const currencySource = computed(
    () => user.hasPermission('basic:currency:query') && user.canViewField('basicCurrency', 'code') && user.canViewField('basicCurrency', 'name')
  );
  const regionSource = computed(() => user.hasPermission('basic:country:query') && user.canViewField('basicCountry', 'name'));
  const rateSource = computed(() => currencySource.value && user.canViewField('basicCurrency', 'exchangeRate'));
  const loadingRate = ref(false);
  const writeRate = () => editable() && rateSource.value && user.canEditField(resource, 'exchangeRate');
  let generation = 0;
  async function selectMoney(value: Id | Id[] | undefined) {
    const target = current();
    const seq = ++generation;
    loadingRate.value = false;
    if (Array.isArray(value) || !writeRate()) return;
    target.exchangeRate = null;
    if (!value) return;
    loadingRate.value = true;
    try {
      const { data } = await basicCurrencyApi.queryDetail(value);
      if (seq === generation && target === current() && target.currencyId === value && writeRate() && target.exchangeRate == null)
        target.exchangeRate = data.exchangeRate ?? null;
    } finally {
      if (seq === generation) loadingRate.value = false;
    }
  }
  async function seedCurrency(active: () => boolean) {
    const target = current();
    const seq = ++generation;
    loadingRate.value = false;
    if (!editable() || !currencySource.value || !user.canEditField(resource, 'currencyId') || !user.canViewField('basicCurrency', 'defaultFlag'))
      return;
    const { data } = await basicCurrencyApi.defaultCurrency();
    if (!active() || !data || generation !== seq || !editable() || target.currencyId || target !== current()) return;
    target.currencyId = data.id;
    if (writeRate() && target.exchangeRate == null) target.exchangeRate = data.exchangeRate ?? null;
  }
  return { companySource, currencySource, regionSource, rateSource, selectMoney, seedCurrency, loadingRate };
}
