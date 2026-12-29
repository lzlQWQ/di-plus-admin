<template>
  <a-select
    v-if="allowed"
    :value="displayValue"
    :options="options"
    :placeholder="placeholder"
    :loading="loading"
    :disabled="disabled"
    :filter-option="false"
    :show-search="true"
    allow-clear
    style="width: 100%"
    @dropdown-visible-change="(open: boolean) => open && search('')"
    @search="search"
    @popup-scroll="scroll"
    @change="select"
  />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import { canReference, type PartnerKind } from './reference';

  type Row = { id: Id; name: string; code?: string };
  const props = defineProps<{
    kind: PartnerKind;
    placeholder: string;
    value?: Id | null;
    label?: string | null;
    disabled?: boolean;
    includeDisabled?: boolean;
    exclude?: Id[];
  }>();
  const emit = defineEmits<{ pick: [Row | undefined] }>();
  const allowed = computed(() => canReference(props.kind));
  const selected = ref<Row>();
  const rows = ref<Row[]>([]);
  const loading = ref(false);
  const options = computed(() => {
    const result = rows.value.map((r) => ({
      value: r.id,
      label: [r.code, r.name].filter(Boolean).join(' · '),
      disabled: props.exclude?.includes(r.id),
    }));
    const label = props.label || (selected.value?.id === props.value && selected.value?.name);
    if (props.value && label && !result.some((o) => o.value === props.value)) result.unshift({ value: props.value, label, disabled: false });
    return result;
  });
  const displayValue = computed(() => (options.value.some((option) => option.value === props.value) ? props.value : undefined));
  let ticket = 0;
  let timer: ReturnType<typeof setTimeout>;
  let keyword = '';
  let page = 0;
  let more = false;
  function reset() {
    clearTimeout(timer);
    ticket++;
    page = 0;
    rows.value = [];
    loading.value = false;
    more = false;
  }
  watch(allowed, () => {
    reset();
    selected.value = undefined;
  });
  onBeforeUnmount(reset);
  function search(text: string) {
    reset();
    keyword = text.trim();
    timer = setTimeout(load, text ? 250 : 0);
  }
  function scroll(e: Event) {
    const el = e.target as HTMLElement;
    if (more && el.scrollHeight - el.scrollTop <= el.clientHeight + 32) load();
  }
  async function load() {
    if (!allowed.value || loading.value || props.disabled) return;
    const session = captureSession();
    const request = ++ticket;
    loading.value = true;
    try {
      const q = { pageNum: page + 1, pageSize: PAGE_SIZE, keyword: keyword || undefined, status: props.includeDisabled ? undefined : 1 };
      const { data } = props.kind === 'factory' ? await factoryApi.queryPage(q) : await supplierApi.queryPage(q);
      if (ticket !== request || !allowed.value || !isCurrentSession(session)) return;
      page++;
      more = page * q.pageSize < Number(data.total);
      for (const row of data.list ?? []) {
        if (!row.name || (props.kind === 'factory' && !row.code) || rows.value.some((item) => item.id === row.id)) continue;
        rows.value.push({ id: row.id, name: row.name, code: props.kind === 'factory' ? row.code ?? undefined : undefined });
      }
    } catch (err) {
      if (request === ticket && isCurrentSession(session) && !isStaleSessionError(err)) errorReporter.captureError(err);
    } finally {
      if (ticket === request) loading.value = false;
    }
  }
  function select(id?: Id) {
    if (!allowed.value || props.disabled || (id && props.exclude?.includes(id))) return;
    selected.value = rows.value.find((row) => row.id === id);
    if (!id || selected.value) emit('pick', selected.value);
  }
</script>
