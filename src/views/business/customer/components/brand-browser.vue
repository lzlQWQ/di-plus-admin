<template>
  <a-modal
    open centered title="选择品牌" width="min(820px, calc(100vw - 16px))"
    :mask-closable="false" :body-style="{ maxHeight: 'calc(100dvh - 164px)', overflow: 'auto' }"
    @cancel="close"
  >
    <div class="filters">
      <a-input v-model:value="keyword" allow-clear autofocus :maxlength="100" :disabled="working"
        :placeholder="request.showCode ? request.showName ? '输入编码或名称' : '输入品牌编码' : '输入品牌名称'"
        aria-label="查找品牌" @keydown.enter.stop="enter" />
      <a-button type="primary" :disabled="working" @click="search()">查询</a-button>
      <a-button :disabled="working" @click="reset">重置</a-button>
    </div>
    <a-alert v-if="error" show-icon type="warning" :message="error" />
    <RecordTable
      :table-id="TABLE_ID_CONST.EMBEDDED.CUSTOMER_BRAND_BROWSER"
      :columns="columns" :data-source="rows" :query="query" :custom-row="list.customRow" :row-selection="selection"
      :loading="loading" :scroll="{ x: 'max-content', y: 'clamp(140px, calc(100dvh - 440px), 410px)' }"
      row-key="id" size="small" bordered :pagination="false" empty-hint="请调整品牌关键词或重置筛选"
      @query-change="page = 1"
    >
      <template #action>
        <span role="status">{{ changed ? '条件已变化，请先查询' : '双击或按 Enter 切换勾选，跨页保留选择。' }}</span>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <span>已选 {{ selected.length }} 项</span>
      <a-pagination :current="page" :total="matches.length" :page-size="size" :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal"
        show-size-changer show-less-items show-quick-jumper :disabled="working || changed" @change="switchPage" />
    </div>
    <template #footer>
      <a-space class="actions" wrap>
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :disabled="!canSubmit" :loading="confirming" @click="submit">
          {{ selected.length ? '带入所选（' + selected.length + '）' : '移除已选启用品牌' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { basicOptions, currentRequest, type BasicOption, type BrandRequest } from '/@/components/business/partner-options';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useRecordList } from '/@/components/framework/record-list';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ request: BrandRequest; initial: Id[]; disabled: boolean }>();
  const emit = defineEmits<{ close: []; choose: [ids: Id[]] }>();
  const session = captureSession();
  const user = useUserStore();
  const revision = user.permissionVersion;
  const initial = new Set(props.initial);
  const selected = ref<Id[]>([...initial]);
  const options = shallowRef<BasicOption[]>([]);
  const keyword = ref(''), applied = ref(''), error = ref('');
  const loading = ref(false), confirming = ref(false);
  const page = ref(1), size = ref(PAGE_SIZE);
  const query = reactive<HeaderQuery>({});
  let active = true;
  const current = () => active && !props.disabled && isCurrentSession(session) && user.permissionVersion === revision &&
    !!currentRequest(props.request);
  const working = computed(() => loading.value || confirming.value);
  const changed = computed(() => keyword.value.trim() !== applied.value);
  const blocked = () => working.value || changed.value || !!error.value || !current();
  const canSubmit = computed(() => !blocked() &&
    (selected.value.length !== initial.size || selected.value.some(id => !initial.has(id))));
  const matches = computed(() => {
    const term = applied.value.toLocaleLowerCase();
    return queryLocal(options.value.filter(item => !term || item.label.toLocaleLowerCase().includes(term)), query);
  });
  const rows = computed(() => matches.value.slice((page.value - 1) * size.value, page.value * size.value));
  const list = useRecordList(() => rows.value, { disabled: blocked, open: toggle });
  const fields = useReferenceFields<BasicOption>({
    source: 'productBrand', label: '品牌', slot: 'customerBrand', view: 'list',
    rows: () => rows.value, id: row => row.id, enabled: () => props.request.showName && !blocked(),
  });
  const columns = computed(() => [
    { title: '品牌', dataIndex: 'label', width: 320 },
    ...(!fields.loading.value && !fields.failed.value && props.request.showName && !blocked()
      ? fields.columns.value.map(column => ({ ...column, headerQuery: 'resize' as const })) : []),
  ]);
  const selection = computed(() => {
    const visible = new Set(rows.value.map(row => row.id));
    return {
      ...list.table.rowSelection,
      selectedRowKeys: selected.value.filter(id => visible.has(id)),
      onChange(keys: (string | number)[]) {
        if (blocked()) return;
        // 只把当前页的勾选变化合并回草稿。其余页和筛选前选择保持原顺序。
        const checked = new Set(keys.filter((id): id is Id => typeof id === 'string' && visible.has(id)));
        const retained = new Set(selected.value.filter(id => !visible.has(id) || checked.has(id)));
        for (const id of checked) retained.add(id);
        selected.value = [...retained];
      },
    };
  });

  function toggle(row: BasicOption) {
    if (blocked() || !rows.value.includes(row)) return;
    selected.value = selected.value.includes(row.id) ? selected.value.filter(id => id !== row.id) : [...selected.value, row.id];
  }
  function search(exact = false) {
    if (working.value || !current()) return;
    applied.value = keyword.value.trim();
    page.value = 1;
    const only = matches.value[0];
    if (!exact || !props.request.showCode || !applied.value || matches.value.length !== 1 || !only || blocked()) return;
    // 回车只追加唯一精确编码，重复回车也不会删除。最终仍须明确确认全部选择。
    const matched = props.request.showName ? only.label.startsWith(applied.value + ' · ') : only.label === applied.value;
    if (matched && !selected.value.includes(only.id)) selected.value = [...selected.value, only.id];
  }
  function enter(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    search(true);
  }
  function reset() {
    if (working.value || !current()) return;
    keyword.value = '';
    query.headerFilters = [];
    query.headerSort = undefined;
    search();
  }
  function switchPage(next: number, count: number) {
    if (blocked() || !PAGE_SIZE_OPTIONS.includes(String(count))) return;
    page.value = size.value === count ? next : 1;
    size.value = count;
  }
  function close() {
    if (!active) return;
    active = false;
    emit('close');
  }
  async function load() {
    if (!current()) return;
    loading.value = true;
    try {
      const data = await basicOptions(props.request);
      if (!current()) return;
      const visible = new Set(data.map(item => item.id));
      if ([...initial].some(id => !visible.has(id))) error.value = '原选品牌已变化，请关闭并重新核对客户资料。';
      else options.value = data;
    } catch {
      if (current()) error.value = '品牌读取失败，请关闭后重试。';
    } finally {
      if (current()) loading.value = false;
    }
  }
  async function submit() {
    if (!canSubmit.value || blocked()) return;
    const ids = [...selected.value];
    const before = new Map(options.value.map(item => [item.id, item]));
    confirming.value = true;
    try {
      const fresh = await basicOptions(props.request);
      if (!current()) return;
      const now = new Map(fresh.map(item => [item.id, item]));
      for (const id of new Set([...initial, ...ids])) {
        const saved = before.get(id), found = now.get(id);
        if (!saved || !found || found.label !== saved.label || found.version !== saved.version) {
          options.value = [];
          error.value = '品牌可用范围或资料已变化，请关闭并重新选择。';
          return;
        }
      }
      if (changed.value) return;
      active = false;
      emit('choose', ids);
    } catch {
      if (current()) error.value = '无法复核所选品牌，请关闭后重试。';
    } finally {
      if (current()) confirming.value = false;
    }
  }
  watch([() => user.permissionVersion, () => user.loginStamp, () => user.permissionsReady], close, { flush: 'sync' });
  watch(PAGE_SIZE_OPTIONS, () => {
    if (!PAGE_SIZE_OPTIONS.includes(String(size.value))) {
      size.value = PAGE_SIZE;
      page.value = 1;
    }
  });
  onMounted(load);
  onBeforeUnmount(() => { active = false; });
</script>
<style scoped>
  .filters, .actions { display: flex; justify-content: flex-start; align-items: center; flex-wrap: wrap; gap: 8px; }
  .filters { margin-bottom: 12px; }
  .filters > :first-child { flex: 1 1 190px; min-width: 0; }
  .actions { width: 100%; }
</style>
