<template>
  <MaterialForm ref="form" reference-dialog />
</template>
<script setup lang="ts">
  import { onMounted, provide, shallowRef } from 'vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import MaterialForm from '/@/views/business/material/item/form.vue';
  import { developmentAccess } from '/@/constants/business/material/development/development-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  // 面料详情使用原档案的字段设计，不继承开发单的布局或表单写权限。
  const props = defineProps<{ materialId: Id }>();
  const { view } = developmentAccess(useUserStore());
  provide('accessoryArchive', false);
  provideDesign('materialItem');
  const form = shallowRef<InstanceType<typeof MaterialForm>>();
  onMounted(async () => {
    if (view('materialId')) await form.value?.showModal({ id: props.materialId }, {}, true);
  });
</script>
