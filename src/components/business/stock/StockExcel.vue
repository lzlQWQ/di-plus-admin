<template>
  <a-button v-if="canImport" v-privilege="meta.permission + 'import'" :disabled="disabled" :loading="opening" @click="openImport">导入</a-button>
  <a-button v-if="canExport" v-privilege="meta.permission + 'export'" :disabled="disabled" :loading="exporting" @click="exportExcel">导出</a-button>
  <ExcelImport
    v-if="canImport"
    :key="user.permissionVersion"
    ref="importRef"
    :title="meta.title + '导入' + (canScanStock(kind) ? ' · 库存批次可填「条码:完整码值」，需唯一匹配' : '')"
    :columns="columns"
    :api="api.importer"
    @success="emit('success')"
  >
    <template #editor="{ value, disabled, update }">
      <a-textarea :value="value" :disabled="disabled" :auto-size="{ minRows: 2, maxRows: 6 }" @update:value="update" />
    </template>
  </ExcelImport>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import { can, configs, type Kind } from '/@/api/business/stock/stock-api';
  import { stockExcelApi, type StockImportDTO } from '/@/api/business/stock/stock-excel-api';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  import { canCreateStock, canScanStock } from '/@/components/business/stock/document-permissions';

  const props = defineProps<{ kind: Kind; query: object; disabled: boolean }>();
  const emit = defineEmits<{ success: [] }>();
  const user = useUserStore();
  const meta = computed(() => configs[props.kind]);
  const api = computed(() => stockExcelApi(props.kind));
  const canImport = computed(() => can(props.kind, 'import') && canCreateStock(props.kind));
  const canExport = computed(() => can(props.kind, 'query') && can(props.kind, 'export'));
  const importRef = ref<{ open(): void }>();
  const columns = ref<ExcelImportColumn<StockImportDTO>[]>([]);
  const opening = ref(false);
  const exporting = ref(false);

  async function openImport() {
    if (props.disabled || opening.value || !canImport.value) return;
    opening.value = true;
    const session = captureSession();
    const permissionVersion = user.permissionVersion;
    try {
      const current = await api.value.columns();
      if (!isCurrentSession(session) || permissionVersion !== user.permissionVersion || !canImport.value) return;
      columns.value = current.map((column) =>
        ['extensions', 'rowExtensions', 'reason', 'remark', 'lineRemark'].includes(column.field)
          ? { ...column, editor: 'slot', width: 300 }
          : { ...column, width: column.field.endsWith('Id') ? 220 : 140 }
      );
      await nextTick();
      if (!props.disabled && isCurrentSession(session) && permissionVersion === user.permissionVersion && canImport.value) importRef.value?.open();
    } catch {
      errorReporter.captureError(new Error('库存导入模板列读取失败'));
    } finally {
      opening.value = false;
    }
  }

  async function exportExcel() {
    if (props.disabled || exporting.value || !canExport.value) return;
    exporting.value = true;
    try {
      await api.value.exportExcel(props.query);
    } catch {
      errorReporter.captureError(new Error('库存单据导出失败'));
    } finally {
      exporting.value = false;
    }
  }
</script>
