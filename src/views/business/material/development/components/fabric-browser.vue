<template>
  <RecordPanel :open="true" title="选择关联面料" :dialog-width="960" :dirty="false" @close="close">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="面料" class="query-form-item">
          <a-input v-model:value="keyword" allow-clear placeholder="编码或名称" :maxlength="200" :disabled="loading" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
            <a-button :disabled="loading" @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert v-if="failed" type="error" show-icon message="面料加载失败，请重新查询。" />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_FABRIC"
      :columns="displayColumns"
      :data-source="rows"
      :row-selection="selection"
      :custom-row="list.customRow"
      :query="query"
      :loading="loading"
      :pagination="false"
      :scroll="{ x: 'max-content' }"
      empty-hint="请调整查询条件后重试"
      row-key="id"
      size="small"
      bordered
      @query-change="load(1)"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'specifications'">{{ record.specifications?.join('、') || '—' }}</template>
        <template v-else-if="column.dataIndex === 'colors'">{{ record.colors?.map(materialColorLabel).join('、') || '—' }}</template>
        <template v-else-if="column.dataIndex === 'gramWeight'">{{ displayDecimal(record.gramWeight) || '—' }}</template>
        <template v-else>{{ record[column.dataIndex] || '—' }}</template>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <span class="record-count">单选后确认，或双击面料选用</span>
      <a-pagination
        :current="query.pageNum"
        :page-size="query.pageSize"
        :total="total"
        :disabled="loading"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-less-items
        show-quick-jumper
        @change="page"
      />
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消选料</a-button>
        <a-button type="primary" :disabled="!available(list.current)" @click="confirm(list.current)">选用面料</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { developmentAccess } from '/@/constants/business/material/development/development-const';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { materialItemApi } from '/@/api/business/material/item/item-api';
  import { materialColorLabel, type MaterialItemQueryDTO, type MaterialItemVO } from '/@/api/business/material/item/item-model';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ value?: Id }>();
  const emit = defineEmits<{ close: []; pick: [id: Id, code: string, name: string] }>();
  const { view, materialView } = developmentAccess(useUserStore());
  const query = reactive<PageParamModel & MaterialItemQueryDTO>({ pageNum: 1, pageSize: PAGE_SIZE });
  const keyword = ref(''),
    loading = ref(false),
    failed = ref(false),
    total = ref(0);
  const rows = shallowRef<MaterialItemVO[]>([]);
  const columns = computed(() =>
    [
      { title: '面料编码', dataIndex: 'code', width: 170, configurable: false },
      { title: '面料名称', dataIndex: 'name', width: 190, configurable: false },
      { title: '规格', dataIndex: 'specifications', width: 160, ellipsis: true },
      { title: '成分', dataIndex: 'composition', width: 166, ellipsis: true },
      { title: '克重（g/㎡）', dataIndex: 'gramWeight', width: 128 },
      { title: '颜色及色号', dataIndex: 'colors', width: 190, ellipsis: true },
    ].filter((column) => materialView(column.dataIndex))
  );
  const session = captureSession();
  let active = true,
    epoch = 0;
  const valid = (seq = epoch) => active && seq === epoch && isCurrentSession(session) && view('materialId');
  const rowAnchors = useReferenceAnchors();
  const materialFields = useReferenceFields<MaterialItemVO>({
    source: 'materialItem',
    slot: 'fabricCandidate',
    label: '面料',
    rows: () => rows.value,
    id: (row) => row.id,
    enabled: () => valid() && !failed.value && rowAnchors.visible('code', 'name'),
  });
  const displayColumns = computed(() => [
    ...columns.value,
    ...materialFields.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  const available = (row?: MaterialItemVO) => valid() && !loading.value && !!row?.id && !!row.code && !!row.name && row.disabledFlag !== true;
  const list = useRecordList(() => rows.value, { disabled: () => loading.value || !valid(), open: confirm });
  const selection = computed(() => ({
    type: 'radio',
    selectedRowKeys: list.current && available(list.current) ? [list.current.id] : [],
    getCheckboxProps: (row: MaterialItemVO) => ({ disabled: !available(row), 'aria-label': '选用' + (row.name || '面料') }),
    onChange: (keys: Id[]) => {
      const current = rows.value.find((row) => row.id === keys[0]);
      if (available(current)) list.locate(current?.id);
    },
  }));
  function close() {
    if (!active) return;
    active = false;
    ++epoch;
    emit('close');
  }
  function confirm(row?: MaterialItemVO) {
    if (!available(row) || !row?.code || !row.name || !rows.value.includes(row)) return;
    close();
    emit('pick', row.id, row.code, row.name);
  }
  function reset() {
    if (loading.value) return;
    keyword.value = '';
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function search() {
    query.keyword = keyword.value.trim();
    void load(1);
  }
  function page(at: number, size: number) {
    if (!loading.value) void load(size === query.pageSize ? at : 1, size);
  }
  async function load(pageNum: number, pageSize = query.pageSize) {
    if (!valid()) return;
    const seq = ++epoch;
    Object.assign(query, { pageNum, pageSize });
    failed.value = false;
    loading.value = true;
    rows.value = [];
    list.locate(undefined);
    try {
      // 正式档案接口按停用状态字段权限核验筛选条件，未授权时不发送隐藏列条件。
      const { data } = await materialItemApi.queryPage({ ...query, ...(materialView('disabledFlag') ? { disabledFlag: false } : {}) });
      if (!valid(seq)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      if (props.value && rows.value.some((row) => row.id === props.value)) list.locate(props.value);
    } catch (error) {
      if (valid(seq)) {
        total.value = 0;
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === epoch) loading.value = false;
    }
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) void load(1, PAGE_SIZE);
    }
  );
  onMounted(search);
  onBeforeUnmount(() => {
    active = false;
    ++epoch;
  });
</script>
