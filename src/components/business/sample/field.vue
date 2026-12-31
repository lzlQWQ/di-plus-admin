<template>
  <span v-if="readonly" class="value">{{ shown }}</span>
  <CommonSelect
    v-else-if="repairParams"
    :key="parent"
    type="sampleRepair"
    :value="value"
    :aria-label="label"
    :historical-labels="value && shown !== '—' ? { [value]: shown } : undefined"
    :params="repairParams"
    :placeholder="parent ? '选择或搜索' : field === 'repairReviewId' ? '先选样品订单' : '先选返修评审'"
    :disabled="!parent"
    remote-search
    @option-change="(id?: string, text?: string) => emit('change', id, text)"
  />
  <ArchiveBrowseField v-else-if="isOption(field)" v-slot="{ browsing }" :request="browseRequest"
    :label="label" :value="value" :context="row" :disabled="!!readonly || missingParent"
    @choose="chooseOption">
    <a-select
      :value="value"
      allow-clear
      show-search
      :filter-option="false"
      :placeholder="missingParent ? '请先选择来源' : placeholder || '选择或搜索'"
      :disabled="browsing || missingParent"
      :loading="loading"
      :options="choices"
      :aria-label="label"
      :dropdown-match-select-width="false"
      @search="search"
      @dropdown-visible-change="openOptions"
      @change="pick"
    >
      <template #option="{ label: text, value: id }">
        {{ text }}
        <small v-if="optionNote?.(id)" style="display: block; white-space: normal; overflow-wrap: anywhere; max-width: min(560px, 80vw)">{{ optionNote?.(id) }}</small>
      </template>
    </a-select>
  </ArchiveBrowseField>
  <a-select
    v-else-if="field === 'result'"
    :value="value"
    :options="['通过', '返修', '不通过'].map((value) => ({ value }))"
    :aria-label="label"
    @change="set"
  />
  <a-date-picker v-else-if="field === 'date' || field.endsWith('Date')" :value="value" value-format="YYYY-MM-DD" :aria-label="label" @change="set" />
  <a-input v-else :value="value" :aria-label="label" :inputmode="numeric.has(field) ? 'decimal' : 'text'" allow-clear @update:value="set" />
</template>
<script setup lang="ts">
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import { sampleRequest, type ArchiveOption } from '/@/components/business/archive-options';
  import { useOptionNotes } from '/@/components/business/workforce/references';
  import { computed, effectScope, ref, shallowRef, watch, onBeforeUnmount, onDeactivated } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { taskId } from '/@/api/business/sample/task-source';
  import { materialLinks, sampleModule, sampleSource } from './references';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { CommonSelectParams } from '/@/components/system/common-select/loaders';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi, isOption, labelKey, numeric, type Line, type Kind } from '/@/api/business/sample/sample-api';
  const props = defineProps<{ kind: Kind; field: string; row: Line; label: string; placeholder?: string; parent?: string; readonly?: boolean; browse?: boolean }>();
  const emit = defineEmits<{ change: [value?: string, label?: string] }>();
  const user = useUserStore();
  const value = computed(() => (props.row[props.field] == null ? undefined : String(props.row[props.field])));
  const shown = computed(() => (numeric.has(props.field) ? displayDecimal(value.value) : String(props.row[labelKey(props.field)] ?? '—')));
  const needsParent = computed(() => ['color', 'size', 'orderLineId'].includes(props.field));
  const missingParent = computed(() => props.field === 'orderLineId'
    ? props.kind !== 'schedule' || !taskId(props.parent)
    : needsParent.value && !props.parent);
  const browseRequest = computed(() => props.browse && !props.readonly ? sampleRequest(props.kind, props.field, props.parent) : undefined);
  function chooseOption(option: ArchiveOption) {
    if (!browseRequest.value || props.readonly || missingParent.value) return;
    reset();
    emit('change', option.id, option.label);
  }
  const repairParams = computed<CommonSelectParams | undefined>(() =>
    props.field === 'repairReviewId' || props.field === 'repairLineId' ? { repairField: props.field, repairParent: props.parent } : undefined
  );
  const items = ref<{ label: string; value: string }[]>([]),
    loading = ref(false);
  const choices = computed(() =>
    value.value && !items.value.some((c) => c.value === value.value) ? [{ value: value.value, label: shown.value }, ...items.value] : items.value
  );
  let epoch = 0,
    timer: ReturnType<typeof setTimeout>;
  function reset() {
    expanded.value = false;
    ++epoch;
    clearTimeout(timer);
    items.value = [];
    loading.value = false;
  }
  watch(() => [props.parent, props.field, props.readonly, user.permissionVersion, user.fieldPermissionMap], reset, { flush: 'sync' });
  onBeforeUnmount(reset);
  function set(v: unknown) {
    emit('change', v == null ? undefined : String(v));
  }
  function pick(v: unknown) {
    if (props.readonly || missingParent.value) return;
    const item = items.value.find((c) => c.value === v);
    if (props.field === 'orderLineId' && v != null && (!taskId(v) || !item?.label || loading.value)) return;
    emit('change', v == null ? undefined : String(v), item?.label);
  }
  function search(keyword: string) {
    clearTimeout(timer);
    ++epoch;
    timer = setTimeout(() => load(keyword), 240);
  }
  async function load(keyword = '') {
    if (props.readonly || missingParent.value) return;
    const session = captureSession(),
      token = ++epoch;
    loading.value = true;
    try {
      const res = await sampleApi(props.kind).options(props.field, keyword, needsParent.value ? props.parent : undefined);
      if (token !== epoch || !isCurrentSession(session) || props.readonly || missingParent.value) return;
      const seen = new Set<string>();
      const duplicate = new Set<string>();
      if (props.field === 'orderLineId') for (const option of res.data) {
        if (seen.has(option.id)) duplicate.add(option.id);
        seen.add(option.id);
      }
      items.value = res.data.filter((o) => props.field !== 'orderLineId' || (taskId(o.id) && o.label?.trim() && !duplicate.has(o.id)))
        .map((o) => ({ label: o.label, value: String(o.id) }));
    } finally {
      if (token === epoch) loading.value = false;
    }
  }

  // 长表只在当前展开的选择器内订阅候选值。关闭、切换来源或离开后释放订阅。
  const expanded = ref(false);
  const optionNote = shallowRef<(id: unknown) => string | undefined>();
  function openOptions(visible: boolean) {
    expanded.value = visible;
    if (visible) void load();
  }
  watch([expanded, () => props.kind, () => props.field] as const, ([visible, kind, key], _prior, cleanup) => {
    if (!visible || (key !== 'materialId' && !sampleSource(key))) return;
    const scope = effectScope();
    optionNote.value = scope.run(() => useOptionNotes(() => choices.value, () =>
      !props.readonly && !loading.value && user.hasPermission('sample:' + kind + ':query') &&
      user.canViewField(sampleModule(kind), key) && !!choices.value.length, key === 'materialId'
        ? materialLinks<{ value: string; label: string }>((row) => row.value, () =>
          user.canViewField(sampleModule(kind), kind === 'order' ? 'materials' : 'lines'))
        : [{ source: () => sampleSource(key), label: props.label, slot: key, id: (row) => row.value }]));
    cleanup(() => {
      scope.stop();
      optionNote.value = undefined;
    });
  });
  onDeactivated(reset);
</script>
<style scoped>
  .value {
    display: block;
    overflow-wrap: anywhere;
    padding: 5px 0;
  }
  .ant-select,
  .ant-picker,
  .ant-input-affix-wrapper {
    width: 100%;
    min-width: 0;
  }
</style>
