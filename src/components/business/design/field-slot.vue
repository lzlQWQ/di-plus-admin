<template>
  <a-col v-for="item in items" :key="item.field.code" :xs="24" :md="full ? 24 : 12" :xxl="full ? 24 : 6">
    <a-form-item :label="item.field.name">
      <FieldInput
        :item="item"
        v-model:value="values[item.field.code]"
        style="width: 100%"
        :disabled="disabled || designing || !(creating ? item.create : item.edit)"
      />
    </a-form-item>
  </a-col>
  <a-col v-if="designing" :span="24">
    <button type="button" class="insert-field" @click="anchor = after">＋ 在此插入字段</button>
  </a-col>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import FieldInput from './field-input.vue';
  import { useDesign } from './page-design';
  const props = defineProps<{ after: string; disabled: boolean; full?: boolean }>();
  const { fields, values, creating, designing, anchor } = useDesign();
  const items = computed(() => fields.value.filter((f) => f.field.anchor === props.after));
</script>
<style scoped>
  .insert-field {
    width: 100%;
    padding: 4px;
    border: 1px dashed var(--di-purple);
    background: var(--di-muted);
    color: var(--di-purple);
    cursor: pointer;
    border-radius: 5px;
    margin: 4px 0 8px;
  }
</style>
