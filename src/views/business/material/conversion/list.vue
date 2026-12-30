<template>
  <div class="product-catalog material-catalog" v-if="user.hasPermission('material:conversion:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="换算名称 / 备注" />
        </a-form-item>
        <a-form-item v-if="view('disabledFlag')" label="状态" class="query-form-item">
          <BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="reset()">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="materialConversion" :value="query.extensionFilter" @apply="(value?: string) => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div v-if="pickForItem" class="table-operate-block">
          <a-button type="primary" :disabled="!picked" @click="pick">带入采购和工艺单位</a-button>
          <span>选择一条启用的换算，核对两端数量或克重公式后带入。</span>
        </div>
        <div v-else class="table-operate-block">
          <a-button v-if="user.hasPermission('material:conversion:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <template v-if="user.hasPermission('material:conversion:move') && user.hasPermission('material:conversion:update') && edit('sortOrder') && view('sortOrder')">
            <a-button :disabled="!canMove || list.single?.sortOrder === 1" @click="perform(list.single, 'up')">上移</a-button>
            <a-button :disabled="!canMove" @click="perform(list.single, 'down')">下移</a-button>
          </template>
          <template v-if="user.hasPermission('material:conversion:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('material:conversion:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="materialConversion" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="changeColumns"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="displayRows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        @query-change="search"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'disabledFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'default' : 'success'">{{ text ? '停用' : '启用' }}</a-tag>
            <span v-else>—</span>
          </template>
          <DictLabel
            v-else-if="['purchaseUnitId', 'processUnitId'].includes(column.dataIndex)"
            use-id
            :dict-code="MATERIAL_UNIT"
            :data-value="text"
          /><span v-else-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          @change="pageChange"
        />
      </div>
    </a-card>
    <CatalogForm v-if="!pickForItem" ref="form" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, onMounted } from 'vue';
  import type { MaterialConversionVO } from '/@/api/business/material/conversion/conversion-model';
  import { useCatalogTable } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from '/@/views/business/material/conversion/form.vue';
  import { columns as baseColumns } from '/@/constants/business/material/conversion/conversion-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const props = defineProps<{ pickForItem?: boolean }>();
  const emit = defineEmits<{ pick: [rule: Pick<MaterialConversionVO, 'purchaseUnitId' | 'processUnitId'>] }>();
  const tableId = TABLE_ID_CONST.BUSINESS.MATERIAL_CONVERSION;
  const {
    query,
    search,
    reset,
    displayRows,
    loading,
    failed,
    columns,
    changeColumns,
    signature,
    list,
    form,
    locked,
    saved,
    create,
    batch,
    batchRows,
    headerActive,
    appliedQuery,
    perform,
    user,
    total,
    requestRefresh,
    pageChange,
    edit,
    view,
    refresh,
  } = useCatalogTable('materialConversion', baseColumns);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => displayColumns.value, () => !props.pickForItem,
  );
  // 物料选用模式没有 CompanyTools，按换算规则 ID 投影。带入时仍只传两端单位。
  const ruleFields = useReferenceFields<MaterialConversionVO>({
    source: 'materialConversion',
    slot: 'conversionCandidate',
    label: '换算规则',
    rows: () => displayRows.value,
    id: (row) => row.id,
    enabled: () => !!props.pickForItem && !failed.value && user.hasPermission('material:conversion:query') &&
      view('disabledFlag') && view('purchaseUnitId') && view('processUnitId') &&
      referenceVisible('purchaseUnitId') && referenceVisible('processUnitId'),
  });
  const displayColumns = computed(() => props.pickForItem
    ? [...columns.value, ...ruleFields.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const }))]
    : companyTools.value?.arranged ?? columns.value);
  // 过滤或自选列顺序下相邻的可见行未必在完整列表中相邻。
  const canMove = computed(() => {
    const applied = appliedQuery();
    return !locked.value && !!list.single && !headerActive.value && !query.keyword && !query.extensionFilter &&
      query.disabledFlag == null && !applied.keyword && !applied.extensionFilter && applied.disabledFlag == null;
  });
  // 多选、停用、失效或撤权后不得将档案字段带入物料草稿。
  const picked = computed(() => {
    const row = list.single;
    if (!props.pickForItem || locked.value || failed.value || !row || row.disabledFlag !== false) return undefined;
    if (!view('disabledFlag') || !view('purchaseUnitId') || !view('processUnitId')) return undefined;
    return row.purchaseUnitId && row.processUnitId ? row : undefined;
  });
  function pick() {
    const row = picked.value;
    if (row) emit('pick', { purchaseUnitId: row.purchaseUnitId, processUnitId: row.processUnitId });
  }
  onMounted(() => {
    if (!props.pickForItem) return refresh();
    query.disabledFlag = false;
    return search();
  });
</script>
