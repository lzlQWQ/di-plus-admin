<!--
  * 供应商付款方式明细页签组件（支持同名行、0或1个默认项及默认回写主档）
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <div class="supplier-pay-types">
    <a-empty v-if="!archiveId" description="请先保存供应商基本信息后再维护付款方式" />
    <a-result v-else-if="!canQuery" status="403" title="没有供应商付款方式查看权限" />
    <template v-else>
      <a-alert
        v-if="readonlyReason"
        type="info"
        show-icon
        :message="readonlyReason"
        style="margin-bottom: 12px"
      />
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canAddRow" type="primary" :disabled="locked || failed" @click="handleAddRow">
            <template #icon><PlusOutlined /></template>
            新增行
          </a-button>
          <a-button v-if="canUpdate" type="primary" :loading="saving" :disabled="locked || failed || !hasDirtyChanges" @click="handleSave">
            <template #icon><SaveOutlined /></template>
            保存明细
          </a-button>
          <a-button v-if="canUpdate" danger :disabled="locked || failed || !deletableSelectedRows.length" @click="handleDelete">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <RowSettings group="payTypes" :disabled="locked || failed" />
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

      <a-alert v-if="failed" type="error" show-icon
        :message="savedReadFailed ? '付款方式明细已保存，未能读取最新明细。请刷新核对。' : '付款方式明细加载失败，请刷新重试'" />
      <a-alert v-else-if="!columns.length" type="info" show-icon message="所有列已隐藏，请在列设置中重新勾选" />
      <RecordTable
        v-else
        ref="childTable"
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="localKey"
        v-bind="list.table"
        :local-value="localCellValue"
        :scroll="{ x: 'max-content' }"
      >
        <template #headerCell="{ column, title }">
          <span v-if="column.dataIndex === 'name' && canEditColumn('name')" class="required-col-mark" aria-hidden="true">*</span>{{ title ?? column.title }}
        </template>
        <template #bodyCell="{ column, record }">
          <RowCell
            v-if="column.dynamic"
            :item="column.dynamic"
            :rows="[record]"
            group="payTypes"
            :editable="!locked && canUpdate"
          />
          <template v-else-if="column.dataIndex === 'sortOrder'">
            <a-input-number
              v-if="canEditColumn('sortOrder')"
              v-model:value="record.sortOrder"
              :min="0"
              :precision="0"
              :disabled="locked"
              style="width: 100%"
              @change="markRowDirty(record, 'sortOrder')"
            />
            <span v-else>{{ record.sortOrder ?? '—' }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'name'">
            <a-select
              v-if="canEditColumn('name')"
              v-model:value="record.name"
              data-field="name"
              :options="payTypeOptions"
              :disabled="locked"
              show-search
              allow-clear
              placeholder="选择启用付款方式"
              style="width: 100%"
              @change="markRowDirty(record, 'name')"
            />
            <span v-else>{{ record.name || '—' }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'isDefault'">
            <a-checkbox
              v-if="canEditColumn('isDefault')"
              :checked="record.isDefault === 1"
              :disabled="locked"
              @change="handleDefaultChange(record, $event)"
            >
              默认
            </a-checkbox>
            <a-tag v-else-if="record.isDefault === 1" color="green">是</a-tag>
            <span v-else>否</span>
          </template>
          <template v-else-if="column.dataIndex === 'remark'">
            <a-input
              v-if="canEditColumn('remark')"
              v-model:value="record.remark"
              :maxlength="500"
              :disabled="locked"
              allow-clear
              placeholder="手填备注"
              @change="markRowDirty(record, 'remark')"
            />
            <span v-else>{{ record.remark || '—' }}</span>
          </template>
        </template>
      </RecordTable>

      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span class="record-total">共 {{ rows.length }} 条</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DeleteOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import type { PartnerSupplierPayTypeRowDTO } from '/@/api/business/partner/supplier/supplier-model';
  import { PARTNER_SUPPLIER_DICT_CODE } from '/@/constants/business/partner/supplier/supplier-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { usePartnerRows } from '../../partner-rows';
  import { checkSavedRows, useChildTable } from '../../archive/child-table';
  import { permittedColumns } from '/@/components/business/design/company-order';

  interface PayTypeColumn {
    title: string;
    dataIndex: string;
    width: number;
    ellipsis?: boolean;
  }

  interface EditablePayTypeRow {
    rowExtensions?: Record<string, string[]>;
    localKey: string;
    id?: Id;
    version?: number;
    sortOrder: number | null;
    name: string | undefined;
    isDefault: number;
    remark: string;
    createTime?: string | null;
    updateTime?: string | null;
    isNew: boolean;
    dirtyFields: Set<string>;
  }

  const RESOURCE_CODE = 'partnerSupplierPayType';
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_SUPPLIER_PAY_TYPE;

  const props = withDefaults(
    defineProps<{
      archiveId?: Id | null;
      captureScroll?: () => (() => Promise<void>) | undefined;
      parentBusy?: boolean;
      archiveVersion?: number;
      extensionVersion?: number;
      readonly?: boolean;
      readonlyReason?: string;
    }>(),
    {
      archiveId: null,
      archiveVersion: undefined,
      extensionVersion: undefined,
      readonly: false,
      readonlyReason: '',
    }
  );

  const emit = defineEmits<{
    updated: [];
  }>();

  const userStore = useUserStore();
  const dictStore = useDictStore();

  const loading = ref(false);
  const saving = ref(false);
  const failed = ref(false);
  const savedReadFailed = ref(false);
  const rows = ref<EditablePayTypeRow[]>([]);

  let requestSeq = 0;
  let localRowSeq = 1;
  let mounted = true;

  const allowQuery = () => userStore.hasPermission('partner:supplier:payTypeQuery');
  const allowUpdate = () => !props.readonly && allowQuery() && userStore.hasPermission('partner:supplier:payTypeUpdate');
  const canQuery = computed(allowQuery);
  const canUpdate = computed(allowUpdate);
  const canAddRow = computed(() => canUpdate.value && userStore.canEditField(RESOURCE_CODE, 'name'));
  const locked = computed(() => !!props.parentBusy || !mounted || loading.value || saving.value);

  const payTypeOptions = computed(() =>
    dictStore
      .getDictData(PARTNER_SUPPLIER_DICT_CODE.PAY_TYPE)
      .filter((item: { disabledFlag?: boolean; dictDisabledFlag?: boolean }) => !item.disabledFlag && !item.dictDisabledFlag)
      .map((item: { dataLabel: string }) => ({ label: item.dataLabel, value: item.dataLabel }))
  );

  const BASE_COLUMNS: PayTypeColumn[] = [
    { title: '序号', dataIndex: 'sortOrder', width: 90 },
    { title: '付款方式名称', dataIndex: 'name', width: 220, ellipsis: true },
    { title: '默认', dataIndex: 'isDefault', width: 90 },
    { title: '付款备注', dataIndex: 'remark', width: 260, ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', width: 175 },
    { title: '更新时间', dataIndex: 'updateTime', width: 175 },
  ];

  const extra = usePartnerRows('payTypes', props, rows, () => canUpdate.value && !locked.value && !failed.value);
  const allowedColumns = computed<PayTypeColumn[]>(() => {
    const visible = BASE_COLUMNS.filter((col) => userStore.canViewField(RESOURCE_CODE, col.dataIndex));
    visible.push(...extra.columns.value);
    if (!visible.length) {
      return [{ title: 'ID', dataIndex: 'id', width: 200 }];
    }
    return visible;
  });

  const columns = ref<PayTypeColumn[]>([]);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<EditablePayTypeRow>(() => rows.value, {
    key: (row) => row.localKey,
    disabled: () => locked.value,
  });
  const dirtyRows = computed(() => rows.value.filter(row => row.isNew || row.dirtyFields.size > 0 || extra.patch(row)));
  const hasDirtyChanges = computed(() => dirtyRows.value.length > 0);
  const { childTable, append, clearSelection, targets: deletableSelectedRows, requestRefresh, handleDelete } = useChildTable(props, rows, list, {
    name: '付款方式明细',
    deleteHint: '删除默认付款方式后将保留供应商主档原有默认付款方式不变。',
    key: row => row.localKey,
    draft: row => row.isNew,
    dirty: () => dirtyRows.value,
    locked: () => locked.value,
    failed: () => failed.value,
    canQuery: allowQuery,
    canDelete: allowUpdate,
    deleting: saving,
    remove: supplierApi.deletePayTypes,
    refresh,
    changed: () => emit('updated'),
  });

  watch(
    allowedColumns,
    () => {
      columns.value = [...allowedColumns.value];
      clearSelection();
    },
    { immediate: true }
  );

  function canEditColumn(field: string): boolean {
    return canUpdate.value && userStore.canEditField(RESOURCE_CODE, field);
  }

  function handleColumnsChange(next: PayTypeColumn[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex));
    if (!columns.value.length) clearSelection();
  }

  function localCellValue(row: EditablePayTypeRow, key: string) {
    if (key === 'isDefault') return row.isDefault === 1 ? '是' : '否';
    return extra.label(row, key) ?? (row as unknown as Record<string, unknown>)[key];
  }

  function markRowDirty(row: EditablePayTypeRow, field: string) {
    row.dirtyFields.add(field);
  }

  /** 默认付款方式支持勾选与取消，允许多行同时不勾选（0 个默认），勾选新行时若已有默认则自动切换为单默认 */
  function handleDefaultToggle(row: EditablePayTypeRow, checked: boolean) {
    if (checked) {
      for (const other of rows.value) {
        if (other !== row && other.isDefault === 1) {
          other.isDefault = 0;
          other.dirtyFields.add('isDefault');
        }
      }
      row.isDefault = 1;
      row.dirtyFields.add('isDefault');
      return;
    }
    row.isDefault = 0;
    row.dirtyFields.add('isDefault');
  }

  /** 复选框事件适配器，避免在模板内联箭头函数中编写对象字面量类型 */
  function handleDefaultChange(row: EditablePayTypeRow, event: { target?: { checked?: boolean } }) {
    handleDefaultToggle(row, Boolean(event?.target?.checked));
  }

  /** 新增一条本地待保存付款方式草稿行 */
  function handleAddRow() {
    if (!canAddRow.value || locked.value) return;
    const maxOrder = rows.value.reduce((acc, item) => Math.max(acc, Number(item.sortOrder ?? 0)), 0);
    append({
      localKey: `new-${localRowSeq++}`,
      sortOrder: maxOrder + 1,
      name: undefined,
      isDefault: 0,
      remark: '',
      isNew: true,
      dirtyFields: new Set(['name', 'sortOrder', 'isDefault']),
    }, 'name');
  }

  /** 加载当前供应商有效付款方式明细并校验会话与换档代次 */
  async function refresh(afterSave = false) {
    const targetArchiveId = props.archiveId;
    if (!targetArchiveId || !canQuery.value) {
      rows.value = [];
      clearSelection();
      return;
    }
    const seq = ++requestSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await supplierApi.queryPayTypes(targetArchiveId);
      if (!mounted || seq !== requestSeq || props.archiveId !== targetArchiveId || !isCurrentSession(session)) {
        return;
      }
      const listData = res.data ?? [];
      if (afterSave) checkSavedRows(rows.value, listData, targetArchiveId);
      savedReadFailed.value = false;
      extra.reset(listData);
      rows.value = listData.map((item) => ({
        rowExtensions: item.rowExtensions,
        localKey: item.id,
        id: item.id,
        version: item.version,
        sortOrder: item.sortOrder ?? null,
        name: item.name ?? undefined,
        isDefault: item.isDefault ?? 0,
        remark: item.remark ?? '',
        createTime: item.createTime,
        updateTime: item.updateTime,
        isNew: false,
        dirtyFields: new Set<string>(),
      }));
      if (!afterSave) clearSelection();
    } catch (error) {
      if (!mounted || seq !== requestSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      if (afterSave) {
        savedReadFailed.value = true;
        rows.value = [];
        clearSelection();
      }
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === requestSeq) {
        loading.value = false;
      }
    }
  }

  /** 保存本次新增或修改的付款方式明细，并在成功后通知父档刷新默认付款方式 */
  async function handleSave() {
    if (!canUpdate.value || failed.value || locked.value || !props.archiveId) return;
    const targetId = props.archiveId;
    const ticket = requestSeq;
    const restore = props.captureScroll?.();
    if (props.archiveVersion === undefined || props.extensionVersion === undefined) {
      message.warning('供应商版本信息缺失，请刷新后重试');
      return;
    }
    // 校验默认项不超过 1 个
    const defaultCount = rows.value.filter((item) => item.isDefault === 1).length;
    if (defaultCount > 1) {
      message.warning('同一供应商最多只能设置一个默认付款方式');
      return;
    }
    const issue = extra.issue();
    if (issue) return message.warning(issue);
    const dirtyRows = rows.value.filter((item) => item.isNew || item.dirtyFields.size > 0 || extra.patch(item));
    if (!dirtyRows.length) return;

    for (const item of dirtyRows) {
      if ((item.isNew || item.dirtyFields.has('name')) && !(item.name ?? '').trim()) {
        message.warning('请为每条待保存的付款方式选择名称');
        return;
      }
    }

    const payloadRows: PartnerSupplierPayTypeRowDTO[] = dirtyRows.map((item) => {
      if (item.isNew) {
        const created: PartnerSupplierPayTypeRowDTO = { name: item.name?.trim() };
        if (userStore.canEditField(RESOURCE_CODE, 'sortOrder') && item.sortOrder !== null) {
          created.sortOrder = item.sortOrder;
        }
        if (userStore.canEditField(RESOURCE_CODE, 'isDefault')) {
          created.isDefault = item.isDefault;
        }
        if (userStore.canEditField(RESOURCE_CODE, 'remark') && item.remark.trim()) {
          created.remark = item.remark.trim();
        }
        extra.patch(item, created);
        return created;
      }
      const patch: PartnerSupplierPayTypeRowDTO = {
        id: item.id,
        version: item.version,
      };
      if (item.dirtyFields.has('sortOrder') && userStore.canEditField(RESOURCE_CODE, 'sortOrder')) {
        patch.sortOrder = item.sortOrder;
      }
      if (item.dirtyFields.has('name') && userStore.canEditField(RESOURCE_CODE, 'name')) {
        patch.name = item.name?.trim() ?? null;
      }
      if (item.dirtyFields.has('isDefault') && userStore.canEditField(RESOURCE_CODE, 'isDefault')) {
        patch.isDefault = item.isDefault;
      }
      if (item.dirtyFields.has('remark') && userStore.canEditField(RESOURCE_CODE, 'remark')) {
        patch.remark = item.remark.trim() || null;
      }
      extra.patch(item, patch);
      return patch;
    });

    const allNew = dirtyRows.every((item) => item.isNew);
    const session = captureSession();
    saving.value = true;
    try {
      const payload = {
        archiveId: props.archiveId,
        version: props.archiveVersion,
        extensionVersion: props.extensionVersion,
        rows: payloadRows,
      };
      if (allNew) {
        await supplierApi.createPayTypes(payload);
      } else {
        await supplierApi.updatePayTypes(payload);
      }
      if (!mounted || ticket !== requestSeq || props.archiveId !== targetId || !isCurrentSession(session)) return;
      message.success('付款方式明细保存成功');
      await list.refreshAfterSave(() => refresh(true));
      if (!mounted || props.archiveId !== targetId || !isCurrentSession(session)) return;
      emit('updated');
      await restore?.();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        saving.value = false;
      }
    }
  }


  watch(
    () => [props.archiveId, canQuery.value] as const,
    ([nextArchiveId, queryable]) => {
      requestSeq += 1;
      savedReadFailed.value = false;
      rows.value = [];
      failed.value = false;
      clearSelection();
      if (nextArchiveId && queryable) {
        void refresh();
      }
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    mounted = false;
    requestSeq += 1;
  });

  defineExpose({ refresh: requestRefresh, hasDirtyChanges, busy: saving });
</script>

<style scoped lang="less">
  .supplier-pay-types {
    width: 100%;
  }

  .record-total {
    color: var(--di-secondary);
    font-size: 13px;
  }

  .required-col-mark {
    color: var(--ant-color-error, #ff4d4f);
    margin-right: 4px;
    font-family: SimSun, sans-serif;
    line-height: 1;
  }
</style>
