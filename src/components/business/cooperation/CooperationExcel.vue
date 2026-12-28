<template>
  <a-button v-if="canImport" v-privilege="meta.permission + 'import'" :loading="opening" @click="openImport">导入</a-button>
  <a-button v-if="canExport" v-privilege="meta.permission + 'export'" :loading="exporting" @click="exportExcel">导出</a-button>
  <ExcelImport
    v-if="canImport"
    :key="user.permissionVersion"
    ref="importRef"
    :title="meta.title + '导入'"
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
  import { can, canView, configs, type Kind } from '/@/api/business/cooperation/cooperation-api';
  import { cooperationExcelApi, type CooperationImportDTO } from '/@/api/business/cooperation/cooperation-excel-api';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ kind: Kind; query: object }>();
  const emit = defineEmits<{ success: [] }>();
  const user = useUserStore();
  const meta = computed(() => configs[props.kind]);
  const api = computed(() => cooperationExcelApi(props.kind));
  const canImport = computed(() =>
    canView(props.kind, 'status') &&
    can(props.kind, 'import') &&
    can(props.kind, 'add') &&
    (!meta.value.source || can(props.kind, 'transfer')) &&
    ['lines', ...meta.value.required, ...(props.kind === 'process' ? ['styleId'] : [])].every((field) =>
      canView(props.kind, field) && user.canEditField(meta.value.resource + 'Create', field)
    )
  );
  const canExport = computed(() => can(props.kind, 'query') && can(props.kind, 'export'));
  const importRef = ref<{ open(): void }>();
  const columns = ref<ExcelImportColumn<CooperationImportDTO>[]>([]);
  const opening = ref(false);
  const exporting = ref(false);

  async function openImport() {
    if (opening.value || !canImport.value) return;
    opening.value = true;
    const session = captureSession();
    const permissionVersion = user.permissionVersion;
    try {
      const current = await api.value.columns();
      if (!isCurrentSession(session) || permissionVersion !== user.permissionVersion || !canImport.value) return;
      columns.value = current.map((column) =>
        ['extensions', 'rowExtensions', 'remark', 'lineRemark'].includes(column.field)
          ? { ...column, editor: 'slot', width: 300 }
          : { ...column, width: column.field.endsWith('Id') ? 220 : 140 }
      );
      await nextTick();
      importRef.value?.open();
    } catch {
      errorReporter.captureError(new Error('外协导入模板列读取失败'));
    } finally {
      opening.value = false;
    }
  }

  async function exportExcel() {
    if (exporting.value || !canExport.value) return;
    exporting.value = true;
    try {
      await api.value.exportExcel(props.query);
    } catch {
      errorReporter.captureError(new Error('外协单据导出失败'));
    } finally {
      exporting.value = false;
    }
  }
</script>
