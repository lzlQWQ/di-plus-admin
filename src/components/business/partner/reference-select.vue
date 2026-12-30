<template>
  <span v-if="allowed" class="partner-select" :style="$attrs.style as StyleValue">
    <a-select
      v-bind="$attrs"
      :mode="multiple ? 'multiple' : undefined"
      :value="selectValue"
      :options="options"
      :placeholder="nameOnly ? '档案名称' : placeholder"
      :loading="loading"
      :disabled="disabled"
      :filter-option="false"
      :show-search="true"
      :dropdown-style="summaries.size ? { minWidth: 'min(460px, 90vw)', maxWidth: '90vw' } : undefined"
      allow-clear
      style="width: 100%; min-width: 0; flex: 1 1 auto"
      @dropdown-visible-change="toggleOptions"
      @search="search"
      @popup-scroll="scroll"
      @change="select"
    >
      <template #option="item">
        <span
          v-candidate="item.value" class="partner-option"
          :title="summaries.has(item.value) ? item.label + '\u3000' + summaries.get(item.value) : archiveFilter ? item.label : undefined"
        >
          <span>{{ item.label }}</span>
          <span v-if="summaries.has(item.value)" class="partner-values">{{ summaries.get(item.value) }}</span>
        </span>
      </template>
    </a-select>
    <a-popover
      v-if="chosen.length"
      :open="preview && !opened"
      trigger="click"
      :destroy-tooltip-on-hide="true"
      placement="bottomRight"
      @open-change="togglePreview"
    >
      <template #content>
        <div class="partner-preview" aria-live="polite" tabindex="0" @keydown.esc.stop.prevent="preview = false">
          <span v-if="previewFields.loading.value">正在读取档案资料…</span>
          <span v-else-if="!previewColumns.length">暂无可显示的扩展资料</span>
          <template v-else>
            <section v-for="item in chosen" :key="item.value">
              <strong>{{ item.label }}</strong>
              <dl>
                <template v-for="col in previewColumns" :key="col.key">
                  <dt>{{ col.title }}</dt>
                  <dd>{{ col.companyDisplay(item) }}</dd>
                </template>
              </dl>
            </section>
          </template>
        </div>
      </template>
      <button
        type="button" class="partner-inspect" title="查看已选档案资料" aria-label="查看已选档案资料" :aria-expanded="preview"
        @click.stop @mousedown.stop @dblclick.stop @keydown.esc.stop.prevent="preview = false"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
          <circle cx="8" cy="8" r="6.4" />
          <path d="M8 7v4M8 4.5v.4" stroke-linecap="round" />
        </svg>
      </button>
    </a-popover>
  </span>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowReactive, watch, type ObjectDirective, type StyleValue } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { Id } from '/@/types/id';
  import { canReference, type PartnerKind } from './reference';

  defineOptions({ inheritAttrs: false });
  type Row = { id: Id; name: string; code?: string };
  type Candidate = Row & { filterCode?: string; inactive?: boolean };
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
    /** 历史申请单选筛选。仅在有权时用编码和停用提示区分同名档案。 */
    archiveFilter?: boolean;
    exclude?: Id[];
  }>();
  const emit = defineEmits<{
    pick: [Row | undefined];
    'update:values': [Id[]];
    pickMany: [Row[]];
  }>();
  const allowed = computed(() => canReference(props.kind));
  const user = useUserStore();
  const displayArchive = computed(() => props.archiveFilter && !props.multiple);
  // 通用 keyword 会同时匹配简称、外码，以及供应商的联系人、电话和税号。
  // 申请筛选不借用不可见字段，缺任一项权限时只发经过字段校验的名称条件。
  const nameOnly = computed(() => {
    if (!displayArchive.value) return false;
    const fields = ['code', 'name', 'shortName', 'externalCode'];
    if (props.kind === 'supplier') fields.push('contactName', 'contactPhone', 'enterpriseTaxNumber');
    const resource = props.kind === 'factory' ? 'partnerFactory' : 'partnerSupplier';
    return fields.some((key) => !user.canViewField(resource, key));
  });
  const showSupplierCode = computed(() => displayArchive.value && props.kind === 'supplier' && user.canViewField('partnerSupplier', 'code'));
  const showStatus = computed(() =>
    displayArchive.value && props.includeDisabled && user.canViewField(props.kind === 'factory' ? 'partnerFactory' : 'partnerSupplier', 'status')
  );
  function optionLabel(row: Candidate) {
    const name = [showSupplierCode.value ? row.filterCode : row.code, row.name].filter(Boolean).join(' · ');
    return showStatus.value && row.inactive ? '（停用）' + name : name;
  }
  const selected = ref<Candidate>();
  const selectedMap = ref<Record<Id, Row>>({});
  const rows = ref<Candidate[]>([]);
  const loading = ref(false);
  const options = computed(() => {
    const result = rows.value.map((r) => ({
      value: r.id,
      label: optionLabel(r),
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
    const current = selected.value;
    const label = props.label || (current && current.id === props.value && (displayArchive.value ? optionLabel(current) : current.name));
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
  type Option = (typeof options.value)[number];
  const opened = ref(false);
  const preview = ref(false);
  const valid = (item: Option) => !!item.label && item.label !== '—' && item.label !== item.value &&
    !item.disabled && !props.exclude?.includes(item.value) && /^[1-9]\d*$/.test(item.value);
  const chosen = computed(() => {
    const lookup = new Map(options.value.map((item) => [item.value, item]));
    const keys = props.multiple ? props.values ?? [] : props.value ? [props.value] : [];
    return keys.flatMap((id) => {
      const hit = lookup.get(id);
      return hit && valid(hit) ? [hit] : [];
    });
  });
  watch(chosen, (items) => { if (!items.length) preview.value = false; });
  // 虚拟滚动会复用元素。只投影当前真实挂载的可选记录，不反查手工标签、排除项或旧搜索页。
  const candidates = shallowReactive(new Map<HTMLElement, Id>());
  function register(el: HTMLElement, { value }: { value: Id }) {
    if (value) candidates.set(el, value);
    else candidates.delete(el);
  }
  const vCandidate: ObjectDirective<HTMLElement, Id> = {
    mounted: register, updated: register, unmounted: (el) => { candidates.delete(el); },
  };
  const visibleOptions = computed(() => {
    if (!opened.value) return [];
    const ids = new Set(candidates.values());
    const actual = new Set(rows.value.map((row) => row.id));
    return options.value.filter((item) => valid(item) && ids.has(item.value) && actual.has(item.value));
  });
  // 上层仅在目标引用字段可见时挂载。候选与已选分开按需读取，表格内不会逐行预取。
  function readOptions(view: 'list' | 'detail') {
    const input = view === 'detail' ? chosen : visibleOptions;
    const enabled = () => allowed.value && !!input.value.length && (view === 'list' ? opened.value && !props.disabled : preview.value && !opened.value);
    const refs = useReferenceFields<Option>({
      source: () => props.kind === 'factory' ? 'partnerFactory' : 'partnerSupplier',
      label: '供方', slot: 'partner', view,
      enabled,
      rows: () => enabled() ? input.value : [],
      id: (item) => enabled() && valid(item) ? item.value : undefined,
    });
    return { loading: refs.loading, columns: computed(() => enabled() && !refs.loading.value && !refs.failed.value ? refs.columns.value : []) };
  }
  const candidatesFields = readOptions('list');
  const previewFields = readOptions('detail');
  const previewColumns = previewFields.columns;
  const summaries = computed(() => {
    const map = new Map<Id, string>();
    for (const item of visibleOptions.value) {
      const values = candidatesFields.columns.value.flatMap((col) => {
        const value = col.companyDisplay(item);
        return value && value !== '—' ? [col.title + ' ' + value] : [];
      });
      if (values.length) map.set(item.value, values.join('\u3000'));
    }
    return map;
  });
  function togglePreview(value: boolean) {
    preview.value = value && !opened.value && !!chosen.value.length;
  }
  function toggleOptions(value: boolean) {
    preview.value = false;
    opened.value = value && allowed.value && !props.disabled;
    if (opened.value) search('');
    else {
      clearTimeout(timer);
      ticket++;
      loading.value = false;
    }
  }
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
  watch([allowed, () => props.kind, () => props.includeDisabled, displayArchive, () => user.loginStamp, () => user.permissionVersion], () => {
    reset();
    opened.value = false;
    preview.value = false;
    selected.value = undefined;
    selectedMap.value = {};
  });
  watch(nameOnly, reset);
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
    if (!allowed.value || !opened.value || loading.value || props.disabled) return;
    const session = captureSession();
    const request = ++ticket;
    loading.value = true;
    try {
      const term = keyword && nameOnly.value ? { headerFilters: [{ field: 'name', value: keyword }] } : { keyword: keyword || undefined };
      const q = { pageNum: page + 1, pageSize: PAGE_SIZE, ...term, status: props.includeDisabled ? undefined : 1 };
      const { data } = props.kind === 'factory' ? await factoryApi.queryPage(q) : await supplierApi.queryPage(q);
      if (ticket !== request || !allowed.value || !isCurrentSession(session)) return;
      page++;
      more = page * q.pageSize < Number(data.total);
      for (const row of data.list ?? []) {
        if (displayArchive.value && (typeof row.id !== 'string' || !/^[1-9]\d*$/.test(row.id))) continue;
        if (!row.name || (props.kind === 'factory' && !row.code) || rows.value.some((item) => item.id === row.id)) continue;
        const item: Candidate = { id: row.id, name: row.name, code: props.kind === 'factory' ? row.code ?? undefined : undefined };
        if (showSupplierCode.value) item.filterCode = row.code ?? undefined;
        if (showStatus.value && row.status === 0) item.inactive = true;
        rows.value.push(item);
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
    if (!id) emit('pick', undefined);
    else if (selected.value) {
      const { name, code } = selected.value;
      // 筛选展示的编码和停用提示不进入调用方的草稿。
      emit('pick', displayArchive.value ? { id, name, code } : selected.value);
    }
  }
</script>

<style scoped>
  .partner-select {
    display: inline-flex;
    align-items: center;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    vertical-align: middle;
  }
  .partner-option {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }
  .partner-option > span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .partner-option > span:first-child {
    min-width: 34%;
  }
  .partner-values {
    flex: 1 1 52%;
    color: var(--di-text-secondary);
    font-size: 0.93em;
  }
  .partner-inspect {
    display: inline-grid;
    place-items: center;
    flex: 0 0 28px;
    height: 28px;
    padding: 0;
    color: var(--ant-primary-color, currentColor);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 4px;
  }
  .partner-inspect:hover,
  .partner-inspect:focus-visible {
    outline: 1px solid currentColor;
    outline-offset: -2px;
  }
  .partner-preview {
    max-width: min(500px, 80vw);
    max-height: min(380px, 50dvh);
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .partner-preview dl {
    display: grid;
    grid-template-columns: minmax(84px, 1fr) minmax(120px, 2fr);
    gap: 4px 16px;
    margin: 8px 0;
  }
  .partner-preview dt {
    color: var(--di-text-secondary);
  }
  .partner-preview dd {
    margin: 0;
  }
</style>
