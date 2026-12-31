<template>
  <RecordPanel :open="visible" :title="title" :busy="busy" :dirty="!!selectedFile || !!allRows.length" @close="close">
    <a-alert :description="guidance" message="支持 .xls、.xlsx，单文件不超过 10 MB、1000 条有效数据。全部校验通过后自动保存，无二次确认。" type="info" show-icon />
    <div class="table-btn-block import-actions">
      <div class="table-operate-block import-file-actions">
        <a-button :disabled="busy" @click="downloadTemplate">下载模板</a-button>
        <FileUpload
          accept=".xls,.xlsx"
          list-type="text"
          button-text="选择或替换文件"
          :max-size="10"
          :max-upload-size="1"
          :disabled="busy || uncertain"
          :upload-handler="selectFile"
        />
        <span class="import-file-name">{{ selectedFile?.name || '未选择文件' }}</span>
      </div>
      <div class="import-submit">
        <a-button v-if="!allRows.length" type="primary" :loading="busy" :disabled="!selectedFile || uncertain" @click="submit">
          <template #icon><ImportOutlined /></template>
          上传并导入
        </a-button>
        <a-button v-else type="primary" :loading="busy" :disabled="uncertain" @click="submit">
          <template #icon><ImportOutlined /></template>
          重新校验并导入
        </a-button>
      </div>
    </div>
    <a-alert v-if="uncertain" type="warning" show-icon message="请求结果未知，请先关闭弹窗并核对业务列表，确认后再发起新的导入，避免重复保存。" />
    <div v-if="result" class="import-results">
      <RecordTable
        :columns="tableColumns"
        :data-source="invalidRows"
        row-key="rowNumber"
        :scroll="{ x: 'max-content', y: 480 }"
        :pagination="false"
        :local-page="{ current: page, pageSize }"
        @query-change="page = 1"
        @local-total="matched = $event"
        :local-value="cellValue"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'reasons'">
            <a-tag v-if="editedRows.has(record.rowNumber)" color="orange">待重新校验</a-tag>
            <div v-for="reason in record.validationFailureReasons" :key="reason" class="import-error">{{ reason }}</div>
          </template>
          <template v-else-if="column.key !== 'rowNumber'">
            <slot
              v-if="column.editor === 'slot'"
              name="editor"
              :field="column.key"
              :value="record.data[column.key]"
              :original-value="validatedRows.get(record.rowNumber)?.data[column.key]"
              :disabled="busy || uncertain || !canEditImportCell<T>(record, column.key)"
              :update="(value: string) => updateCell(record.rowNumber, column.key, value)"
            >
              <a-input
                :value="record.data[column.key]"
                :disabled="busy || uncertain || !canEditImportCell<T>(record, column.key)"
                @update:value="updateCell(record.rowNumber, column.key, $event)"
              />
            </slot>
            <a-input
              v-else
              :value="record.data[column.key]"
              :disabled="busy || uncertain || !canEditImportCell<T>(record, column.key)"
              @update:value="updateCell(record.rowNumber, column.key, $event)"
            />
          </template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">匹配 {{ matched }} 行</span>
        <a-pagination v-model:current="page" v-model:page-size="pageSize" :page-size-options="PAGE_SIZE_OPTIONS" :total="matched" show-size-changer />
      </div>
      <p class="import-summary">
        共 {{ result.totalCount }} 条，正确 {{ result.validCount }} 条，错误 {{ result.invalidCount }} 条，已保存
        {{ result.savedCount }} 条。修改后需重新校验全部数据。
      </p>
    </div>
  </RecordPanel>
