<template>
  <RecordPanel :open="open" title="选择加工工艺" :dialog-width="740" @close="close">
    <template v-if="open && allowed">
      <a-form class="query-form" :model="query" @finish="search">
        <a-row class="query-form-row">
          <a-form-item label="名称" class="query-form-item"><a-input v-model:value.trim="query.name" allow-clear /></a-form-item>
          <a-form-item class="query-form-item"
            ><a-space>
              <a-button type="primary" html-type="submit">查询</a-button>
              <a-button @click="reset">重置</a-button>
            </a-space></a-form-item
          >
        </a-row>
      </a-form>
      <div class="table-btn-block">
        <div class="table-setting-block">
          <TableOperator v-model="columns" :refresh="load" :show-fullscreen="false" :table-id="TABLE_ID_CONST.SRM.DIRECTORY_CRAFTS" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="无法加载工艺，请刷新重试" />
      <RecordTable
        v-else
        row-key="id"
        size="small"
        bordered
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :loading="busy"
        :query="query"
        :scroll="{ x: 'max-content' }"
        v-bind="list.table"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <template v-if="column.dataIndex === 'name'">{{ text }} <a-tag v-if="excluded.includes(record.id)">已关联</a-tag></template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条，可追加 {{ targets.length }} 条</span>
        <a-pagination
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
      <a-space style="margin-right: auto">
        <a-button @click="leave()">取消</a-button>
        <a-button type="primary" :disabled="busy || !targets.length || !allowed" @click="append">追加所选</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { productCraftApi } from '/@/api/business/product/craft/craft-api';
  import type { ProductCraftVO, ProductCraftQueryDTO } from '/@/api/business/product/craft/craft-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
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
  const busy = ref(false);
  const failed = ref(false);
  const query = reactive<ProductCraftQueryDTO>({ pageNum: 1, pageSize: PAGE_SIZE });
  const columns = shallowRef<TableColumn[]>([]);
  const rows = shallowRef<ProductCraftVO[]>([]);
  const total = ref(0);
  const list = useRecordList(() => rows.value, { disabled: () => busy.value, open: () => {} });
  const targets = computed(() => list.targets.filter((row) => row.name && !props.excluded.includes(row.id)));
  let sequence = 0;
  async function load() {
    if (!allowed.value || !open.value) return;
    const seq = ++sequence;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await productCraftApi.queryPage({ ...query });
      if (seq !== sequence || !isCurrentSession(session)) return;
      failed.value = false;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (seq !== sequence || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (seq === sequence) busy.value = false;
    }
  }
  function pageChange(page: number, size: number) {
    query.pageNum = query.pageSize === size ? page : 1;
    query.pageSize = size;
    return load();
  }
  const search = () => pageChange(1, query.pageSize);
  function reset() {
    Object.assign(query, { name: undefined, headerSort: undefined, headerFilters: [] });
    return search();
  }
  function showModal() {
    if (!allowed.value) return;
    columns.value = [
      { title: '工艺名称', dataIndex: 'name', width: 200 },
      { title: '工艺编码', dataIndex: 'code', width: 150 },
    ].filter((col) => view(col.dataIndex));
    open.value = true;
    void reset();
  }
  function append() {
    if (!allowed.value || !targets.value.length || busy.value) return;
    if (props.excluded.length + targets.value.length > 200) return message.warning('最多关联 200 项工艺');
    emit('append', targets.value);
    close();
  }
  function close() {
    ++sequence;
    open.value = busy.value = false;
    rows.value = [];
    total.value = 0;
  }
  watch([allowed, () => user.permissionVersion, () => user.loginStamp], close);
  defineExpose({ showModal });
</script>
