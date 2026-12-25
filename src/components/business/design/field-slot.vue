<template>
  <a-col v-for="item in items" :key="item.field.code" :xs="24" :md="full ? 24 : 12" :xxl="full ? 24 : 6">
    <a-form-item :data-design-field="item.field.code" :label="item.field.name" :required="item.field.required && (creating ? item.create : item.edit)">
      <FieldInput
        :item="item"
        v-model:value="values[item.field.code]"
        style="width: 100%"
        :disabled="disabled || designing || !(creating ? item.create : item.edit)"
      />
    </a-form-item>
  </a-col>
  <a-col v-if="designing && rights.fields" :span="24">
    <a-button block type="dashed" class="insert-field" @click="anchor = after"
      ><template #icon><PlusOutlined /></template>在此插入字段</a-button
    >
  </a-col>
</template>
<script setup lang="ts">
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { computed } from 'vue';
  import FieldInput from './field-input.vue';
  import { useDesign } from './page-design';
  const props = defineProps<{ after: string; disabled: boolean; full?: boolean }>();
  const { fields, values, creating, designing, rights, shown, anchor } = useDesign();
  const items = computed(() => fields.value.filter((f) => f.field.anchor === props.after && shown(f.field.code)));
</script>
<style scoped>
  .insert-field {
    margin: 4px 0 8px;
  }
</style>
