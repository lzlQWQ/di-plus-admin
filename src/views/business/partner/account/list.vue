<!--
  * 往来单位收款账户列表组件（支持页签维护模式与供应商开户行单选本档账户模式）
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <a-modal
    v-if="mode === 'select'"
    :open="selectModalOpen"
    title="选择本档收款账户（仅带回开户银行）"
    width="min(920px, 92vw)"
    :mask-closable="false"
    @cancel="closeSelectModal"
  >
    <a-alert
      type="info"
      show-icon
      message="选中本档收款账户后仅将开户银行名称带回基本资料，不带回银行账号且不会自动保存"
      style="margin-bottom: 12px"
    />
    <a-alert v-if="failed" type="error" show-icon message="收款账户加载失败，请刷新重试" />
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
      :local-value="localCellValue"
      :scroll="{ x: 'max-content', y: 360 }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'accountType'">
          <a-tag v-if="record.accountType === PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.value" :color="PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.color">
            {{ PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.desc }}
          </a-tag>
          <a-tag v-else-if="record.accountType === PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value" :color="PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.color">
            {{ PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.desc }}
          </a-tag>
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'status'">
          <a-tag v-if="record.status === PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.value" :color="PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.color">
            {{ PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.desc }}
          </a-tag>
          <a-tag v-else-if="record.status === PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value" :color="PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.color">
            {{ PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.desc }}
          </a-tag>
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'externalSync'">
          <a-tag
            v-if="record.externalSync === PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.value"
            :color="PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.color"
          >
            {{ PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.desc }}
          </a-tag>
          <a-tag
            v-else-if="record.externalSync === PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.value"
            :color="PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.color"
          >
            {{ PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.desc }}
          </a-tag>
          <span v-else>—</span>
        </template>
      </template>
    </RecordTable>

    <template #footer>
      <div class="account-modal-footer">
        <a-space>
          <a-button @click="closeSelectModal">取消</a-button>
          <a-button type="primary" :disabled="loading || !pickedAccountRow" @click="confirmPickBankName(pickedAccountRow)">确定</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>

  <div v-else class="partner-account-list">
    <a-empty v-if="!archiveId" description="请先保存基本信息后再维护收款账户" />
    <a-result v-else-if="!canQuery" status="403" title="没有当前档案收款账户查询权限" />
    <template v-else>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">
            <template #icon><EyeOutlined /></template>
            详情
          </a-button>
          <a-button v-if="canReview" :disabled="locked || !list.single" @click="openChanges(list.single?.id)">变更与历史</a-button>
          <a-button v-if="canDelete" danger :disabled="locked || !deletableTargets.length" @click="handleDelete">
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

      <a-alert v-if="failed" type="error" show-icon message="收款账户加载失败，请刷新重试" />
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
        :local-value="localCellValue"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="['invoiceType', 'actualTaxRate', 'invoiceTaxRate'].includes(column.dataIndex)">
            {{ localCellValue(record, column.dataIndex) }}
          </template>
          <template v-else-if="column.dataIndex === 'accountType'">
            <a-tag v-if="record.accountType === PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.value" :color="PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.color">
              {{ PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.desc }}
            </a-tag>
            <a-tag v-else-if="record.accountType === PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value" :color="PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.color">
              {{ PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.desc }}
            </a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <a-tag v-if="record.status === PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.value" :color="PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.color">
              {{ PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.desc }}
            </a-tag>
            <a-tag v-else-if="record.status === PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value" :color="PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.color">
              {{ PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.desc }}
            </a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'externalSync'">
            <a-tag
              v-if="record.externalSync === PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.value"
              :color="PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.color"
            >
              {{ PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.desc }}
            </a-tag>
            <a-tag
              v-else-if="record.externalSync === PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.value"
              :color="PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.color"
            >
              {{ PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.desc }}
            </a-tag>
            <span v-else>—</span>
          </template>
        </template>
      </RecordTable>

      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span class="record-total">共 {{ rows.length }} 条</span>
      </div>

      <RecordPanel v-if="review && canReview" open :title="'收款账户变更 · ' + rowLabel(review)" :dialog-width="1120"
        :before-close="closeChanges" @close="review = undefined">
        <PaymentList ref="reviewList" resource="partnerAccountChange" :source-account="review" :supplier="archiveType === 'supplier'" @account-changed="handleFormReload" />
        <template #footer="{close}">
          <a-button @click="close()">关闭</a-button>
        </template>
      </RecordPanel>
      <AccountForm
        ref="formRef"
        :archive-type="archiveType"
        :archive-id="archiveId"
        :archive-version="archiveVersion"
        :extension-version="extensionVersion"
        :readonly="readonly"
        :can-review="canReview"
        :navigation="list.navigation"
        @review="openChanges"
        @reload-list="handleFormReload"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { DeleteOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { accountApi } from '/@/api/business/partner/account/account-api';
  import type { PartnerAccountBankNamePickResult, PartnerAccountVO } from '/@/api/business/partner/account/account-model';
  import type { PartnerArchiveType } from '/@/api/business/partner/archive/archive-model';
  import {
    PARTNER_ACCOUNT_INVOICE_ENUM,
    PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM,
    PARTNER_ACCOUNT_STATUS_ENUM,
    PARTNER_ACCOUNT_TYPE_ENUM,
  } from '/@/constants/business/partner/account/account-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import AccountForm from './form.vue';

  interface AccountColumn {
    title: string;
    dataIndex: keyof PartnerAccountVO;
    width: number;
    ellipsis?: boolean;
  }

  interface SelectModalOptions {
    archiveId?: Id | null;
    archiveEditable?: boolean;
  }

  const RESOURCE_CODE = 'partnerAccount';
  const SUPPLIER_RESOURCE_CODE = 'partnerSupplier';
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_ACCOUNT;

  const props = withDefaults(
    defineProps<{
      /** 固定往来单位身份（加工厂或供应商），决定全部接口路由与操作权限码 */
      archiveType: PartnerArchiveType;
      /** 当前所属已保存档案的主键 ID */
      archiveId?: Id | null;
      /** 所属档案主表乐观锁版本号（维护写入时必传） */
      archiveVersion?: number;
      /** 所属档案身份扩展表乐观锁版本号（可选定位参数） */
      extensionVersion?: number;
      /** manage 为页签维护模式；select 为供应商基本资料开户行单选本档账户模式 */
      mode?: 'manage' | 'select';
      /** 父窗口是否限制直接维护账户 */
      readonly?: boolean;
      /** 供应商基本资料是否可编辑（仅 mode="select" 生效，默认取 !readonly） */
      archiveEditable?: boolean;
    }>(),
    {
      archiveId: null,
      archiveVersion: undefined,
      extensionVersion: undefined,
      mode: 'manage',
      readonly: false,
      archiveEditable: undefined,
    }
  );

  const emit = defineEmits<{
    updated: [];
    selectBankName: [bankName: string];
    select: [result: PartnerAccountBankNamePickResult];
  }>();

  const userStore = useUserStore();
  const loading = ref(false);
  const busy = ref(false);
  const failed = ref(false);
  const selectModalOpen = ref(false);
  const activeSelectArchiveId = ref<Id | null>(null);
  const activeSelectEditable = ref(true);
  const rows = shallowRef<PartnerAccountVO[]>([]);
  const formRef = shallowRef<{
    open: boolean;
    saving: boolean;
    showModal: (row?: PartnerAccountVO) => void;
    requestClose: () => Promise<boolean>;
    close: () => void;
  }>();

  let sequence = 0;
  let mounted = true;

  const permPrefix = computed(() => `partner:${props.archiveType}:`);
  const canQuery = computed(() => userStore.hasPermission(`${permPrefix.value}accountQuery`));
  const canCreate = computed(() => !props.readonly && userStore.hasPermission(`${permPrefix.value}accountCreate`));
  const canDelete = computed(() => !props.readonly && userStore.hasPermission(`${permPrefix.value}accountDelete`));
  const PaymentList = defineAsyncComponent(() => import('/@/components/business/payment/list.vue'));
  const review = shallowRef<PartnerAccountVO>();
  const reviewList = shallowRef<{ requestClose: () => Promise<boolean> }>();
  const canReview = computed(() => canQuery.value && userStore.hasPermission('partner:accountChange:query')
    && userStore.canViewField('partnerAccountChange', 'accountId'));
  async function openChanges(id?: Id) {
    const session = captureSession();
    if (!id || !canReview.value || locked.value || !(await leaveForm())) return;
    if (!mounted || !isCurrentSession(session) || !canReview.value) return;
    // 详情内按正在查看的账户定位，不受列表中其他勾选行影响。
    const row = rows.value.find((item) => item.id === id && item.archiveId === props.archiveId);
    if (row) review.value = row;
  }
  async function closeChanges() {
    return (await reviewList.value?.requestClose()) ?? true;
  }

  const locked = computed(() => !mounted || loading.value || busy.value || Boolean(formRef.value?.saving));

  const BASE_COLUMNS: AccountColumn[] = [
    { title: '收款方名称', dataIndex: 'payee', width: 170, ellipsis: true },
    { title: '开户银行', dataIndex: 'bankName', width: 200, ellipsis: true },
    { title: '银行代码', dataIndex: 'bankCode', width: 130 },
    { title: '开户行行号', dataIndex: 'bankNumber', width: 150 },
    { title: '银行账号', dataIndex: 'bankAccount', width: 190 },
    { title: '账户性质', dataIndex: 'accountType', width: 100 },
    { title: '账户状态', dataIndex: 'status', width: 100 },
    { title: '收款银行', dataIndex: 'receivingBank', width: 150 },
    { title: '票种', dataIndex: 'invoiceType', width: 150 },
    { title: '票面税率（%）', dataIndex: 'invoiceTaxRate', width: 150 },
    { title: '实收税点（%）', dataIndex: 'actualTaxRate', width: 150 },
    { title: '纳税人识别号', dataIndex: 'taxpayerNumber', width: 170 },
    { title: '开票地址', dataIndex: 'address', width: 200, ellipsis: true },
    { title: '开票电话', dataIndex: 'phone', width: 140 },
    { title: '银行国际交易代码', dataIndex: 'swiftCode', width: 150 },
    { title: '备注', dataIndex: 'remark', width: 200, ellipsis: true },
    { title: '外部同步', dataIndex: 'externalSync', width: 110 },
    { title: '外部系统 ID', dataIndex: 'erpId', width: 140 },
    { title: '来源企业标识', dataIndex: 'sourceTenantId', width: 140 },
    { title: '来源记录标识', dataIndex: 'sourceId', width: 140 },
    { title: '创建人', dataIndex: 'createByName', width: 180 },
    { title: '创建时间', dataIndex: 'createTime', width: 175 },
    { title: '更新人', dataIndex: 'updateByName', width: 180 },
    { title: '更新时间', dataIndex: 'updateTime', width: 175 },
  ];

  const allowedColumns = computed<AccountColumn[]>(() => {
    const visible = BASE_COLUMNS.filter((col) => userStore.canViewField(RESOURCE_CODE, col.dataIndex.replace(/ByName$/, 'By')));
    if (!visible.length) {
      return [{ title: 'ID', dataIndex: 'id', width: 210 }];
    }
    return visible;
  });

  const columns = ref<AccountColumn[]>([]);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<PartnerAccountVO>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => {
      if (props.mode === 'select') {
        confirmPickBankName(row);
      } else {
        formRef.value?.showModal(row);
      }
    },
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async (nextRow) => {
      if (props.mode === 'select') return true;
      if (formRef.value?.open && list.current?.id === nextRow.id) return false;
      return await leaveForm();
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

  function handleColumnsChange(nextColumns: AccountColumn[]) {
    columns.value = nextColumns.filter((col) => allowedColumns.value.some((allowed) => allowed.dataIndex === col.dataIndex));
  }

  function localCellValue(row: PartnerAccountVO, field: string): unknown {
    if (field === 'invoiceType') return Object.values(PARTNER_ACCOUNT_INVOICE_ENUM).find((item) => item.value === row.invoiceType)?.desc ?? '—';
    if (field === 'actualTaxRate' || field === 'invoiceTaxRate') return row[field] == null ? '—' : displayDecimal(row[field]);
    if (field === 'accountType') {
      if (row.accountType === PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.value) return PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.desc;
      if (row.accountType === PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value) return PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.desc;
      return '';
    }
    if (field === 'status') {
      if (row.status === PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.value) return PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.desc;
      if (row.status === PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value) return PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.desc;
      return '';
    }
    if (field === 'externalSync') {
      if (row.externalSync === PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.value) return PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.EXTERNAL.desc;
      if (row.externalSync === PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.value) return PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM.LOCAL.desc;
      return '';
    }
    return (row as unknown as Record<string, unknown>)[field];
  }

  const deletableTargets = computed(() => {
    if (!canQuery.value || !canDelete.value || !list.targets.length) return [];
    return list.targets.every((row) => row.status === PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value) ? list.targets : [];
  });

  const pickedAccountRow = computed<PartnerAccountVO | undefined>(() => {
    if (list.selected.length === 1) return list.selected[0];
    if (list.selected.length === 0) return list.current;
    return undefined;
  });

  function rowLabel(row: PartnerAccountVO): string {
    const parts = [
      userStore.canViewField(RESOURCE_CODE, 'payee') ? row.payee : undefined,
      userStore.canViewField(RESOURCE_CODE, 'bankName') ? row.bankName : undefined,
    ].filter(Boolean);
    return parts.join(' · ') || row.id;
  }

  async function leaveForm(): Promise<boolean> {
    if (review.value) {
      if (!(await closeChanges())) return false;
      review.value = undefined;
    }
    if (!formRef.value?.open) return true;
    return await formRef.value.requestClose();
  }

  async function refresh(overrideArchiveId?: Id | null) {
    const targetArchiveId = overrideArchiveId !== undefined ? overrideArchiveId : props.mode === 'select' ? activeSelectArchiveId.value : props.archiveId;
    if (!mounted || !targetArchiveId || !canQuery.value) {
      rows.value = [];
      failed.value = false;
      return;
    }
    const reqSeq = ++sequence;
    const reqSession = captureSession();
    const reqType = props.archiveType;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await accountApi.queryList(reqType, targetArchiveId);
      if (
        !mounted ||
        reqSeq !== sequence ||
        !isCurrentSession(reqSession) ||
        reqType !== props.archiveType ||
        (props.mode === 'manage' && targetArchiveId !== props.archiveId) ||
        (props.mode === 'select' && targetArchiveId !== activeSelectArchiveId.value)
      ) {
        return;
      }
      rows.value = Array.isArray(data) ? data : [];
    } catch (error) {
      if (mounted && reqSeq === sequence && isCurrentSession(reqSession) && !isStaleSessionError(error)) {
        failed.value = true;
        rows.value = [];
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

  async function handleCreate() {
    if (!canCreate.value || !(await leaveForm())) return;
    list.locate(undefined);
    formRef.value?.showModal(undefined);
  }

  async function handleOpenDetail() {
    if (locked.value || !list.single) return;
    await list.open(list.single);
  }

  async function handleFormReload(savedId?: Id, latest?: PartnerAccountVO[]) {
    const target = props.archiveId;
    const session = captureSession();
    await list.refreshAfterSave(async () => {
      if (latest && mounted && canQuery.value && latest.every((row) => row.archiveId === target)) {
        ++sequence;
        rows.value = latest;
        failed.value = false;
        loading.value = false;
      } else {
        await refresh();
      }
    }, savedId);
    if (mounted && target === props.archiveId && isCurrentSession(session)) emit('updated');
  }

  function confirmBatchAction(title: string, content: string, okText: string, danger = false): Promise<boolean> {
    return new Promise((resolve) => {
      Modal.confirm({
        title,
        content,
        okText,
        cancelText: '取消',
        okType: danger ? 'danger' : 'primary',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        afterClose: () => resolve(false),
      });
    });
  }

  async function handleDelete() {
    const targets = deletableTargets.value;
    if (!targets.length || locked.value) return;
    if (!props.archiveId || props.archiveVersion == null || props.extensionVersion == null) {
      message.warning('档案版本信息缺失，请刷新后重试');
      return;
    }
    const reqSession = captureSession();
    const archiveId = props.archiveId;
    const archiveVersion = props.archiveVersion;
    const extensionVersion = props.extensionVersion;
    const stillSelected = () => mounted && isCurrentSession(reqSession) && props.archiveId === archiveId &&
      props.archiveVersion === archiveVersion && props.extensionVersion === extensionVersion &&
      targets.length === deletableTargets.value.length && targets.every((row, index) => row === deletableTargets.value[index]);
    busy.value = true;
    try {
      if (!(await leaveForm()) || !stillSelected()) return;
      const names = targets.slice(0, 5).map(rowLabel).join('、') + (targets.length > 5 ? ' 等' : '');
      const confirmed = await confirmBatchAction(`确认删除选中的 ${targets.length} 条收款账户？`, names, '删除', true);
      if (!confirmed || !stillSelected()) return;
      await accountApi.delete(props.archiveType, {
        archiveId,
        version: archiveVersion,
        extensionVersion,
        rows: targets.map((row) => ({ id: row.id, version: row.version })),
      });
      if (!isCurrentSession(reqSession) || !mounted) return;
      message.success(`已删除 ${targets.length} 条收款账户`);
      await refresh();
      emit('updated');
    } catch (error) {
      if (isCurrentSession(reqSession) && mounted && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      busy.value = false;
    }
  }

  /**
   * 校验供应商基本资料单选本档收款账户的前置门禁（仅带回 bankName -> bankName1）。
   * 必须同时满足：供应商身份、档案已保存、基本资料可编辑、具备供应商账户查询权、
   * 具备 partnerAccount.bankName 查看权与 partnerSupplier.bankName1 修改权。
   */
  function canOpenSupplierAccountPicker(targetArchiveId: Id | null | undefined, editable: boolean): boolean {
    if (props.archiveType !== 'supplier') return false;
    if (!targetArchiveId) return false;
    if (!editable || props.readonly) return false;
    if (!userStore.hasPermission('partner:supplier:accountQuery')) return false;
    if (!userStore.canViewField(RESOURCE_CODE, 'bankName')) return false;
    if (!userStore.canEditField(SUPPLIER_RESOURCE_CODE, 'bankName1')) return false;
    return true;
  }

  /** 打开供应商开户行单选本档收款账户弹窗（双击开户行或点“更多”调用） */
  async function showSelectModal(options: SelectModalOptions = {}): Promise<boolean> {
    const targetId = options.archiveId !== undefined ? options.archiveId : props.archiveId;
    const editable =
      options.archiveEditable !== undefined
        ? options.archiveEditable
        : props.archiveEditable !== undefined
          ? props.archiveEditable
          : !props.readonly;

    if (!canOpenSupplierAccountPicker(targetId, editable)) {
      message.warning('仅已保存、可编辑且具备相应字段权限的供应商可选择本档收款账户');
      return false;
    }
    activeSelectArchiveId.value = targetId ?? null;
    activeSelectEditable.value = editable;
    list.clear();
    list.locate(undefined);
    selectModalOpen.value = true;
    await refresh(targetId);
    return true;
  }

  function closeSelectModal() {
    sequence += 1;
    selectModalOpen.value = false;
    list.clear();
    list.locate(undefined);
  }

  /** 单选带回本档收款账户开户银行名称：只带 bankName，不带账号、不自动保存 */
  function confirmPickBankName(row: PartnerAccountVO | undefined) {
    if (!row || loading.value) return;
    if (!canOpenSupplierAccountPicker(activeSelectArchiveId.value, activeSelectEditable.value)) {
      closeSelectModal();
      return;
    }
    const bankName = (row.bankName ?? '').trim();
    if (!bankName) {
      message.warning('所选收款账户未填写开户银行名称');
      return;
    }
    emit('selectBankName', bankName);
    emit('select', { bankName });
    closeSelectModal();
  }

  watch(
    () => [props.mode, props.archiveType, props.archiveId, canQuery.value, userStore.loginStamp, userStore.permissionVersion] as const,
    ([nextMode, , nextArchiveId, queryable]) => {
      sequence += 1;
      review.value = undefined;
      rows.value = [];
      failed.value = false;
      list.clear();
      list.locate(undefined);
      formRef.value?.close();
      if (nextMode === 'manage' && nextArchiveId && queryable) {
        void refresh(nextArchiveId);
      }
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    mounted = false;
    sequence += 1;
  });

  defineExpose({
    refresh,
    requestClose: leaveForm,
    showSelectModal,
    closeSelectModal,
    canOpenSupplierAccountPicker,
  });
</script>

<style scoped lang="less">
  .partner-account-list {
    width: 100%;
  }

  .account-modal-footer {
    display: flex;
    justify-content: flex-start;
  }

  .record-total {
    color: var(--di-secondary);
    font-size: 13px;
  }
</style>
