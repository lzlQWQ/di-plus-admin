<template>
  <a-select
    v-if="allowed"
    :mode="multiple ? 'multiple' : undefined"
    :value="selectValue"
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
    /** 多选模式（默认关闭，保持既有单选用法完全兼容） */
    multiple?: boolean;
    /** 多选已选主键集合 */
    values?: Id[] | null;
    /** 多选历史已选回显名称映射（按主键防串位，兼容停用历史加工厂回显） */
    historicalLabels?: Readonly<Record<Id, string>>;
    disabled?: boolean;
    includeDisabled?: boolean;
    exclude?: Id[];
  }>();
  const emit = defineEmits<{
    pick: [Row | undefined];
    'update:values': [Id[]];
    pickMany: [Row[]];
  }>();
  const allowed = computed(() => canReference(props.kind));
  const selected = ref<Row>();
  const selectedMap = ref<Record<Id, Row>>({});
  const rows = ref<Row[]>([]);
  const loading = ref(false);
  const options = computed(() => {
    const result = rows.value.map((r) => ({
      value: r.id,
      label: [r.code, r.name].filter(Boolean).join(' · '),
      disabled: props.exclude?.includes(r.id),
    }));
    if (props.multiple) {
      const existing = new Set(result.map((o) => o.value));
      for (const id of props.values ?? []) {
        if (!id || existing.has(id)) continue;
        const cached = selectedMap.value[id];
        const fallbackLabel = cached ? [cached.code, cached.name].filter(Boolean).join(' · ') : props.historicalLabels?.[id];
        if (fallbackLabel) {
          result.unshift({ value: id, label: fallbackLabel, disabled: false });
          existing.add(id);
        }
      }
      return result;
    }
    const label = props.label || (selected.value?.id === props.value && selected.value?.name);
    if (props.value && label && !result.some((o) => o.value === props.value)) result.unshift({ value: props.value, label, disabled: false });
    return result;
  });
  const selectValue = computed(() => {
    if (props.multiple) {
      const known = new Set(options.value.map((o) => o.value));
      return (props.values ?? []).filter((id) => known.has(id));
    }
    return options.value.some((o) => o.value === props.value) ? props.value : undefined;
  });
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
    selectedMap.value = {};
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
  function select(raw?: Id | Id[]) {
    if (!allowed.value || props.disabled) return;
    if (props.multiple) {
      const ids = Array.isArray(raw) ? raw.filter((id) => Boolean(id) && !props.exclude?.includes(id)) : [];
      const nextMap: Record<Id, Row> = {};
      const picked: Row[] = [];
      for (const id of ids) {
        const hit =
          rows.value.find((row) => row.id === id) ||
          selectedMap.value[id] ||
          (props.historicalLabels?.[id] ? { id, name: props.historicalLabels[id] } : undefined);
        if (hit) {
          nextMap[id] = hit;
          picked.push(hit);
        }
      }
      selectedMap.value = nextMap;
      emit('update:values', ids);
      emit('pickMany', picked);
      return;
    }
    const id = Array.isArray(raw) ? raw[0] : raw;
    if (id && props.exclude?.includes(id)) return;
    selected.value = rows.value.find((row) => row.id === id);
    if (!id || selected.value) emit('pick', selected.value);
  }
</script>
