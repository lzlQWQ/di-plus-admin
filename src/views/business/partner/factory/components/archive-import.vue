<!--
  * 加工厂档案 20 列 Excel 导入组件（复用公共 ExcelImport 编排组件）
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <ExcelImport
    ref="importRef"
    title="导入加工厂档案（20列模板）"
    :columns="columns"
    :api="importApi"
    @success="handleSuccess"
  />
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { message } from 'ant-design-vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportApi, ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import type { PartnerFactoryImportDTO } from '/@/api/business/partner/factory/factory-model';
  import { PARTNER_FACTORY_IMPORT_COLUMN_DEFS } from '/@/constants/business/partner/factory/factory-const';
  import { useUserStore } from '/@/store/modules/system/user';

  const emit = defineEmits<{
    success: [];
  }>();

  const userStore = useUserStore();
  const importRef = ref<{ open: () => void }>();

  /** 严格按已确认的旧模板固定 20 列顺序定义（严禁多出 6 个分类列） */
  const columns: ExcelImportColumn<PartnerFactoryImportDTO>[] = PARTNER_FACTORY_IMPORT_COLUMN_DEFS.map((col) => ({
    field: col.field,
    title: col.title,
    width: col.width,
  }));

  /** 适配公共 ExcelImport 组件的加工厂导入接口 */
  const importApi: ExcelImportApi<PartnerFactoryImportDTO> = {
    downloadTemplate: () => factoryApi.downloadImportTemplate(),
    importExcel: (file) => factoryApi.importExcel(file),
    importRows: (rows) => factoryApi.importRows(rows),
  };

  /** 打开导入面板前核对操作权限，避免无权弹出空窗 */
  function open() {
    if (!userStore.hasPermission('partner:factory:import')) {
      message.warning('当前账号无加工厂导入权限');
      return;
    }
    importRef.value?.open();
  }

  function handleSuccess() {
    emit('success');
  }

  defineExpose({ open, columns });
</script>