</template>
<script setup lang="ts" generic="T extends Record<string, string>">
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, ref, shallowRef, onBeforeUnmount } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { canEditImportCell, updateImportCell, buildImportRows } from './state';
  import type { ExcelImportApi, ExcelImportColumn, ExcelImportResultVO, ExcelValidVO } from './types';

  const props = withDefaults(defineProps<{ title?: string; guidance?: string; columns: ExcelImportColumn<T>[]; api: ExcelImportApi<T> }>(), { title: 'Excel 导入' });
  const emit = defineEmits<{ success: [] }>();
  const visible = ref(false);
  const busy = ref(false);
  const uncertain = ref(false);
  const selectedFile = shallowRef<File>();
  const allRows = shallowRef<ExcelValidVO<T>[]>([]);
  const result = shallowRef<ExcelImportResultVO<T>>();
  const editedRows = ref(new Set<number>());
  const page = ref(1);
  const pageSize = ref(PAGE_SIZE);
  let disposed = false;
  const invalidRows = computed(() => allRows.value.filter((row) => !row.valid));
  // 编辑使用不可变更新，响应快照始终保留本轮原值，供插槽固定编辑器类型。
  const validatedRows = computed(() => new Map(result.value?.rows.map((row) => [row.rowNumber, row])));
  const tableColumns = computed(() => [
    { title: '错误原因', key: 'reasons', width: 260, fixed: 'left' },
    { title: 'Excel 行号', key: 'rowNumber', dataIndex: 'rowNumber', width: 100 },
    ...props.columns.map((column) => ({ ...column, key: column.field, width: column.width || 200 })),
  ]);
  function clear() {
    selectedFile.value = undefined;
    allRows.value = [];
    result.value = undefined;
    editedRows.value = new Set();
    uncertain.value = false;
    page.value = 1;
  }
  function confirmReplace(): Promise<boolean> {
    if (!selectedFile.value && !allRows.value.length) return Promise.resolve(true);
    return new Promise((resolve) =>
      Modal.confirm({
        title: '更换导入文件？',
        content: '更换文件将清除本次导入的修改，电脑上的原始文件不受影响。',
        okText: '更换文件',
        cancelText: '保留当前文件',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        afterClose: () => resolve(false),
      })
    );
  }
  async function close() {
    if (busy.value) return;
    visible.value = false;
    clear();
  }
  async function selectFile(file: File) {
    if (busy.value || uncertain.value || !(await confirmReplace()) || disposed || !visible.value) return;
    clear();
    selectedFile.value = file;
  }
  function updateCell(rowNumber: number, field: keyof T, value: string) {
    if (busy.value || uncertain.value) return;
    const row = allRows.value.find((item) => item.rowNumber === rowNumber);
    if (!row || !canEditImportCell(row, field)) return;
    allRows.value = updateImportCell(allRows.value, rowNumber, field, value ?? '');
    editedRows.value.add(rowNumber);
  }
  const matched = ref(0);
  function cellValue(row: ExcelValidVO<T>, key: string) {
    if (key === 'rowNumber') return row.rowNumber;
    return key === 'reasons' ? row.validationFailureReasons : row.data[key];
  }
  async function downloadTemplate() {
    try {
      await props.api.downloadTemplate();
    } catch {
      errorReporter.captureError(new Error('导入模板下载异常'));
    }
  }
  async function submit() {
    if (busy.value || uncertain.value || (!selectedFile.value && !allRows.value.length)) return;
    busy.value = true;
    try {
      const next = allRows.value.length
        ? await props.api.importRows(buildImportRows(allRows.value))
        : await props.api.importExcel(selectedFile.value!);
      if (disposed) return;
      if (next.status === 'SUCCESS') {
        message.success(`成功导入 ${next.savedCount} 条数据`);
        visible.value = false;
        clear();
        emit('success');
      } else {
        result.value = next;
        allRows.value = next.rows;
        editedRows.value = new Set();
        page.value = 1;
      }
    } catch (error) {
      if (disposed) return;
      const failure = error as { response?: unknown; status?: number };
      // 无响应时无法判断事务结果，不自动重试，也不记录携带全量敏感数据的请求对象。
      if (!failure.response && !failure.status) uncertain.value = true;
      errorReporter.captureError(new Error('Excel 导入请求异常，请核对页面提示'));
    } finally {
      busy.value = false;
    }
  }
  function open() {
    if (!busy.value && !visible.value) {
      clear();
      visible.value = true;
    }
  }
  onBeforeUnmount(() => {
    disposed = true;
    clear();
  });
  defineExpose({ open });
</script>
<style scoped>
  .import-actions {
    margin: 16px 0;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 12px 24px;
  }
  .import-file-actions {
    display: flex;
    flex: 1 1 360px;
    min-width: 0;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
  }
  .import-file-actions :deep(.ant-btn) {
    margin-right: 0;
  }
  .import-file-name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .import-submit {
    margin-left: auto;
    flex-shrink: 0;
  }
  .import-results {
    margin-top: 16px;
  }
  .import-summary {
    margin: 0 0 12px;
  }
  .import-error {
    color: var(--di-danger);
    white-space: normal;
  }
</style>
