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
      <div class="picker-toolbar">
        <a-radio-group :value="activeTab" button-style="solid" @change="handleTabRadioChange">
          <a-radio-button v-if="canQueryFabric" value="fabric">面料</a-radio-button>
          <a-radio-button v-if="canQueryAccessory" value="accessory">辅料</a-radio-button>
        </a-radio-group>
        <a-input-search
          v-model:value.trim="keyword"
          placeholder="输入物料编码或名称搜索"
          allow-clear
          style="width: 260px"
          @search="handleSearch"
        />
      </div>

      <RecordTable
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        :row-selection="rowSelection"
        :scroll="{ y: 340 }"
      >
        <template #bodyCell="{ column }">
          <template v-if="column.dataIndex === 'accessoryFlag'">
            <a-tag :color="activeTab === 'fabric' ? 'blue' : 'cyan'">
              {{ activeTab === 'fabric' ? '面料' : '辅料' }}
            </a-tag>
          </template>
        </template>
      </RecordTable>

      <div class="query-table-page">
        <span class="record-count">已选 {{ pickedMap.size }} 项</span>
        <a-pagination
          show-size-changer
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          v-model:current="pageNum"
          v-model:page-size="pageSize"
          :total="total"
          :show-total="showTableTotal"
          @change="handlePageChange"
        />
      </div>
    </div>
    <a-result v-else status="403" title="缺少面料与辅料查询权限，无法选择物料" />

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
  import { computed, ref } from 'vue';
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

  const emit = defineEmits<{ confirm: [items: PickedMaterialItem[]] }>();
  const userStore = useUserStore();

  const canQueryFabric = computed(() => userStore.hasPermission('material:item:query'));
  const canQueryAccessory = computed(() => userStore.hasPermission('material:accessory:query'));

  const open = ref(false);
  const activeTab = ref<'fabric' | 'accessory'>('fabric');
  const keyword = ref('');
  const pageNum = ref(1);
  const pageSize = ref(PAGE_SIZE);
  const total = ref(0);
  const loading = ref(false);
  const rows = ref<MaterialItemVO[]>([]);
  const pickedMap = ref<Map<Id, PickedMaterialItem>>(new Map());

  let querySeq = 0;

  const activeResource = computed(() => (activeTab.value === 'fabric' ? 'materialItem' : 'materialAccessory'));

  const columns = computed(() => {
    const res: Array<{ title: string; dataIndex: string; key: string; width?: number }> = [
      { title: '品类', dataIndex: 'accessoryFlag', key: 'accessoryFlag', width: 80 },
    ];
    if (userStore.canViewField(activeResource.value, 'code')) {
      res.push({ title: '物料编码', dataIndex: 'code', key: 'code', width: 180 });
    }
    if (userStore.canViewField(activeResource.value, 'name')) {
      res.push({ title: '物料名称', dataIndex: 'name', key: 'name' });
    }
    return res;
  });

  const rowSelection = computed(() => ({
    selectedRowKeys: Array.from(pickedMap.value.keys()),
    onSelect: (record: MaterialItemVO, selected: boolean) => {
      const next = new Map(pickedMap.value);
      if (selected) {
        next.set(record.id, {
          id: record.id,
          code: record.code ?? null,
          name: record.name ?? null,
          accessoryFlag: activeTab.value === 'fabric' ? 0 : 1,
        });
      } else {
        next.delete(record.id);
      }
      pickedMap.value = next;
    },
    onSelectAll: (selected: boolean, _selectedRows: MaterialItemVO[], changeRows: MaterialItemVO[]) => {
      const next = new Map(pickedMap.value);
      for (const record of changeRows) {
        if (selected) {
          next.set(record.id, {
            id: record.id,
            code: record.code ?? null,
            name: record.name ?? null,
            accessoryFlag: activeTab.value === 'fabric' ? 0 : 1,
          });
        } else {
          next.delete(record.id);
        }
      }
      pickedMap.value = next;
    },
  }));

  async function loadPage() {
    if (activeTab.value === 'fabric' && !canQueryFabric.value) return;
    if (activeTab.value === 'accessory' && !canQueryAccessory.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    try {
      const api = activeTab.value === 'fabric' ? materialItemApi : materialAccessoryApi;
      const res = await api.queryPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        keyword: keyword.value || undefined,
        disabledFlag: false,
      });
      if (seq !== querySeq || !isCurrentSession(session)) return;
      rows.value = res.data?.list || [];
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
    keyword.value = '';
    pageNum.value = 1;
    activeTab.value = canQueryFabric.value ? 'fabric' : 'accessory';
    open.value = true;
    void loadPage();
  }

  function handleTabRadioChange(e: { target?: { value?: unknown } }) {
    const nextTab = e.target?.value;
    if (nextTab === 'fabric' || nextTab === 'accessory') {
      handleTabChange(nextTab);
    }
  }

  function handleTabChange(nextTab: 'fabric' | 'accessory') {
    activeTab.value = nextTab;
    pageNum.value = 1;
    void loadPage();
  }

  function handleSearch() {
    pageNum.value = 1;
    void loadPage();
  }

  function handlePageChange(nextPage: number, nextSize: number) {
    pageNum.value = nextPage;
    pageSize.value = nextSize;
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
  .picker-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
