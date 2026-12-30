<!--
  * 物料超数控制：多选启用面辅料弹窗（区分面料 201 与辅料 202 独立权限与数据范围）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <a-modal
    :open="open"
    title="选择面辅料（仅启用态，支持多选）"
    :width="780"
    :mask-closable="false"
    @cancel="open = false"
  >
    <div v-if="canQueryFabric || canQueryAccessory" class="picker-body">
      <a-form class="query-form" @submit="handleSearch">
        <a-row class="query-form-row">
          <a-form-item class="query-form-item">
            <a-radio-group :value="activeTab" button-style="solid" @change="handleTabRadioChange">
              <a-radio-button v-if="canQueryFabric" value="fabric">面料</a-radio-button>
              <a-radio-button v-if="canQueryAccessory" value="accessory">辅料</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-input v-model:value.trim="keyword" placeholder="输入物料编码或名称搜索" allow-clear />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space>
              <a-button type="primary" html-type="submit">查询</a-button>
              <a-button @click="handleReset">重置</a-button>
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>
      <div class="table-btn-block">
        <div class="table-setting-block">
          <TableOperator
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="loadPage"
            :show-fullscreen="false"
            @update:model-value="handleColumnsChange"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>

      <RecordTable
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        @query-change="handleSearch"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        :row-selection="rowSelection"
        :scroll="{ x: 'max-content', y: 340 }"
      />

      <div class="query-table-page">
        <span class="record-count">已选 {{ pickedMap.size }} 项</span>
        <a-pagination
          show-size-changer
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-quick-jumper
          :total="total"
          :show-total="showTableTotal"
          @change="handlePageChange"
        />
      </div>
    </div>
    <a-result v-else status="403" title="需要面料或辅料查询权、启停状态查看权及编码或名称查看权" />

    <template #footer>
      <div class="modal-left-footer">
        <a-space>
          <a-button @click="open = false">取消</a-button>
          <a-button type="primary" :disabled="pickedMap.size === 0" @click="handleConfirm">
            确定添加（{{ pickedMap.size }}）
          </a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, reactive, ref, watch } from 'vue';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { materialAccessoryApi, materialItemApi } from '/@/api/business/material/item/item-api';
  import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  export interface PickedMaterialItem {
    id: Id;
    code?: string | null;
    name?: string | null;
    accessoryFlag: number;
  }

  const props = defineProps<{ referenceContext?: 'salesPackaging' }>();
  const emit = defineEmits<{ confirm: [items: PickedMaterialItem[]] }>();
  const userStore = useUserStore();

  function allowedFields(resource: string, permission: string) {
    if (!userStore.hasPermission(permission) || !userStore.canViewField(resource, 'disabledFlag')) return [];
    return ['code', 'name'].filter((field) => userStore.canViewField(resource, field));
  }
  const fabricFields = computed(() => allowedFields('materialItem', 'material:item:query'));
  const accessoryFields = computed(() => allowedFields('materialAccessory', 'material:accessory:query'));
  const canQueryFabric = computed(() => fabricFields.value.length > 0);
  const canQueryAccessory = computed(() => accessoryFields.value.length > 0);

  const open = ref(false);
  const activeTab = ref<'fabric' | 'accessory'>('fabric');
  const loadedTab = ref<'fabric' | 'accessory'>();
  const keyword = ref('');
  const query = reactive<PageParamModel>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const loading = ref(false);
  const rows = ref<MaterialItemVO[]>([]);
  const pickedMap = ref<Map<Id, PickedMaterialItem>>(new Map());

  let querySeq = 0;

  const tableId = computed(() => activeTab.value === 'fabric'
    ? TABLE_ID_CONST.BUSINESS.MATERIAL_OVERAGE_FABRIC_PICKER
    : TABLE_ID_CONST.BUSINESS.MATERIAL_OVERAGE_ACCESSORY_PICKER);
  const fields = computed(() => activeTab.value === 'fabric' ? fabricFields.value : accessoryFields.value);
  const columnSignature = computed(() => [tableId.value, ...fields.value].join(','));
  const columns = ref<Array<{ title: string; dataIndex: string; width: number }>>([]);
  const canShowReferences = computed(() => props.referenceContext === 'salesPackaging'
    ? userStore.hasPermission('sales:packaging:query') && userStore.canViewField('salesPackaging', 'lines') &&
      userStore.canViewField('salesPackaging', 'materialId')
    : userStore.hasPermission('material:control:query') && userStore.canViewField('materialControl', 'materialId'));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => visibleColumns.value,
  );
  const materialFields = useReferenceFields<MaterialItemVO>({
    source: () => activeTab.value === 'fabric' ? 'materialItem' : 'materialAccessory',
    slot: 'controlPicker', label: '当前物料', view: 'list',
    enabled: () => open.value && canShowReferences.value && fields.value.length > 0 && referenceVisible('code', 'name'),
    rows: () => loading.value || loadedTab.value !== activeTab.value ? [] : rows.value,
    id: (row) => row.id === '0' ? undefined : row.id,
  });
  const visibleColumns = computed(() => [
    ...columns.value,
    ...materialFields.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);

  watch(columnSignature, () => {
    columns.value = fields.value.map((dataIndex) => ({
      title: dataIndex === 'code' ? '物料编码' : '物料名称',
      dataIndex,
      width: dataIndex === 'code' ? 180 : 230,
    }));
  }, { immediate: true });

  function handleColumnsChange(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => fields.value.includes(column.dataIndex));
  }

  watch(() => [fabricFields.value.join(','), accessoryFields.value.join(',')].join('|'), () => {
    pickedMap.value.clear();
    if (!open.value) return;
    if (!fields.value.length) activeTab.value = canQueryFabric.value ? 'fabric' : 'accessory';
    handleReset();
  });

  function updatePicked(records: MaterialItemVO[], selected: boolean) {
    for (const record of records) {
      if (!selected) {
        pickedMap.value.delete(record.id);
      } else if (rows.value.some((row) => row.id === record.id)) {
        pickedMap.value.set(record.id, {
          id: record.id,
          code: fields.value.includes('code') ? record.code : undefined,
          name: fields.value.includes('name') ? record.name : undefined,
          accessoryFlag: activeTab.value === 'fabric' ? 0 : 1,
        });
      }
    }
  }

  const rowSelection = computed(() => ({
    selectedRowKeys: Array.from(pickedMap.value.keys()),
    onSelect: (record: MaterialItemVO, selected: boolean) => updatePicked([record], selected),
    onSelectAll: (selected: boolean, _selectedRows: MaterialItemVO[], changeRows: MaterialItemVO[]) => updatePicked(changeRows, selected),
  }));

  async function loadPage() {
    const seq = ++querySeq;
    const tab = activeTab.value;
    loadedTab.value = undefined;
    rows.value = [];
    if (!fields.value.length) {
      total.value = 0;
      loading.value = false;
      return;
    }
    const session = captureSession();
    loading.value = true;
    try {
      const api = tab === 'fabric' ? materialItemApi : materialAccessoryApi;
      const res = await api.queryPage({
        ...query,
        keyword: keyword.value || undefined,
        disabledFlag: false,
      });
      if (seq !== querySeq || !open.value || tab !== activeTab.value || !isCurrentSession(session)) return;
      rows.value = res.data?.list || [];
      loadedTab.value = tab;
      total.value = Number(res.data?.total || 0);
    } catch (error) {
      if (seq === querySeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === querySeq) loading.value = false;
    }
  }

  function openModal() {
    pickedMap.value = new Map();
    loadedTab.value = undefined;
    activeTab.value = canQueryFabric.value ? 'fabric' : 'accessory';
    open.value = true;
    handleReset();
  }

  function handleTabRadioChange(e: { target?: { value?: unknown } }) {
    const nextTab = e.target?.value;
    if (nextTab === 'fabric' || nextTab === 'accessory') {
      handleTabChange(nextTab);
    }
  }

  function handleTabChange(nextTab: 'fabric' | 'accessory') {
    activeTab.value = nextTab;
    handleReset();
  }

  function handleReset() {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    keyword.value = '';
    handleSearch();
  }

  function handleSearch() {
    query.pageNum = 1;
    void loadPage();
  }

  function handlePageChange(nextPage: number, nextSize: number) {
    query.pageNum = nextPage;
    query.pageSize = nextSize;
    void loadPage();
  }

  function handleConfirm() {
    const items = Array.from(pickedMap.value.values());
    if (!items.length) return;
    emit('confirm', items);
    open.value = false;
  }

  defineExpose({ openModal });
</script>

<style scoped lang="less">
  .picker-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
