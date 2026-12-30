<!--
  * 供应商附件列表页签组件（仅维护 file_type = 2 供应商附件，支持单传、多文件批传建行及独立附件审核）
  *
  * @author lzl
  * @since 2026-12-23
  -->
<template>
  <div class="supplier-attachments">
    <a-empty v-if="!archiveId" description="请先保存供应商基本信息后再维护附件列表" />
    <a-result v-else-if="!canQuery" status="403" title="没有供应商附件列表查看权限" />
    <template v-else>
      <div class="attachment-audit-bar">
        <div v-if="canSeeAudit" class="audit-status">
          <span>附件审核状态：</span>
          <a-tag :color="isFilesApproved ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.color : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.color">
            {{ isFilesApproved ? PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.desc : PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.desc }}
          </a-tag>
          <span v-if="isFilesApproved && userStore.canViewField('partnerSupplier', 'filesName') && filesName" class="audit-meta">审核人：{{ filesName }}</span>
          <span v-if="isFilesApproved && userStore.canViewField('partnerSupplier', 'filesTime') && filesTime" class="audit-meta">审核时间：{{ filesTime }}</span>
        </div>
        <a-button
          v-if="canApproveFiles && !isFilesApproved"
          type="primary"
          :loading="auditing"
          :disabled="locked || !persistedRowCount"
          @click="handleAuditFiles(true)"
        >
          <template #icon><CheckCircleOutlined /></template>
          审核附件
        </a-button>
        <a-button
          v-if="canRevokeFiles && isFilesApproved"
          :loading="auditing"
          :disabled="locked"
          @click="handleAuditFiles(false)"
        >
          <template #icon><RollbackOutlined /></template>
          撤销附件审核
        </a-button>
      </div>

      <a-alert
        v-if="readonlyReason"
        type="info"
        show-icon
        :message="readonlyReason"
        style="margin-bottom: 12px"
      />

      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canAddRow" type="primary" :disabled="locked" @click="handleAddRow">
            <template #icon><PlusOutlined /></template>
            新增附件行
          </a-button>
          <FileUpload
            v-if="canBatchUpload"
            list-type="text"
            button-text="批量上传建行"
            :multiple="true"
            :max-upload-size="20"
            :folder="PARTNER_ARCHIVE_FOLDER"
            :business-id="String(archiveId)"
            :disabled="locked"
            :default-file-list="[]"
            @uploaded="handleBatchFileUploaded"
          />
          <a-button v-if="canUpdate" type="primary" :loading="saving" :disabled="locked || !hasDirtyChanges" @click="handleSave">
            <template #icon><SaveOutlined /></template>
            保存附件
          </a-button>
          <a-button v-if="canUpdate" danger :disabled="locked || !selectedTargets.length" @click="handleDeleteSelected">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <RowSettings group="attachments" :disabled="locked || failed" />
          <TableOperator
            v-if="userStore.permissionsReady"
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="handleColumnsChange"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="供应商附件列表加载失败，请刷新重试" />
      <RecordTable
        v-else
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
            group="attachments"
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
            <a-input
              v-if="canEditColumn('name')"
              v-model:value="record.name"
              :maxlength="160"
              :disabled="locked"
              allow-clear
              placeholder="请输入附件名称"
              @change="markRowDirty(record, 'name')"
            />
            <span v-else>{{ record.name || '—' }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'fileId'">
            <div class="attachment-file-cell">
              <FilePreview
                v-if="record.fileKey"
                type="text"
                :file-list="[{ id: record.fileId ?? undefined, fileKey: record.fileKey, fileName: record.fileName || record.name || '查看附件' }]"
              />
              <span v-else-if="!canEditColumn('fileId')">—</span>
              <FileUpload
                v-if="canEditColumn('fileId')"
                list-type="text"
                :button-text="record.fileId ? '替换' : '上传'"
                :multiple="false"
                :max-upload-size="1"
                :folder="PARTNER_ARCHIVE_FOLDER"
                :business-id="String(archiveId)"
                :disabled="locked"
                :default-file-list="[]"
                @uploaded="handleRowFileUploaded(record, $event)"
              />
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'isErect'">
            <a-checkbox
              v-if="canEditColumn('isErect')"
              :checked="record.isErect === 1"
              :disabled="locked"
              @change="handleErectChange(record, $event)"
            >
              竖向
            </a-checkbox>
            <a-tag v-else-if="record.isErect === 1" color="blue">是</a-tag>
            <span v-else>否</span>
          </template>
          <template v-else-if="column.dataIndex === 'remark'">
            <a-input
              v-if="canEditColumn('remark')"
              v-model:value="record.remark"
              :maxlength="500"
              :disabled="locked"
              allow-clear
              placeholder="请输入备注"
              @change="markRowDirty(record, 'remark')"
            />
            <span v-else>{{ record.remark || '—' }}</span>
          </template>
        </template>
      </RecordTable>

      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span class="record-total">共 {{ rows.length }} 条（已保存 {{ persistedRowCount }} 条）</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { CheckCircleOutlined, DeleteOutlined, PlusOutlined, RollbackOutlined, SaveOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import type { PartnerSupplierAttachmentRowDTO } from '/@/api/business/partner/supplier/supplier-model';
  import { PARTNER_SUPPLIER_AUDIT_STATE_ENUM } from '/@/constants/business/partner/supplier/supplier-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { usePartnerRows } from '../../partner-rows';

  interface AttachmentColumn {
    title: string;
    dataIndex: string;
    width: number;
    ellipsis?: boolean;
  }

  interface UploadedFilePayload {
    id?: Id;
    fileId?: Id;
    fileName?: string;
    fileKey?: string;
  }

  interface EditableAttachmentRow {
    rowExtensions?: Record<string, string[]>;
    localKey: string;
    id?: Id;
    version?: number;
    sortOrder: number | null;
    name: string;
    fileId: Id | null;
    fileName: string | null;
    fileKey: string | null;
    isErect: number;
    remark: string;
    uploadName?: string | null;
    uploadTime?: string | null;
    createTime?: string | null;
    updateTime?: string | null;
    isNew: boolean;
    dirtyFields: Set<string>;
  }

  const RESOURCE_CODE = 'partnerSupplierAttachment';
  const PARTNER_ARCHIVE_FOLDER = FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value;
  const tableId = TABLE_ID_CONST.BUSINESS.PARTNER_SUPPLIER_ATTACHMENT;

  const props = withDefaults(
    defineProps<{
      archiveId?: Id | null;
      archiveVersion?: number;
      extensionVersion?: number;
      filesState?: number | null;
      writable?: boolean;
      filesName?: string | null;
      filesTime?: string | null;
    }>(),
    {
      archiveId: null,
      archiveVersion: undefined,
      extensionVersion: undefined,
      filesState: undefined,
      writable: undefined,
      filesName: null,
      filesTime: null,
    }
  );

  const emit = defineEmits<{
    updated: [];
  }>();

  const userStore = useUserStore();

  const loading = ref(false);
  const saving = ref(false);
  const auditing = ref(false);
  const failed = ref(false);
  const rows = ref<EditableAttachmentRow[]>([]);

  let requestSeq = 0;
  let localRowSeq = 1;
  let mounted = true;

  const canSeeAudit = computed(() => userStore.canViewField('partnerSupplier', 'filesState') && props.filesState != null);
  const isFilesApproved = computed(() => canSeeAudit.value && props.filesState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value);
  const readonlyReason = computed(() => {
    if (isFilesApproved.value) return '供应商附件已审核，当前锁定单传、批量上传与增删改；撤销附件审核后恢复编辑';
    return '';
  });

  const canQuery = computed(
    () => userStore.hasPermission('partner:supplier:attachmentList') && userStore.hasPermission('partner:supplier:attachmentQuery')
  );
  const canUpdate = computed(() => canQuery.value && !isFilesApproved.value && userStore.hasPermission('partner:supplier:attachmentUpdate') &&
    (props.writable ?? (canSeeAudit.value && props.filesState === PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value))
  );
  const canAddRow = computed(() => canUpdate.value && userStore.canEditField(RESOURCE_CODE, 'name'));
  const canBatchUpload = computed(
    () => canAddRow.value && userStore.canEditField(RESOURCE_CODE, 'fileId') && userStore.hasPermission('support:file:upload')
  );
  const canApproveFiles = computed(() => canQuery.value && canSeeAudit.value && userStore.hasPermission('partner:supplier:attachmentApprove'));
  const canRevokeFiles = computed(() => canQuery.value && canSeeAudit.value && userStore.hasPermission('partner:supplier:attachmentRevoke'));
  const locked = computed(() => !mounted || loading.value || saving.value || auditing.value);

  const persistedRowCount = computed(() => rows.value.filter((item) => !item.isNew && Boolean(item.id)).length);
  const hasDirtyChanges = computed(() => rows.value.some((item) => item.isNew || item.dirtyFields.size > 0 || extra.patch(item)));

  const BASE_COLUMNS: AttachmentColumn[] = [
    { title: '序号', dataIndex: 'sortOrder', width: 90 },
    { title: '附件名称', dataIndex: 'name', width: 220, ellipsis: true },
    { title: '附件文件', dataIndex: 'fileId', width: 240 },
    { title: '图片竖向', dataIndex: 'isErect', width: 100 },
    { title: '备注', dataIndex: 'remark', width: 220, ellipsis: true },
    { title: '上传人', dataIndex: 'uploadName', width: 120 },
    { title: '上传时间', dataIndex: 'uploadTime', width: 175 },
    { title: '更新时间', dataIndex: 'updateTime', width: 175 },
  ];

  const extra = usePartnerRows('attachments', props, rows, () => canUpdate.value && !locked.value && !failed.value);
  const allowedColumns = computed<AttachmentColumn[]>(() => {
    const visible = BASE_COLUMNS.filter((col) => {
      if (col.dataIndex === 'uploadName') {
        return userStore.canViewField(RESOURCE_CODE, 'uploadBy');
      }
      return userStore.canViewField(RESOURCE_CODE, col.dataIndex);
    });
    visible.push(...extra.columns.value);
    if (!visible.length) {
      return [{ title: 'ID', dataIndex: 'id', width: 200 }];
    }
    return visible;
  });

  const columns = ref<AttachmentColumn[]>([]);
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));

  const list = useRecordList<EditableAttachmentRow>(() => rows.value, {
    disabled: () => locked.value,
  });

  watch(
    allowedColumns,
    () => {
      columns.value = [...allowedColumns.value];
      list.clear();
    },
    { immediate: true }
  );

  const selectedTargets = computed(() => (list.selected.length ? list.selected : list.current ? [list.current] : []));

  function canEditColumn(field: string): boolean {
    return canUpdate.value && userStore.canEditField(RESOURCE_CODE, field);
  }

  function handleColumnsChange(next: AttachmentColumn[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    const filtered = next.filter((col) => allowedSet.has(col.dataIndex));
    columns.value = filtered.length ? filtered : [...allowedColumns.value];
  }

  function localCellValue(row: EditableAttachmentRow, key: string) {
    if (key === 'isErect') return row.isErect === 1 ? '是' : '否';
    if (key === 'fileId') return row.fileName ?? '';
    return extra.label(row, key) ?? (row as unknown as Record<string, unknown>)[key];
  }

  function markRowDirty(row: EditableAttachmentRow, field: string) {
    row.dirtyFields.add(field);
  }

  function handleErectToggle(row: EditableAttachmentRow, checked: boolean) {
    row.isErect = checked ? 1 : 0;
    row.dirtyFields.add('isErect');
  }

  /** 复选框事件适配器，避免在模板内联箭头函数中编写对象字面量类型 */
  function handleErectChange(row: EditableAttachmentRow, event: { target?: { checked?: boolean } }) {
    handleErectToggle(row, Boolean(event?.target?.checked));
  }

  /** 新增空白待维护附件行 */
  function handleAddRow() {
    if (!canAddRow.value || locked.value) return;
    const maxOrder = rows.value.reduce((acc, item) => Math.max(acc, Number(item.sortOrder ?? 0)), 0);
    rows.value = [
      ...rows.value,
      {
        localKey: `new-${localRowSeq++}`,
        sortOrder: maxOrder + 1,
        name: '',
        fileId: null,
        fileName: null,
        fileKey: null,
        isErect: 0,
        remark: '',
        isNew: true,
        dirtyFields: new Set(['name', 'sortOrder', 'isErect']),
      },
    ];
  }

  /** 单行上传或替换公共文件 */
  function handleRowFileUploaded(row: EditableAttachmentRow, file: UploadedFilePayload) {
    if (!canEditColumn('fileId') || locked.value) return;
    const uploadedId = file.id ?? file.fileId ?? null;
    if (!uploadedId) return;
    row.fileId = uploadedId;
    row.fileName = file.fileName ?? null;
    row.fileKey = file.fileKey ?? null;
    row.dirtyFields.add('fileId');
    if (!row.name.trim() && file.fileName && canEditColumn('name')) {
      row.name = file.fileName;
      row.dirtyFields.add('name');
    }
  }

  /** 多文件批量上传自动追加新附件草稿行（受 filesState === 0 锁控） */
  function handleBatchFileUploaded(file: UploadedFilePayload) {
    if (!canBatchUpload.value || locked.value) return;
    const uploadedId = file.id ?? file.fileId ?? null;
    if (!uploadedId) return;
    const maxOrder = rows.value.reduce((acc, item) => Math.max(acc, Number(item.sortOrder ?? 0)), 0);
    rows.value = [
      ...rows.value,
      {
        localKey: `new-${localRowSeq++}`,
        sortOrder: maxOrder + 1,
        name: file.fileName ?? '未命名附件',
        fileId: uploadedId,
        fileName: file.fileName ?? null,
        fileKey: file.fileKey ?? null,
        isErect: 0,
        remark: '',
        isNew: true,
        dirtyFields: new Set(['name', 'fileId', 'sortOrder', 'isErect']),
      },
    ];
  }

  /** 查询当前供应商有效附件列表并拦截换档/跨会话迟到响应 */
  async function refresh() {
    const targetArchiveId = props.archiveId;
    if (!targetArchiveId || !canQuery.value) {
      rows.value = [];
      return;
    }
    const seq = ++requestSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await supplierApi.queryAttachments(targetArchiveId);
      if (!mounted || seq !== requestSeq || props.archiveId !== targetArchiveId || !isCurrentSession(session)) {
        return;
      }
      const listData = res.data ?? [];
      extra.reset(listData);
      rows.value = listData.map((item) => ({
        rowExtensions: item.rowExtensions,
        localKey: String(item.id),
        id: item.id,
        version: item.version,
        sortOrder: item.sortOrder ?? null,
        name: item.name ?? '',
        fileId: item.fileId ?? null,
        fileName: item.fileName ?? null,
        fileKey: item.fileKey ?? null,
        isErect: item.isErect ?? 0,
        remark: item.remark ?? '',
        uploadName: item.uploadName,
        uploadTime: item.uploadTime,
        createTime: item.createTime,
        updateTime: item.updateTime,
        isNew: false,
        dirtyFields: new Set<string>(),
      }));
      list.clear();
    } catch (error) {
      if (!mounted || seq !== requestSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === requestSeq) {
        loading.value = false;
      }
    }
  }

  /** 批量保存新增或修改的供应商附件列表行 */
  async function handleSave() {
    if (!canUpdate.value || locked.value || !props.archiveId) return;
    if (props.archiveVersion === undefined || props.extensionVersion === undefined) {
      message.warning('供应商版本信息缺失，请刷新后重试');
      return;
    }
    const issue = extra.issue();
    if (issue) return message.warning(issue);
    const dirtyRows = rows.value.filter((item) => item.isNew || item.dirtyFields.size > 0 || extra.patch(item));
    if (!dirtyRows.length) return;
    if (!canAddRow.value && dirtyRows.some((item) => item.isNew)) {
      message.warning('缺少附件名称修改权限，请刷新后重新核对');
      return;
    }

    for (const item of dirtyRows) {
      if ((item.isNew || item.dirtyFields.has('name')) && !item.name.trim()) {
        message.warning('请为每条待保存附件填写名称');
        return;
      }
    }

    const payloadRows: PartnerSupplierAttachmentRowDTO[] = dirtyRows.map((item) => {
      if (item.isNew) {
        const created: PartnerSupplierAttachmentRowDTO = { name: item.name.trim() };
        if (userStore.canEditField(RESOURCE_CODE, 'sortOrder') && item.sortOrder !== null) {
          created.sortOrder = item.sortOrder;
        }
        if (userStore.canEditField(RESOURCE_CODE, 'fileId') && item.fileId !== null) {
          created.fileId = item.fileId;
        }
        if (userStore.canEditField(RESOURCE_CODE, 'isErect')) {
          created.isErect = item.isErect;
        }
        if (userStore.canEditField(RESOURCE_CODE, 'remark') && item.remark.trim()) {
          created.remark = item.remark.trim();
        }
        extra.patch(item, created);
        return created;
      }
      const patch: PartnerSupplierAttachmentRowDTO = {
        id: item.id,
        version: item.version,
      };
      if (item.dirtyFields.has('sortOrder') && userStore.canEditField(RESOURCE_CODE, 'sortOrder')) {
        patch.sortOrder = item.sortOrder;
      }
      if (item.dirtyFields.has('name') && userStore.canEditField(RESOURCE_CODE, 'name')) {
        patch.name = item.name.trim();
      }
      if (item.dirtyFields.has('fileId') && userStore.canEditField(RESOURCE_CODE, 'fileId')) {
        patch.fileId = item.fileId;
      }
      if (item.dirtyFields.has('isErect') && userStore.canEditField(RESOURCE_CODE, 'isErect')) {
        patch.isErect = item.isErect;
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
        await supplierApi.createAttachments(payload);
      } else {
        await supplierApi.updateAttachments(payload);
      }
      if (!mounted || !isCurrentSession(session)) return;
      message.success('供应商附件列表保存成功');
      await refresh();
      emit('updated');
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        saving.value = false;
      }
    }
  }

  /** 批量删除选中的附件行 */
  function handleDeleteSelected() {
    const { archiveId, archiveVersion, extensionVersion } = props;
    if (!canUpdate.value || locked.value || !archiveId) return;
    const targets = selectedTargets.value;
    if (!targets.length) return;
    const draftKeys = new Set(targets.filter((item) => item.isNew).map((item) => item.localKey));
    const persisted = targets.filter((item) => !item.isNew && item.id && item.version !== undefined);

    if (!persisted.length) {
      rows.value = rows.value.filter((item) => !draftKeys.has(item.localKey));
      list.clear();
      return;
    }
    if (archiveVersion === undefined || extensionVersion === undefined) {
      message.warning('供应商版本信息缺失，请刷新后重试');
      return;
    }

    const session = captureSession();
    Modal.confirm({
      title: `确认删除选中的 ${targets.length} 条附件记录？`,
      okButtonProps: { danger: true },
      onOk: async () => {
        if (locked.value || !canUpdate.value || !isCurrentSession(session) || archiveId !== props.archiveId) return;
        saving.value = true;
        try {
          await supplierApi.deleteAttachments({
            archiveId,
            version: archiveVersion,
            extensionVersion,
            rows: persisted.map((item) => ({ id: item.id as Id, version: item.version as number })),
          });
          if (!mounted || !isCurrentSession(session)) return;
          if (draftKeys.size) {
            rows.value = rows.value.filter((item) => !draftKeys.has(item.localKey));
          }
          message.success('供应商附件删除成功');
          await refresh();
          emit('updated');
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) {
            saving.value = false;
          }
        }
      },
    });
  }

  /** 独立办理供应商附件审核或撤销附件审核（与基本资料普通审核独立） */
  async function handleAuditFiles(approved: boolean) {
    if (locked.value || !props.archiveId) return;
    if (approved === isFilesApproved.value || !(approved ? canApproveFiles.value : canRevokeFiles.value)) return;
    if (approved && persistedRowCount.value <= 0) {
      message.warning('请先保存至少一条有效附件后再执行附件审核');
      return;
    }
    if (approved && hasDirtyChanges.value) {
      message.warning('存在未保存的附件修改，请先保存后再执行附件审核');
      return;
    }
    if (props.archiveVersion === undefined || props.extensionVersion === undefined) {
      message.warning('供应商版本信息缺失，请刷新后重试');
      return;
    }
    const session = captureSession();
    auditing.value = true;
    try {
      await supplierApi.changeAttachmentApproval({
        targets: [
          {
            id: props.archiveId,
            version: props.archiveVersion,
            extensionVersion: props.extensionVersion,
          },
        ],
        approved,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(approved ? '供应商附件审核成功' : '已撤销供应商附件审核');
      emit('updated');
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) {
        auditing.value = false;
      }
    }
  }

  watch(
    () => [props.archiveId, canQuery.value] as const,
    ([nextArchiveId, queryable]) => {
      requestSeq += 1;
      rows.value = [];
      failed.value = false;
      list.clear();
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

  defineExpose({ refresh, hasDirtyChanges });
</script>

<style scoped lang="less">
  .supplier-attachments {
    width: 100%;
  }

  .attachment-audit-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px;
    margin-bottom: 12px;
    background: var(--di-canvas);
    border: 1px solid var(--di-line);
    border-radius: 6px;
  }

  .audit-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .attachment-audit-bar > .ant-btn {
    margin-inline-start: auto;
  }

  .audit-meta {
    color: var(--di-secondary);
    font-size: 13px;
  }

  .attachment-file-cell {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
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
