<template>
  <template v-if="user.hasPermission(config.permission + ':add') && required.every(allowed)">
    <a-button :disabled="disabled" @click="dialog?.open()">导入</a-button>
    <ExcelImport :key="target" ref="dialog" :title="config.title + '基础资料导入'" :columns="columns" :api="api" :guidance="guidance" @success="emit('success')">
      <template #editor="{ field, value, update, disabled: locked }">
        <a-textarea v-if="field === 'customerCodes'" :value="value" :disabled="locked" :auto-size="{ minRows: 2, maxRows: 5 }"
          placeholder="每行一个客户编码" @update:value="update" />
        <a-input v-else :value="value" :disabled="locked" @update:value="update" />
      </template>
    </ExcelImport>
  </template>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { canSelectArchive } from '/@/components/business/delivery/linked-archive';
  import { deliveryArchives, type DeliveryField, type DeliveryResource } from '/@/components/business/delivery/fields';
  import { archives, type ArchiveRow } from '/@/api/business/archive-import-api';
  import { canReadMaterialLink, materialLinks } from '/@/constants/business/material/item/item-const';
  const props = defineProps<{ target: keyof typeof archives; disabled: boolean }>();
  const emit = defineEmits<{ success: [] }>();
  const user = useUserStore();
  const dialog = ref<{ open(): void }>();
  const config = computed(() => archives[props.target]);
  const api = computed(() => config.value.api);
  const archive = computed(() => (Object.hasOwn(deliveryArchives, props.target) ? deliveryArchives[props.target as DeliveryResource] : undefined));
  const delivery = computed(() => !!archive.value);
  const material = computed(() => props.target === 'materialItem' || props.target === 'materialAccessory');
  function allowLink(field: string) {
    if (!material.value) return true;
    const link = materialLinks.find((entry) => entry.excel === field);
    return !link || (canReadMaterialLink(user, props.target, link) && user.canEditField(props.target + 'Create', link.key));
  }
  const guidance = computed(() => {
    if (material.value && allowLink('customerCodes')) return '适用客户填写客户编码，同一单元格内每行一个编码，最多 200 个，不可重复。';
    const hints: string[] = [];
    if (archive.value && (props.target === 'partnerSupplierAddress' || props.target === 'basicBankAccount')) {
      if (allowed('voucherSubjectName') && canSelectArchive(user, 'voucherSubjectId')) hints.push('凭证科目填「档案:编码 · 名称」');
      if (props.target === 'partnerSupplierAddress' && allowed('covenantName') && canSelectArchive(user, 'covenantId')) {
        hints.push('合同约定填「档案:适用单据 · 名称」');
      }
    }
    return hints.length ? hints.join('，') + '。普通文字原样保留，原文以「档案:」开头时请先加「文字:」。' : undefined;
  });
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
      : [{ field: 'code', title: '编码' }, { field: 'name', title: '名称' }, ...config.value.columns.filter((col) => allowLink(col.field))]
  );
</script>
