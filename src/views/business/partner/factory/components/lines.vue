<!--
  * 加工厂档案生产线明细页签组件（按厂查询与批量增改删，不反写基本信息线数）
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <div class="partner-factory-lines">
    <a-empty v-if="!archiveId" description="请先保存加工厂基本信息后再维护生产线" />
    <a-result v-else-if="!canQuery" status="403" title="没有加工厂生产线查询权限" />
    <template v-else>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked || !canCreateLineFields" @click="handleAddRow">
            <template #icon><PlusOutlined /></template>
            新增行
          </a-button>
          <a-button
            v-if="canCreate || canUpdate"
            type="primary"
            :loading="saving"
            :disabled="locked || !hasDirtyRows"
            @click="handleSave"
          >
            <template #icon><SaveOutlined /></template>
            保存更改
          </a-button>
          <a-button :disabled="locked || !hasDirtyRows" @click="handleCancelChanges">取消更改</a-button>
          <a-button v-if="canDelete || selectedDraftKeys.length" danger :disabled="locked || !deletableSelectedKeys.length" @click="handleDelete">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <RowSettings group="lines" :disabled="locked || failed" />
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

      <a-alert
        v-if="canCreate && !canCreateLineFields"
        type="warning"
        show-icon
        message="当前账号缺少厂区或组别字段修改权限，无法新增生产线"
        style="margin-bottom: 12px"
      />
      <a-alert v-if="failed" type="error" show-icon message="生产线数据加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="_rowKey"
        v-bind="list.table"
        :local-value="localCellValue"
        :scroll="{ x: 'max-content' }"
      >
        <template #headerCell="{ column, title }">
          <span v-if="isRequiredColumn(column.dataIndex)" class="required-col-mark" aria-hidden="true">*</span>{{ title ?? column.title }}
        </template>
        <template #bodyCell="{ column, record }">
          <RowCell
            v-if="column.dynamic"
            :item="column.dynamic"
            :rows="[record]"
            group="lines"
            :editable="!locked && (record._isNew ? canCreate : canUpdate)"
          />
          <template v-else-if="column.dataIndex === 'sortOrder'">
            <a-input-number
              v-if="isRowFieldEditable(record, 'sortOrder')"
              v-model:value="record.sortOrder"
              :min="0"
              :max="2147483647"
              :precision="0"
              :disabled="locked"
              style="width: 100%"
            />
            <span v-else>{{ formatDisplay(record.sortOrder) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'factoryPremises'">
            <a-input
              v-if="isRowFieldEditable(record, 'factoryPremises')"
              v-model:value="record.factoryPremises"
              :maxlength="100"
              :disabled="locked"
              placeholder="必填"
            />
            <span v-else>{{ formatDisplay(record.factoryPremises) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'groupName'">
            <a-input
              v-if="isRowFieldEditable(record, 'groupName')"
              v-model:value="record.groupName"
              :maxlength="100"
              :disabled="locked"
              placeholder="必填"
            />
            <span v-else>{{ formatDisplay(record.groupName) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'peopleQty'">
            <a-input-number
              v-if="isRowFieldEditable(record, 'peopleQty')"
              v-model:value="record.peopleQty"
              :min="0"
              :max="2147483647"
              :precision="0"
              :disabled="locked"
              style="width: 100%"
            />
            <span v-else>{{ formatDisplay(record.peopleQty) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'defaultWorkingHours'">
            <a-input-number
              v-if="isRowFieldEditable(record, 'defaultWorkingHours')"
              v-model:value="record.defaultWorkingHours"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              :precision="2"
              :disabled="locked"
              style="width: 100%"
              placeholder="两位小数"
            />
            <span v-else>{{ displayDecimal(record.defaultWorkingHours) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'defaultDays'">
            <a-input-number
              v-if="isRowFieldEditable(record, 'defaultDays')"
              v-model:value="record.defaultDays"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              :precision="2"
              :disabled="locked"
              style="width: 100%"
              placeholder="两位小数"
            />
            <span v-else>{{ displayDecimal(record.defaultDays) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'defaultAttendanceRate'">
            <a-input-number
              v-if="isRowFieldEditable(record, 'defaultAttendanceRate')"
              v-model:value="record.defaultAttendanceRate"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              :precision="2"
              :disabled="locked"
              style="width: 100%"
              placeholder="两位小数"
            />
            <span v-else>{{ displayDecimal(record.defaultAttendanceRate) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'averageEfficiency'">
            <a-input-number
              v-if="isRowFieldEditable(record, 'averageEfficiency')"
              v-model:value="record.averageEfficiency"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              :precision="2"
              :disabled="locked"
              style="width: 100%"
              placeholder="两位小数"
            />
            <span v-else>{{ displayDecimal(record.averageEfficiency) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'remark'">
            <a-input
              v-if="isRowFieldEditable(record, 'remark')"
              v-model:value="record.remark"
              :maxlength="500"
              :disabled="locked"
              placeholder="选填"
            />
            <span v-else>{{ formatDisplay(record.remark) }}</span>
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
  import { displayDecimal, decimalInput } from '/@/lib/decimal';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { DeleteOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import type {
    PartnerFactoryLineAddRowDTO,
    PartnerFactoryLineUpdateRowDTO,
    PartnerFactoryLineVO,
  } from '/@/api/business/partner/factory/factory-model';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { usePartnerRows } from '../../partner-rows';

  type EditableLineField =
    | 'sortOrder'
    | 'factoryPremises'
    | 'groupName'
    | 'peopleQty'
    | 'defaultWorkingHours'
    | 'defaultDays'
    | 'defaultAttendanceRate'
    | 'averageEfficiency'
    | 'remark';

  interface EditableLineRow {
    rowExtensions?: Record<string, string[]>;
    _rowKey: string;
    _isNew: boolean;
    id?: Id;
    version?: number;
    sortOrder?: number | null;
    factoryPremises?: string | null;
    groupName?: string | null;
    peopleQty?: number | null;
    defaultWorkingHours?: string | null;
    defaultDays?: string | null;
    defaultAttendanceRate?: string | null;
    averageEfficiency?: string | null;
    remark?: string | null;
    createByName?: string | null;
    createTime?: string | null;
    updateByName?: string | null;
    updateTime?: string | null;
  }

  interface LineColumnDef {
    title: string;
    dataIndex: string;
    width: number;
    ellipsis?: boolean;
  }

  const RESOURCE_CODE = 'partnerFactoryLine';
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_FACTORY_LINE;
  const DECIMAL_PATTERN = /^\d+(\.\d{1,2})?$/;
  const EDITABLE_FIELDS: EditableLineField[] = [
    'sortOrder',
    'factoryPremises',
    'groupName',
    'peopleQty',
    'defaultWorkingHours',
    'defaultDays',
    'defaultAttendanceRate',
    'averageEfficiency',
    'remark',
  ];

  const ALL_COLUMNS: LineColumnDef[] = [
    { title: '序号', dataIndex: 'sortOrder', width: 90 },
    { title: '厂区', dataIndex: 'factoryPremises', width: 160 },
    { title: '组别', dataIndex: 'groupName', width: 160 },
    { title: '人数', dataIndex: 'peopleQty', width: 100 },
    { title: '默认工时', dataIndex: 'defaultWorkingHours', width: 120 },
    { title: '默认天数', dataIndex: 'defaultDays', width: 120 },
    { title: '默认出勤率', dataIndex: 'defaultAttendanceRate', width: 130 },
    { title: '平均效率', dataIndex: 'averageEfficiency', width: 120 },
    { title: '备注', dataIndex: 'remark', width: 200, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', width: 120 },
    { title: '创建时间', dataIndex: 'createTime', width: 165 },
    { title: '更新人', dataIndex: 'updateByName', width: 120 },
    { title: '更新时间', dataIndex: 'updateTime', width: 165 },
  ];

  const props = withDefaults(
    defineProps<{
      archiveId?: Id | null;
      archiveVersion?: number;
      extensionVersion?: number;
    }>(),
    {
      archiveId: null,
      archiveVersion: undefined,
      extensionVersion: undefined,
    }
  );

  const emit = defineEmits<{
    changed: [];
  }>();

  const userStore = useUserStore();
  const rows = ref<EditableLineRow[]>([]);
  const baselineById = ref<Map<Id, PartnerFactoryLineVO>>(new Map());
  const loading = ref(false);
  const saving = ref(false);
  const deleting = ref(false);
  const failed = ref(false);

  let mounted = true;
  let loadSeq = 0;
  let draftSeed = 0;

  const canQuery = computed(() => userStore.hasPermission('partner:factory:lineQuery'));
  const canCreate = computed(() => userStore.hasPermission('partner:factory:lineCreate'));
  const canUpdate = computed(() => userStore.hasPermission('partner:factory:lineUpdate'));
  const canDelete = computed(() => userStore.hasPermission('partner:factory:lineDelete'));
  const canView = (field: string) => userStore.canViewField(RESOURCE_CODE, field.replace(/ByName$/, 'By'));
  const canEdit = (field: EditableLineField) => userStore.canEditField(RESOURCE_CODE, field);
  const canCreateLineFields = computed(() => canEdit('factoryPremises') && canEdit('groupName'));
  const locked = computed(() => loading.value || saving.value || deleting.value);

  const extra = usePartnerRows('lines', props, rows, () => canUpdate.value && !locked.value && !failed.value);
  const allowedColumns = computed<LineColumnDef[]>(() => [...ALL_COLUMNS.filter((col) => canView(col.dataIndex)), ...extra.columns.value]);
  const columns = ref<LineColumnDef[]>([]);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  watch(
    allowedColumns,
    (nextAllowed) => {
      columns.value = nextAllowed.map((col) => ({ ...col }));
    },
    { immediate: true }
  );

  function handleColumnsChange(next: LineColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = next.filter((col) => allowedSet.has(col.dataIndex));
  }

  const list = useRecordList<EditableLineRow>(() => rows.value, {
    key: (row) => row._rowKey,
    disabled: () => locked.value,
  });

  function isRowFieldEditable(row: EditableLineRow, field: EditableLineField): boolean {
    if (!canEdit(field)) return false;
    return row._isNew ? canCreate.value : canUpdate.value;
  }

  function isRequiredColumn(field: unknown): boolean {
    if (field !== 'factoryPremises' && field !== 'groupName') return false;
    return (canCreate.value || canUpdate.value) && canEdit(field);
  }

  function formatDisplay(val: unknown): string {
    if (val === undefined || val === null || val === '') return '—';
    return String(val);
  }

  function normalizeText(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  }

  function normalizeDecimalText(val: unknown): string | null {
    if (val === undefined || val === null || val === '') return null;
    return String(val).trim() || null;
  }

  function normalizeInt(val: unknown): number | null {
    if (val === undefined || val === null || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? Math.trunc(num) : null;
  }

  function valuesEqual(field: EditableLineField, current: unknown, base: unknown): boolean {
    if (field === 'sortOrder' || field === 'peopleQty') {
      return normalizeInt(current) === normalizeInt(base);
    }
    if (
      field === 'defaultWorkingHours' ||
      field === 'defaultDays' ||
      field === 'defaultAttendanceRate' ||
      field === 'averageEfficiency'
    ) {
      const left = normalizeDecimalText(current);
      const right = normalizeDecimalText(base);
      if (left === right) return true;
      if (left === null || right === null) return false;
      return Number(left) === Number(right);
    }
    return normalizeText(current) === normalizeText(base);
  }

  function buildUpdatedRowPatch(row: EditableLineRow): PartnerFactoryLineUpdateRowDTO | null {
    if (row._isNew) {
      const payload: PartnerFactoryLineUpdateRowDTO = {};
      for (const field of EDITABLE_FIELDS) {
        if (!canEdit(field)) continue;
        const val = row[field];
        if (val !== undefined && val !== null && val !== '') {
          assignRowField(payload, field, val);
        }
      }
      extra.patch(row, payload);
      return payload;
    }
    if (!row.id || row.version === undefined) return null;
    const base = baselineById.value.get(row.id);
    if (!base) return null;
    let changed = false;
    const patch: PartnerFactoryLineUpdateRowDTO = {
      id: row.id,
      version: row.version,
    };
    for (const field of EDITABLE_FIELDS) {
      if (!canEdit(field)) continue;
      if (!valuesEqual(field, row[field], base[field])) {
        assignRowField(patch, field, row[field]);
        changed = true;
      }
    }
    return extra.patch(row, patch) || changed ? patch : null;
  }

  function assignRowField(target: PartnerFactoryLineAddRowDTO, field: EditableLineField, raw: unknown) {
    if (field === 'sortOrder' || field === 'peopleQty') {
      target[field] = normalizeInt(raw);
    } else if (
      field === 'defaultWorkingHours' ||
      field === 'defaultDays' ||
      field === 'defaultAttendanceRate' ||
      field === 'averageEfficiency'
    ) {
      target[field] = normalizeDecimalText(raw);
    } else {
      target[field] = normalizeText(raw);
    }
  }

  const dirtyRows = computed(() => {
    const dirty: EditableLineRow[] = [];
    for (const row of rows.value) {
      if (row._isNew) {
        dirty.push(row);
      } else if (buildUpdatedRowPatch(row) !== null) {
        dirty.push(row);
      }
    }
    return dirty;
  });

  const hasDirtyRows = computed(() => dirtyRows.value.length > 0);
  const selectedDraftKeys = computed(() => list.selected.filter((row) => row._isNew).map((row) => row._rowKey));
  const selectedPersistedRows = computed(() => list.selected.filter((row) => !row._isNew && row.id && row.version !== undefined));
  const deletableSelectedKeys = computed(() => {
    const keys: string[] = [...selectedDraftKeys.value];
    if (canDelete.value) {
      selectedPersistedRows.value.forEach((row) => keys.push(row._rowKey));
    }
    return keys;
  });

  function localCellValue(row: EditableLineRow, key: string) {
    return extra.label(row, key) ?? row[key as keyof EditableLineRow];
  }

  function toEditableRow(vo: PartnerFactoryLineVO): EditableLineRow {
    return {
      _rowKey: vo.id,
      rowExtensions: vo.rowExtensions,
      _isNew: false,
      id: vo.id,
      version: vo.version,
      sortOrder: vo.sortOrder ?? null,
      factoryPremises: vo.factoryPremises ?? null,
      groupName: vo.groupName ?? null,
      peopleQty: vo.peopleQty ?? null,
      defaultWorkingHours: vo.defaultWorkingHours ?? null,
      defaultDays: vo.defaultDays ?? null,
      defaultAttendanceRate: vo.defaultAttendanceRate ?? null,
      averageEfficiency: vo.averageEfficiency ?? null,
      remark: vo.remark ?? null,
      createByName: vo.createByName ?? null,
      createTime: vo.createTime ?? null,
      updateByName: vo.updateByName ?? null,
      updateTime: vo.updateTime ?? null,
    };
  }

  async function refresh(targetArchiveId: Id | null = props.archiveId ?? null) {
    if (!targetArchiveId || !canQuery.value) {
      rows.value = [];
      baselineById.value = new Map();
      failed.value = false;
      list.clear();
      return;
    }
    const seq = ++loadSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await factoryApi.queryLines(targetArchiveId);
      if (!mounted || seq !== loadSeq || props.archiveId !== targetArchiveId || !isCurrentSession(session)) return;
      const listData = Array.isArray(res.data) ? res.data : [];
      const nextBaseline = new Map<Id, PartnerFactoryLineVO>();
      listData.forEach((item) => nextBaseline.set(item.id, item));
      baselineById.value = nextBaseline;
      extra.reset(listData);
      rows.value = listData.map(toEditableRow);
      list.clear();
    } catch (error) {
      if (!mounted || seq !== loadSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === loadSeq) {
        loading.value = false;
      }
    }
  }

  async function requestRefresh() {
    if (hasDirtyRows.value) {
      const ok = await confirmDiscard();
      if (!ok) return;
    }
    await refresh();
  }

  function handleAddRow() {
    if (locked.value || !canCreate.value || !canCreateLineFields.value) return;
    draftSeed += 1;
    const nextOrder = rows.value.length ? Math.max(...rows.value.map((item) => Number(item.sortOrder ?? 0))) + 1 : 1;
    rows.value = [
      ...rows.value,
      {
        _rowKey: `draft-${draftSeed}`,
        _isNew: true,
        sortOrder: nextOrder,
        factoryPremises: '',
        groupName: '',
        peopleQty: null,
        defaultWorkingHours: null,
        defaultDays: null,
        defaultAttendanceRate: null,
        averageEfficiency: null,
        remark: null,
      },
    ];
  }

  function handleCancelChanges() {
    if (locked.value) return;
    rows.value = Array.from(baselineById.value.values()).map(toEditableRow);
    list.clear();
  }

  function validateDirtyRows(targets: EditableLineRow[]): string | null {
    for (let i = 0; i < targets.length; i += 1) {
      const row = targets[i];
      const rowLabel = `第 ${rows.value.indexOf(row) + 1} 行`;
      if (row._isNew || canEdit('factoryPremises')) {
        if (!normalizeText(row.factoryPremises)) return `${rowLabel}「厂区」不能为空`;
      }
      if (row._isNew || canEdit('groupName')) {
        if (!normalizeText(row.groupName)) return `${rowLabel}「组别」不能为空`;
      }
      const decimalFields: Array<{ key: EditableLineField; label: string }> = [
        { key: 'defaultWorkingHours', label: '默认工时' },
        { key: 'defaultDays', label: '默认天数' },
        { key: 'defaultAttendanceRate', label: '默认出勤率' },
        { key: 'averageEfficiency', label: '平均效率' },
      ];
      for (const item of decimalFields) {
        const val = normalizeDecimalText(row[item.key]);
        if (val !== null && !DECIMAL_PATTERN.test(val)) {
          return `${rowLabel}「${item.label}」须为非负数字且最多 2 位小数`;
        }
      }
    }
    return null;
  }

  async function handleSave() {
    if (saving.value || locked.value || !props.archiveId) return;
    if (props.archiveVersion === undefined || props.extensionVersion === undefined) {
      message.warning('缺少加工厂版本号，请刷新后重试');
      return;
    }
    saving.value = true;
    const session = captureSession();
    try {
      const changed = dirtyRows.value;
      if (!changed.length) {
        message.info('当前没有未保存的生产线修改');
        return;
      }
      const validationMsg = validateDirtyRows(changed) || extra.issue();
      if (validationMsg) {
        message.warning(validationMsg);
        return;
      }
      const hasExisting = changed.some((row) => !row._isNew);
      if (!hasExisting) {
        if (!canCreate.value) {
          message.warning('当前账号无新增生产线权限');
          return;
        }
        const addRows: PartnerFactoryLineAddRowDTO[] = changed.map((row) => {
          const item: PartnerFactoryLineAddRowDTO = {};
          for (const field of EDITABLE_FIELDS) {
            if (!canEdit(field)) continue;
            if (row[field] !== undefined && row[field] !== null && row[field] !== '') {
              assignRowField(item, field, row[field]);
            }
          }
          extra.patch(row, item);
          return item;
        });
        await factoryApi.createLines({
          archiveId: props.archiveId,
          version: props.archiveVersion,
          extensionVersion: props.extensionVersion,
          rows: addRows,
        });
      } else {
        if (!canUpdate.value) {
          message.warning('当前账号无编辑生产线权限');
          return;
        }
        const updateRows: PartnerFactoryLineUpdateRowDTO[] = [];
        for (const row of changed) {
          const patch = buildUpdatedRowPatch(row);
          if (patch) updateRows.push(patch);
        }
        await factoryApi.updateLines({
          archiveId: props.archiveId,
          version: props.archiveVersion,
          extensionVersion: props.extensionVersion,
          rows: updateRows,
        });
      }
      if (!mounted || !isCurrentSession(session)) return;
      message.success('生产线已保存');
      await refresh(props.archiveId);
      emit('changed');
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        saving.value = false;
      }
    }
  }

  function handleDelete() {
    if (locked.value || !deletableSelectedKeys.value.length) return;
    const draftKeySet = new Set(selectedDraftKeys.value);
    const persisted = canDelete.value ? [...selectedPersistedRows.value] : [];
    if (!persisted.length) {
      rows.value = rows.value.filter((row) => !draftKeySet.has(row._rowKey));
      list.clear();
      return;
    }
    Modal.confirm({
      title: '确认删除所选生产线？',
      content: `即将删除 ${persisted.length} 条已保存生产线${draftKeySet.size ? `及 ${draftKeySet.size} 条未保存草稿行` : ''}，删除不会修改基本信息中的“线数”。`,
      onOk: async () => {
        if (!props.archiveId || props.archiveVersion === undefined || props.extensionVersion === undefined) return;
        deleting.value = true;
        const session = captureSession();
        try {
          await factoryApi.deleteLines({
            archiveId: props.archiveId,
            version: props.archiveVersion,
            extensionVersion: props.extensionVersion,
            rows: persisted.map((row) => ({ id: row.id!, version: row.version! })),
          });
          if (!mounted || !isCurrentSession(session)) return;
          if (draftKeySet.size) {
            rows.value = rows.value.filter((row) => !draftKeySet.has(row._rowKey));
          }
          message.success('生产线已删除');
          await refresh(props.archiveId);
          emit('changed');
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            deleting.value = false;
          }
        }
      },
    });
  }

  function confirmDiscard(): Promise<boolean> {
    if (!hasDirtyRows.value) return Promise.resolve(true);
    return new Promise((resolve) => {
      Modal.confirm({
        title: '放弃未保存的生产线修改？',
        content: '离开后未保存的生产线新增或修改内容将被丢弃。',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  }

  async function requestClose(): Promise<boolean> {
    if (saving.value || deleting.value) return false;
    return confirmDiscard();
  }

  watch(
    () => [props.archiveId, canQuery.value] as const,
    ([nextArchiveId, queryable]) => {
      loadSeq += 1;
      rows.value = [];
      baselineById.value = new Map();
      failed.value = false;
      list.clear();
      if (nextArchiveId && queryable) {
        void refresh(nextArchiveId);
      }
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    mounted = false;
    loadSeq += 1;
  });

  defineExpose({
    refresh,
    requestClose,
    isDirty: () => hasDirtyRows.value,
  });
</script>

<style scoped lang="less">
  .partner-factory-lines {
    width: 100%;
  }

  .record-total {
    color: rgba(0, 0, 0, 0.45);
    font-size: 13px;
  }

  .required-col-mark {
    color: var(--ant-color-error, #ff4d4f);
    margin-right: 4px;
    font-family: SimSun, sans-serif;
    line-height: 1;
  }
</style>
