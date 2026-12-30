<template>
  <a-button
    v-if="allowed"
    :disabled="disabled || (multiple && !capacity)"
    :title="multiple && !capacity ? '明细已达上限，请先移除不需要的行。' : undefined"
    @click="showModal"
  >
    选择{{ kinds[kind] }}
  </a-button>
  <RecordPanel :open="open" :title="'选择' + kinds[kind]" :dialog-width="880" :dirty="false" @close="close">
    <a-form v-if="!review" class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="名称">
          <a-input v-model:value="keyword" :disabled="busy" :maxlength="64" placeholder="输入名称" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="verifying">查询</a-button>
            <a-button :disabled="busy" @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert v-if="problem" show-icon type="warning" :message="problem" class="picker-warning" />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      :key="review ? 'selected' : 'candidates'"
      ref="table"
      :table-id="review ? TABLE_ID_CONST.BUSINESS.QUALITY_CRITERION_SELECTED : TABLE_ID_CONST.BUSINESS.QUALITY_CRITERION_PICKER"
      :data-source="records"
      :columns="sourceDisplayColumns"
      :custom-row="list.customRow"
      :row-selection="selection"
      :query="review ? undefined : query"
      :local-page="review ? localPage : undefined"
      row-key="id"
      :loading="loading || verifying"
      :pagination="false"
      :scroll="{ x: 'max-content' }"
      size="small"
      bordered
      @query-change="onQuery"
      @local-rows="syncRows"
    >
      <template #action>
        <template v-if="multiple">
          <a-button :disabled="busy || (!review && !chosen.size)" @click="switchView">
            {{ review ? '返回候选' : '查看已选（' + chosen.size + '）' }}
          </a-button>
          <a-button v-if="chosen.size" :disabled="busy" @click="clearSelection">清空已选</a-button>
          <a-button v-if="review && table?.hasQuery" :disabled="busy" @click="reveal(0)">清除筛选与排序</a-button>
          <span class="picker-hint" role="status">{{ hint }}</span>
        </template>
        <span v-else class="picker-hint">单击定位，双击或按回车选用。</span>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'name'">
          <span class="picker-label">{{ record.name || '—' }}</span>
          <a-tag v-if="record.id === failedId" class="picker-state" color="warning">核对失败</a-tag>
          <a-tag v-else-if="reason(record)" class="picker-state">{{ reason(record) }}</a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'parentName'">{{ record.parentName || '—' }}</template>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <span v-if="multiple" class="record-count">已选 {{ chosen.size }} 项</span>
      <a-pagination
        :current="review ? reviewPage : query.pageNum"
        :page-size="review ? reviewSize : query.pageSize"
        :total="review ? matched.length : total"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        :disabled="busy"
        show-size-changer
        show-quick-jumper
        show-less-items
        @change="changePage"
      />
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :loading="verifying" :disabled="cannotConfirm" @click="confirm()">
          {{ confirmLabel }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, getSessionGeneration, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { criterionAccess, kinds, parents } from '/@/constants/business/quality/criterion/criterion-const';
  import { qualityCriterionApi as api } from '/@/api/business/quality/criterion/criterion-api';
  import type { CriterionKind, CriterionQuery, QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';
  import type { Id } from '/@/types/id';

  type Choice = { item: QualityCriterionVO; levels: QualityCriterionVO[] };
  const props = defineProps<{
    kind: CriterionKind;
    disabled?: boolean;
    withLevels?: boolean;
    target?: object;
    remaining?: number;
    uniqueNames?: boolean;
    existing?: (item: QualityCriterionVO) => string | undefined;
    applyBatch?: (choices: Choice[]) => string | undefined;
  }>();
  const emit = defineEmits<{ pick: [item: QualityCriterionVO, levels: QualityCriterionVO[]] }>();
  const user = useUserStore();
  const { view } = criterionAccess(user);
  const multiple = computed(() => !!props.applyBatch);
  const capacity = computed(() => Math.max(0, props.remaining ?? 0));
  const allowed = computed(() =>
    ['name', 'kind', 'disabledFlag', 'parentId'].every(view) &&
    (!(props.withLevels || multiple.value) || props.kind !== 'ITEM' || view('accepted'))
  );
  const open = ref(false);
  const loading = ref(false);
  const verifying = ref(false);
  const busy = computed(() => loading.value || verifying.value || !!props.disabled);
  const verified = ref(0);
  const failedId = ref<Id>();
  const problem = ref('');
  const review = ref(false);
  const keyword = ref('');
  const total = ref(0);
  const query = reactive<CriterionQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = shallowRef<QualityCriterionVO[]>([]);
  // 候选由服务端分页。已选由本地按勾选顺序独立保存，仅在最后一次核验全数通过时修改父草稿。
  const chosen = shallowRef(new Map<Id, QualityCriterionVO>());
  const selected = computed(() => [...chosen.value.values()]);
  const selectedNames = computed(() => new Set(selected.value.map((item) => item.name?.trim())));
  const records = computed(() => review.value ? selected.value : rows.value);
  const {
    detailTable: table, localPage, page: reviewPage, size: reviewSize, matched, offset, switchPage, reveal, syncRows, queryChanged,
  } = useDetailPage(selected);
  const visible = computed(() => review.value ? matched.value.slice(offset.value, offset.value + reviewSize.value) : rows.value);
  const list = useRecordList(() => visible.value, {
    disabled: () => !open.value || busy.value,
    open: (row) => {
      if (!multiple.value) confirm(row);
      else toggle(row);
    },
  });
  const columns = computed(() => {
    const parent = parents[props.kind];
    return [
      { dataIndex: 'name', title: kinds[props.kind] + '名称', width: 240, configurable: false },
      ...(parent ? [{ dataIndex: 'parentName', title: kinds[parent], width: 170, headerQuery: review.value ? true : 'resize', configurable: false }] : []),
      ...(view('sortOrder') ? [{ dataIndex: 'sortOrder', title: '顺序', width: 100 }] : []),
      ...(view('nameEn') ? [{ dataIndex: 'nameEn', title: '英文名称', width: 144 }] : []),
      ...(view('remark') ? [{ dataIndex: 'remark', title: '备注', width: 166 }] : []),
    ];
  });
  const hasOtherPages = computed(() => {
    const current = new Set(rows.value.map((row) => row.id));
    return selected.value.some((row) => !current.has(row.id));
  });
  const filtered = computed(() => review.value && matched.value.length !== selected.value.length);
  const cannotConfirm = computed(() => busy.value || !allowed.value || (
    multiple.value
      ? !chosen.value.size || chosen.value.size > capacity.value || filtered.value
      : !list.current || !!reason(list.current)
  ));
  const confirmLabel = computed(() => {
    if (!multiple.value) return '选用当前行';
    if (verifying.value) return '核对中 ' + verified.value + ' / ' + chosen.value.size;
    if (!review.value && hasOtherPages.value) return '核对已选（' + chosen.value.size + '）';
    return chosen.value.size ? '带入已选（' + chosen.value.size + '）' : '带入已选';
  });
  const hint = computed(() => {
    if (chosen.value.size > capacity.value) return '已超出明细上限，请再取消 ' + (chosen.value.size - capacity.value) + ' 项。';
    if (filtered.value) return '请先清除筛选，核对全部已选项目。';
    if (review.value) return '取消勾选可移除，带入顺序按最初勾选顺序。';
    return '跨页保留选择，还可选 ' + Math.max(0, capacity.value - chosen.value.size) + ' 项。';
  });

  function reason(row: QualityCriterionVO): string | undefined {
    if (!row.id || !row.name?.trim() || row.version == null || row.kind !== props.kind || row.disabledFlag !== false) return '不可选';
    const existing = props.existing?.(row);
    if (existing) return existing;
    const prior = chosen.value.get(row.id);
    if (prior && prior.version !== row.version) return '来源已变，请重新勾选';
    if (props.uniqueNames && !prior && selectedNames.value.has(row.name.trim())) return '已选同名项目';
  }
  const selection = computed(() => multiple.value ? {
    selectedRowKeys: visible.value.filter((row) => chosen.value.has(row.id)).map((row) => row.id),
    hideSelectAll: review.value,
    getCheckboxProps: (row: QualityCriterionVO) => ({
      disabled: busy.value || (!chosen.value.has(row.id) && (!!reason(row) || chosen.value.size >= capacity.value)),
      'aria-label': (chosen.value.has(row.id) ? '取消选择' : '选择') + (row.name || kinds[props.kind]),
    }),
    onChange: selectPage,
  } : undefined);
  function selectPage(ids: Id[]) {
    if (!active() || busy.value || !multiple.value) return;
    const accepted = new Set(ids);
    const next = new Map(chosen.value);
    for (const item of visible.value) if (!accepted.has(item.id)) next.delete(item.id);
    const names = new Set([...next.values()].map((row) => row.name?.trim()));
    for (const row of visible.value) {
      if (next.has(row.id) || !accepted.has(row.id) || reason(row)) continue;
      if (props.uniqueNames && names.has(row.name?.trim())) {
        problem.value = '存在同名项目，请分别勾选需要的项目。';
        return;
      }
      if (next.size >= capacity.value) {
        problem.value = '所选数量超过可用行数，请减少本次勾选。';
        return;
      }
      names.add(row.name?.trim());
      next.set(row.id, row);
    }
    problem.value = '';
    if (failedId.value && !next.has(failedId.value)) failedId.value = undefined;
    chosen.value = next;
    if (review.value && !next.size) switchView();
  }
  function toggle(row: QualityCriterionVO) {
    const ids = new Set(selection.value?.selectedRowKeys);
    if (ids.has(row.id)) ids.delete(row.id);
    else if (!reason(row)) ids.add(row.id);
    selectPage([...ids]);
  }
  function clearSelection() {
    if (busy.value) return;
    chosen.value = new Map();
    failedId.value = undefined;
    problem.value = '';
    if (review.value) switchView();
  }
  let refreshCandidates = false;
  function switchView() {
    if (busy.value || (!review.value && !chosen.value.size)) return;
    // 当前表格仍指向服务端候选，不能清空它的表头筛选和排序。
    if (!review.value) queryChanged();
    review.value = !review.value;
    list.locate(undefined);
    if (!review.value && refreshCandidates) void load(1);
  }

  let epoch = 0;
  let session: ReturnType<typeof captureSession> | undefined;
  const active = (token = epoch) => open.value && token === epoch && !!session && isCurrentSession(session) && allowed.value && !props.disabled;
  function close() {
    ++epoch;
    open.value = false;
    rows.value = [];
    chosen.value = new Map();
    refreshCandidates = false;
    session = undefined;
    review.value = false;
    failedId.value = undefined;
    problem.value = '';
    total.value = 0;
    loading.value = false;
    verifying.value = false;
    list.locate(undefined);
  }
  function showModal() {
    if (!allowed.value || props.disabled || open.value || (multiple.value && !capacity.value)) return;
    session = captureSession();
    open.value = true;
    reset();
  }
  function reset() {
    if (!active() || busy.value) return;
    keyword.value = '';
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function search() {
    if (busy.value || review.value) return;
    query.keyword = keyword.value.trim();
    void load(1);
  }
  function onQuery() {
    if (review.value) queryChanged();
    else void load(1);
  }
  function changePage(page: number, size: number) {
    if (busy.value) return;
    if (review.value) switchPage(page, size);
    else void load(size === query.pageSize ? page : 1, size);
  }
  async function load(pageNum: number, pageSize = query.pageSize) {
    if (!active() || review.value || verifying.value) return;
    const token = ++epoch;
    refreshCandidates = false;
    loading.value = true;
    rows.value = [];
    list.locate(undefined);
    problem.value = '';
    Object.assign(query, { pageNum, pageSize });
    try {
      const { data } = await api.page({ ...query, kind: props.kind, disabledFlag: false });
      if (!active(token)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (active(token)) {
        total.value = 0;
        problem.value = '加载失败，请重新查询。';
        errorReporter.captureError(error);
      }
    } finally {
      if (token === epoch) loading.value = false;
    }
  }

  function validateSource(original: QualityCriterionVO, data: QualityCriterionVO[]): Choice | undefined {
    const [item, ...levels] = data;
    if (!item || item.id !== original.id || item.version !== original.version || item.name !== original.name || reason(item) ||
      levels.some((level) => item.kind !== 'ITEM' || level.kind !== 'LEVEL' || level.parentId !== item.id ||
        level.disabledFlag !== false || !level.name || level.accepted == null)) return;
    return { item, levels };
  }
  function markFailed(row: QualityCriterionVO, index: number) {
    failedId.value = row.id;
    if (review.value) reveal(index);
    problem.value = '“' + row.name + '”核对失败，请重试或重新查询后勾选。本批未带入。';
  }
  async function confirm(current = list.current) {
    if (!active() || busy.value) return;
    if (!multiple.value) {
      if (!current || !visible.value.includes(current) || reason(current)) return;
      if (!props.withLevels) {
        emit('pick', current, []);
        close();
        return;
      }
    }
    if (multiple.value && cannotConfirm.value) return;
    if (!review.value && hasOtherPages.value) return switchView();
    const token = ++epoch;
    verifying.value = true;
    verified.value = 0;
    failedId.value = undefined;
    problem.value = '';
    const requested = multiple.value ? selected.value : [current!];
    try {
      // 原选用接口在同一读视图校验每个项目的版本、状态和值域。限制并发，批内按勾选顺序回填。
      const result: Choice[] = [];
      for (let start = 0; start < requested.length; start += 4) {
        if (!active(token)) return;
        const batch = requested.slice(start, start + 4);
        const invalid = batch.findIndex((item) => reason(item));
        if (invalid >= 0) return markFailed(batch[invalid], start + invalid);
        const responses = await Promise.allSettled(batch.map((item) => api.selection(item)));
        if (!active(token)) return;
        for (const [index, response] of responses.entries()) {
          const original = batch[index];
          const choice = response.status === 'fulfilled' ? validateSource(original, response.value.data) : undefined;
          if (!choice) {
            if (response.status === 'rejected') errorReporter.captureError(response.reason);
            return markFailed(original, start + index);
          }
          result.push(choice);
          verified.value++;
        }
      }
      if (!active(token)) return;
      if (!props.applyBatch) {
        emit('pick', result[0].item, result[0].levels);
        close();
        return;
      }
      if (requested !== selected.value) return;
      if (result.length > capacity.value) {
        problem.value = '可用行数已变化，请减少本次勾选。';
        return;
      }
      const issue = props.applyBatch(result);
      if (issue) {
        problem.value = issue;
        return;
      }
      close();
    } catch (error) {
      if (active(token)) {
        problem.value = '项目核对失败，本批未带入。请核对已选项目并重新查询。';
        errorReporter.captureError(error);
      }
    } finally {
      if (token === epoch) {
        verifying.value = false;
        if (!review.value && refreshCandidates) void load(1);
      }
    }
  }
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) return;
    query.pageSize = PAGE_SIZE;
    query.pageNum = 1;
    if (!open.value) return;
    refreshCandidates = true;
    if (!review.value && !verifying.value) void load(1);
  });
  watch(() => [props.kind, props.target, props.disabled, props.withLevels, multiple.value, user.permissionVersion, user.fieldPermissionMap, allowed.value, getSessionGeneration()], close);
  onBeforeUnmount(close);

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => records.value, [
    {
      source: 'qualityCriterion', label: '检验参数', slot: 'criterionId',
      enabled: () => open.value && allowed.value && !loading.value && rowAnchors.visible('name'), id: row => row.id,
    },
    {
      source: 'qualityCriterion', label: '上级', slot: 'parentId',
      enabled: () => open.value && allowed.value && !!parents[props.kind] && !loading.value && rowAnchors.visible('parentName'),
      id: row => row.parentId,
    },
  ]);
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>
<style scoped>
  .picker-hint { color: var(--di-secondary); }
  .picker-label { overflow-wrap: anywhere; }
  .picker-state { margin-inline: 6px 0; }
  .picker-warning { margin-bottom: 8px; }
</style>
