<template>
  <template v-if="user.hasPermission(config.permission + ':add') && required.every(allowed)">
    <a-button :disabled="disabled" @click="dialog?.open()">导入</a-button>
    <ExcelImport :key="target" ref="dialog" :title="config.title + '基础资料导入'" :columns="columns" :api="api" @success="emit('success')" />
  </template>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { deliveryArchives, type DeliveryField, type DeliveryResource } from '/@/components/business/delivery/fields';
  import { archives, type ArchiveRow } from '/@/api/business/archive-import-api';
  const props = defineProps<{ target: keyof typeof archives; disabled: boolean }>();
  const emit = defineEmits<{ success: [] }>();
  const user = useUserStore();
  const dialog = ref<{ open(): void }>();
  const config = computed(() => archives[props.target]);
  const api = computed(() => config.value.api);
  const archive = computed(() => (Object.hasOwn(deliveryArchives, props.target) ? deliveryArchives[props.target as DeliveryResource] : undefined));
  const delivery = computed(() => !!archive.value);
  const required = computed(() => {
    const fields: DeliveryField[] | undefined = archive.value?.fields;
    return fields ? fields.filter((field) => field.required).map((field) => field.key) : ['name'];
  });
  function allowed(key: string) {
    return delivery.value
      ? user.canViewField(props.target, key) && user.canEditField(props.target + 'Create', key)
      : user.canEditField(props.target, key);
  }
  const columns = computed<ExcelImportColumn<ArchiveRow>[]>(() =>
    delivery.value
      ? config.value.columns.filter((col) => allowed(col.field))
      : [{ field: 'code', title: '编码' }, { field: 'name', title: '名称' }, ...config.value.columns]
  );
</script>
