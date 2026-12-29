<!--
  * 往来单位银行目录选择与维护组件（支持弹窗选择模式与嵌入式维护模式）
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <!-- 新建面板打开时让出遮罩和焦点。保留选择器实例，关闭新建后回到原筛选和分页。 -->
  <a-modal
    v-if="mode === 'select'"
    :open="modalOpen && !formRef?.open"
    title="选择银行目录"
    width="min(960px, 92vw)"
    :mask-closable="false"
    :destroy-on-close="false"
    @cancel="handleModalCancel"
  >
    <div v-if="canQuery" class="partner-bank-panel">
      <a-form class="query-form" :disabled="locked" :model="query" @finish="handleSearch">
        <a-row class="query-form-row">
          <a-form-item label="开户银行" class="query-form-item">
            <a-input v-model:value.trim="query.bankName" allow-clear style="width: 180px" placeholder="开户银行名称" />
          </a-form-item>
          <a-form-item label="银行代码" class="query-form-item">
            <a-input v-model:value.trim="query.bankCode" allow-clear style="width: 150px" placeholder="银行代码" />
          </a-form-item>
          <a-form-item label="开户行行号" class="query-form-item">
            <a-input v-model:value.trim="query.bankNumber" allow-clear style="width: 160px" placeholder="开户行行号" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space>
              <a-button type="primary" html-type="submit">
                <template #icon><SearchOutlined /></template>
                查询
              </a-button>
              <a-button @click="handleReset">
                <template #icon><ReloadOutlined /></template>
                重置
              </a-button>
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>

      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button v-if="canDelete" danger :disabled="locked || !deletableRows.length" @click="handleDelete">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.permissionsReady"
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @update:model-value="handleColumnsChange"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="银行目录加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        @query-change="handleSearch"
        :scroll="{ x: 'max-content', y: 360 }"
      />

      <div v-if="!failed" class="query-table-page">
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
          @change="handlePageChange"
        />
      </div>
    </div>
    <a-result v-else status="403" title="没有银行目录查询权限" />

    <template #footer>
      <div class="bank-modal-footer">
        <a-space>
          <a-button :disabled="busy" @click="handleModalCancel">取消</a-button>
          <a-button type="primary" :disabled="locked || !pickedRow" @click="confirmPick(pickedRow)">确定</a-button>
        </a-space>
      </div>
    </template>

  </a-modal>

  <div v-else class="partner-bank-panel">
    <template v-if="canQuery">
      <a-form class="query-form" :disabled="locked" :model="query" @finish="handleSearch">
        <a-row class="query-form-row">
          <a-form-item label="开户银行" class="query-form-item">
            <a-input v-model:value.trim="query.bankName" allow-clear style="width: 180px" placeholder="开户银行名称" />
          </a-form-item>
          <a-form-item label="银行代码" class="query-form-item">
            <a-input v-model:value.trim="query.bankCode" allow-clear style="width: 150px" placeholder="银行代码" />
          </a-form-item>
          <a-form-item label="开户行行号" class="query-form-item">
            <a-input v-model:value.trim="query.bankNumber" allow-clear style="width: 160px" placeholder="开户行行号" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space>
              <a-button type="primary" html-type="submit">
                <template #icon><SearchOutlined /></template>
                查询
              </a-button>
              <a-button @click="handleReset">
                <template #icon><ReloadOutlined /></template>
                重置
              </a-button>
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>

      <a-card size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
              <template #icon><PlusOutlined /></template>
              新建
            </a-button>
            <a-button v-if="canDelete" danger :disabled="locked || !deletableRows.length" @click="handleDelete">
              <template #icon><DeleteOutlined /></template>
              删除
            </a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="userStore.permissionsReady"
              :key="columnSignature"
              :model-value="columns"
              :table-id="tableId"
              :refresh="requestRefresh"
              @update:model-value="handleColumnsChange"
            />
          </div>
        </div>

        <a-alert v-if="failed" type="error" show-icon message="银行目录加载失败，请刷新重试" />
        <RecordTable
          v-else
          :columns="columns"
          :data-source="rows"
          :pagination="false"
          :loading="loading"
          size="small"
          bordered
          row-key="id"
          v-bind="list.table"
          :query="query"
          @query-change="handleSearch"
          :scroll="{ x: 'max-content' }"
        />

        <div v-if="!failed" class="query-table-page">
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
            @change="handlePageChange"
          />
        </div>
      </a-card>
    </template>
    <a-result v-else status="403" title="没有银行目录查询权限" />
  </div>
  <BankForm v-if="canQuery" ref="formRef" @reload-list="handleSaved" />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DeleteOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { runRecordBatch, useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { bankApi } from '/@/api/business/partner/bank/bank-api';
  import type { PartnerBankPickResult, PartnerBankVO } from '/@/api/business/partner/bank/bank-model';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, type SessionSnapshot } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import BankForm from './form.vue';

  interface BankColumn {
    title: string;
    dataIndex: keyof PartnerBankVO;
    width: number;
    ellipsis?: boolean;
  }

  const RESOURCE_CODE = 'partnerBank';
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_BANK;

  const props = withDefaults(
    defineProps<{
      /** select 为弹窗单选银行目录模式（供账户表单调用）；manage 为内嵌独立列表模式 */
      mode?: 'select' | 'manage';
    }>(),
    {
      mode: 'select',
    }
  );

  const emit = defineEmits<{
    select: [bank: PartnerBankPickResult];
  }>();

  const userStore = useUserStore();
  const modalOpen = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const failed = ref(false);
  const rows = shallowRef<PartnerBankVO[]>([]);
  const total = ref(0);
  const formRef = shallowRef<{
    open: boolean;
    saving: boolean;
    showModal: () => void;
    requestClose: () => Promise<boolean>;
    close: () => void;
  }>();

  const query = reactive<
    HeaderQuery & {
      pageNum: number;
      pageSize: number;
      bankName?: string;
      bankCode?: string;
      bankNumber?: string;
    }
  >({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    bankName: undefined,
    bankCode: undefined,
    bankNumber: undefined,
    headerFilters: [],
    headerSort: undefined,
  });

  let appliedQuery = { ...query };
  let sequence = 0;
  let mounted = true;
  let session: SessionSnapshot = captureSession();

  const canQuery = computed(() => userStore.hasPermission('partner:bank:query'));
  const canCreate = computed(() => userStore.hasPermission('partner:bank:create'));
  const canDelete = computed(() => userStore.hasPermission('partner:bank:delete'));

  const isActiveSession = () => mounted && isCurrentSession(session) && canQuery.value;

  const locked = computed(() => !isActiveSession() || loading.value || busy.value || Boolean(formRef.value?.saving));

  const BASE_COLUMNS: BankColumn[] = [
    { title: '开户银行', dataIndex: 'bankName', width: 220, ellipsis: true },
    { title: '银行代码', dataIndex: 'bankCode', width: 150 },
    { title: '开户行行号', dataIndex: 'bankNumber', width: 180 },
    { title: '创建人', dataIndex: 'createByName', width: 190 },
    { title: '创建时间', dataIndex: 'createTime', width: 175 },
    { title: '更新人', dataIndex: 'updateByName', width: 190 },
    { title: '更新时间', dataIndex: 'updateTime', width: 175 },
  ];

  const allowedColumns = computed<BankColumn[]>(() => {
    const visible = BASE_COLUMNS.filter((col) => userStore.canViewField(RESOURCE_CODE, col.dataIndex.replace(/ByName$/, 'By')));
    if (!visible.length) {
      return [{ title: 'ID', dataIndex: 'id', width: 210 }];
    }
    return visible;
  });

  const columns = ref<BankColumn[]>([]);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<PartnerBankVO>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => {
      if (props.mode === 'select') {
        confirmPick(row);
      }
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = [...allowedColumns.value];
      list.clear();
    },
    { immediate: true }
  );

  function handleColumnsChange(nextColumns: BankColumn[]) {
    columns.value = nextColumns.filter((col) => allowedColumns.value.some((allowed) => allowed.dataIndex === col.dataIndex));
  }

  const pickedRow = computed<PartnerBankVO | undefined>(() => {
    if (list.selected.length === 1) return list.selected[0];
    if (list.selected.length === 0) return list.current;
    return undefined;
  });

  const deletableRows = computed(() => (canDelete.value ? list.targets : []));

  function rowLabel(row: PartnerBankVO): string {
    return (userStore.canViewField(RESOURCE_CODE, 'bankName') && row.bankName) || row.id;
  }

  async function refresh(retry = true) {
    if (!isActiveSession()) return;
    const reqSeq = ++sequence;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await bankApi.queryPage({
        ...appliedQuery,
        pageNum: query.pageNum,
        pageSize: query.pageSize,
      });
      if (reqSeq !== sequence || !isActiveSession()) return;
      total.value = data.total;
      const lastPage = Math.max(1, Math.ceil(data.total / query.pageSize));
      if (retry && query.pageNum > lastPage) {
        query.pageNum = lastPage;
        await refresh(false);
        return;
      }
      rows.value = data.list;
    } catch (error) {
      if (reqSeq === sequence && isActiveSession() && !isStaleSessionError(error)) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
        errorReporter.captureError(error);
      }
    } finally {
      if (reqSeq === sequence) {
        loading.value = false;
      }
    }
  }

  async function requestRefresh() {
    if (!(await leaveForm())) return;
    await refresh();
  }

  async function leaveForm(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    return await formRef.value.requestClose();
  }

  async function handleSearch() {
    if (!(await leaveForm())) return;
    query.pageNum = 1;
    appliedQuery = { ...query };
    await refresh();
  }

  async function handleReset() {
    if (!(await leaveForm())) return;
    query.pageNum = 1;
    query.bankName = undefined;
    query.bankCode = undefined;
    query.bankNumber = undefined;
    query.headerFilters = [];
    query.headerSort = undefined;
    appliedQuery = { ...query };
    await refresh();
  }

  async function handlePageChange(pageNum: number, pageSize: number) {
    if (!(await leaveForm())) return;
    query.pageNum = pageNum;
    query.pageSize = pageSize;
    await refresh();
  }

  async function handleCreate() {
    if (!canCreate.value || !(await leaveForm())) return;
    formRef.value?.showModal();
  }

  async function handleSaved(createdId?: Id) {
    await refresh();
    if (createdId && isActiveSession() && rows.value.some((row) => row.id === createdId)) {
      list.locate(createdId);
    }
  }

  async function handleDelete() {
    const targets = deletableRows.value;
    if (!targets.length || !(await leaveForm())) return;
    await runRecordBatch({
      action: '删除银行目录',
      rows: targets,
      label: rowLabel,
      execute: (row) => bankApi.delete({ id: row.id, version: row.version }),
      refresh,
      busy,
    });
  }

  /** 按当前用户的 partnerBank 字段查看权构造获准银行值，绝不回传无查看权属性 */
  function confirmPick(row: PartnerBankVO | undefined) {
    if (!row || locked.value) return;
    const picked: PartnerBankPickResult = { id: row.id };
    if (userStore.canViewField(RESOURCE_CODE, 'bankName')) {
      picked.bankName = row.bankName ?? null;
    }
    if (userStore.canViewField(RESOURCE_CODE, 'bankCode')) {
      picked.bankCode = row.bankCode ?? null;
    }
    if (userStore.canViewField(RESOURCE_CODE, 'bankNumber')) {
      picked.bankNumber = row.bankNumber ?? null;
    }
    emit('select', picked);
    modalOpen.value = false;
  }

  async function handleModalCancel() {
    if (!(await leaveForm())) return;
    modalOpen.value = false;
  }

  async function showModal() {
    if (!canQuery.value) {
      message.warning('没有银行目录查询权限');
      return;
    }
    session = captureSession();
    modalOpen.value = true;
    list.clear();
    list.locate(undefined);
    query.pageNum = 1;
    appliedQuery = { ...query };
    await refresh();
  }

  onMounted(() => {
    if (props.mode === 'manage' && canQuery.value) {
      void refresh();
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    sequence += 1;
  });

  defineExpose({ showModal, refresh, close: () => (modalOpen.value = false) });
</script>

<style scoped lang="less">
  .partner-bank-panel {
    width: 100%;
  }

  .bank-modal-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
