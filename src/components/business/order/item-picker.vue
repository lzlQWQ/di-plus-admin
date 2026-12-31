<template>
  <ArchiveSelect
    :key="kind"
    :source="itemSource(kind)"
    :source-label="kind === 'productionOrder' ? '款号' : '物料'"
    :enabled="permitted && (showCode || showName)"
    :options="options"
    :value="value && label ? value : undefined"
    placeholder="输入编码或名称"
    style="width: 100%"
    show-search
    :filter-option="false"
    :loading="loading"
    :disabled="disabled || !permitted"
    @search="search"
    @dropdown-visible-change="opened"
    @popup-scroll="more"
    @select="pick"
  />
</template>
<script setup lang="ts">
  import { computed, ref, onBeforeUnmount, watch } from 'vue';
  import { itemSource } from './reference-columns';
  import ArchiveSelect from './components/archive-select.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { canReadItem, itemStageAccess, type Item } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { isFabric, type Kind } from '/@/api/business/order/order-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  const props = defineProps<{ kind: Kind; showCode: boolean; showName: boolean; value?: string; label?: string; disabled: boolean; supplyArchiveId?: string }>();
  const emit = defineEmits<{ pick: [id: string, code: string, name: string] }>();
  const user = useUserStore();
  const permitted = computed(() => props.kind !== 'productionOrder' || canReadItem(user));
  const stageScope = () => props.kind === 'productionOrder'
    ? JSON.stringify([user.sessionGeneration, user.permissionVersion, permitted.value, itemStageAccess(user), user.canViewField('productItem', 'designFlag')])
    : '';
  const rows = ref<{ value: string; label: string; code: string; name: string }[]>([]),
    loading = ref(false);
  const options = computed(() =>
    props.value && props.label && !rows.value.some((v) => v.value === props.value)
      ? [{ value: props.value, label: props.label }, ...rows.value]
      : rows.value
  );
  let seq = 0,
    keyword = '',
    pageNum = 1,
    finished = false,
    timer: ReturnType<typeof setTimeout>;
  const fetchPage = async () => {
    if (!permitted.value) return;
    const token = ++seq,
      session = captureSession();
    loading.value = true;
    try {
      const params = { pageNum, pageSize: PAGE_SIZE, keyword, disabledFlag: false };
      const { data } =
        props.kind === 'productionOrder'
          ? await itemApi.page(params)
          : await (isFabric(props.kind) ? materialItemApi : materialAccessoryApi).queryPage({ ...params, supplyArchiveId: props.supplyArchiveId });
      if (token !== seq || !isCurrentSession(session) || !permitted.value) return;
      const next = (data.list || [])
        .filter((r) => r.code && r.name && (props.kind !== 'productionOrder' || canReadItem(user, r as Item)))
        .map((r) => ({
          value: r.id,
          code: r.code!,
          name: r.name!,
          label: [props.showCode && r.code, props.showName && r.name].filter(Boolean).join(' · '),
        }));
      rows.value = pageNum === 1 ? next : [...rows.value, ...next];
      finished = pageNum * params.pageSize >= Number(data.total) || !data.list?.length;
      if (!finished && rows.value.length < 9) {
        pageNum++;
        void fetchPage();
      }
    } catch {
      if (seq === token) {
        pageNum = Math.max(0, pageNum - 1);
        finished = false;
      }
    } finally {
      if (seq === token) loading.value = false;
    }
  };
  function search(term: string) {
    if (!permitted.value) return;
    clearTimeout(timer);
    seq++;
    loading.value = true;
    rows.value = [];
    finished = false;
    keyword = term;
    pageNum = 1;
    timer = setTimeout(fetchPage, 180);
  }
  function opened(show: boolean) {
    if (show) search('');
    else {
      clearTimeout(timer);
      seq++;
      loading.value = false;
    }
  }
  function more(e: Event) {
    const el = e.target as HTMLElement;
    if (!loading.value && !finished && el.scrollHeight - el.clientHeight - el.scrollTop < 40) {
      pageNum++;
      void fetchPage();
    }
  }
  function pick(id: string) {
    if (props.disabled || !permitted.value) return;
    const selected = rows.value.find((o) => o.value === id);
    if (selected) emit('pick', id, selected.code, selected.name);
  }
  watch([stageScope, () => props.supplyArchiveId, () => props.kind, () => props.showCode, () => props.showName], () => {
    opened(false);
    rows.value = [];
  }, { flush: 'sync' });
  onBeforeUnmount(() => {
    seq++;
    clearTimeout(timer);
  });
</script>
