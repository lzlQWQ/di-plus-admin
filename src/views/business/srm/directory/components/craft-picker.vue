<template>
  <RecordPanel :open="open" title="选择加工工艺" :dialog-width="740" @close="close">
    <template v-if="open && allowed">
      <a-form v-if="!reviewing" class="query-form" :model="query" :disabled="busy" @finish="search">
        <a-row class="query-form-row">
          <a-form-item label="名称" class="query-form-item"><a-input v-model:value.trim="name" allow-clear /></a-form-item>
          <a-form-item class="query-form-item"
            ><a-space>
              <a-button type="primary" html-type="submit">查询</a-button>
              <a-button @click="reset">重置</a-button>
            </a-space></a-form-item
          >
        </a-row>
      </a-form>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="busy || !count" @click="review">{{ reviewing ? '返回候选' : '查看已选（' + count + '）' }}</a-button>
          <a-button :disabled="busy || !count" @click="clear">清空选择</a-button>
        </div>
        <div class="table-setting-block" :style="{ display: reviewing ? 'none' : undefined }">
          <TableOperator
            v-model="columns"
            :refresh="load"
            :show-fullscreen="false"
            :table-id="TABLE_ID_CONST.SRM.DIRECTORY_CRAFTS"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failure" type="error" show-icon :message="failure" />
      <RecordTable
        :key="reviewing ? 'review' : 'candidates'"
        row-key="id"
        size="small"
        bordered
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        :loading="busy"
        :query="reviewing ? undefined : query"
        :scroll="{ x: 'max-content', y: 'min(44dvh,440px)' }"
        v-bind="tableBinding"
        @query-change="pageChange(1, query.pageSize)"
      >
        <template #bodyCell="{ column, text, record }">
          <template v-if="column.dataIndex === 'name'">{{ text }} <a-tag v-if="excluded.includes(record.id)">已关联</a-tag></template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count" aria-live="polite">已选 {{ count }} 项，最多可追加 {{ Math.max(0, 200 - excluded.length) }} 项</span>
        <a-pagination
          v-if="!reviewing"
          :disabled="busy"
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :total="total"
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          @change="pageChange"
        />
      </div>
    </template>
    <template #footer="{ close: leave }">
      <a-space wrap style="margin-right: auto">
        <a-button @click="leave()">取消</a-button>
        <a-button type="primary" :loading="appending" :disabled="busy || !targets.length || !allowed" @click="append">
          {{ needsReview ? '核对已选（' + count + '）' : count ? '追加所选（' + count + '）' : '追加当前行' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, reactive, ref, shallowRef, watch } from 'vue';
  import { productCraftApi } from '/@/api/business/product/craft/craft-api';
  import type { ProductCraftVO, ProductCraftQueryDTO } from '/@/api/business/product/craft/craft-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useSrmReference } from '/@/components/business/srm/references';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useSourceSelection } from '/@/components/business/source-selection';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  const props = defineProps<{ excluded: Id[] }>();
  const emit = defineEmits<{ append: [rows: ProductCraftVO[]] }>();
  const user = useUserStore();
  const view = (key: string) => user.canViewField('productCraft', key);
  const allowed = computed(() => user.hasPermission('product:craft:query') && view('name'));
  const open = ref(false);
  const name = ref<string>();
  const query = reactive<ProductCraftQueryDTO>({ pageNum: 1, pageSize: PAGE_SIZE });
  const columns = shallowRef<TableColumn[]>([]);
  const available = computed(() =>
    [
      { title: '工艺名称', dataIndex: 'name', width: 200 },
      { title: '工艺编码', dataIndex: 'code', width: 150 },
    ].filter((col) => view(col.dataIndex))
  );
  const reviewColumns = computed(() => available.value.map((col) => ({ ...col, headerQuery: 'resize' })));
  const selection = useSourceSelection<ProductCraftVO, ProductCraftQueryDTO>({
    title: '加工工艺',
    allowed: () => open.value && allowed.value,
    key: (row) => row.id,
    version: (row) => [row.version, row.name, view('code') && row.code],
    eligible: (row) => !!row.id && !!row.name && !props.excluded.includes(row.id),
    validate: (rows) => props.excluded.length + rows.length > 200 ? '最多关联 200 项工艺，请减少选择' : undefined,
    fetch: async (params) => (await productCraftApi.queryPage(params)).data,
    report: (error) => errorReporter.captureError(error),
  });
  const { busy, appending, failure, rows, tableBinding, targets, total, count, reviewing, needsReview, review, clear } = selection;
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...(reviewing.value ? reviewColumns.value : columns.value), ...craftColumns.value],
  );
  const craftColumns = useSrmReference<ProductCraftVO>({
    source: 'productCraft', slot: 'craft', label: '加工工艺', rows: () => rows.value, id: (row) => row.id,
    enabled: () => open.value && allowed.value && !busy.value && !failure.value && referenceVisible('name', 'code') &&
      user.canViewField('srmDirectory', 'craftIds'),
  });
  const load = () => selection.load(query, (page) => { query.pageNum = page; });
  function pageChange(page: number, size: number) {
    if (reviewing.value || appending.value) return;
    query.pageNum = query.pageSize === size ? page : 1;
    query.pageSize = size;
    return load();
  }
  function search() {
    query.name = name.value || undefined;
    return pageChange(1, query.pageSize);
  }
  function reset() {
    name.value = undefined;
    Object.assign(query, { headerSort: undefined, headerFilters: [] });
    return search();
  }
  function showModal() {
    if (!allowed.value) return;
    selection.reset();
    columns.value = available.value.map((column) => ({ ...column }));
    open.value = true;
    void reset();
  }
  function append() {
    return selection.confirm((items) => {
      emit('append', items);
      close();
    });
  }
  function close() {
    open.value = false;
    selection.reset();
  }
  watch([allowed, () => user.permissionVersion, () => user.loginStamp], close);
  defineExpose({ showModal });
</script>
