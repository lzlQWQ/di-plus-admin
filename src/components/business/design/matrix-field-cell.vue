<template>
  <a-popover v-if="grouped" trigger="click" placement="bottom" title="更多字段">
    <a-button type="link" size="small" @click.stop>查看 {{ items.length }} 项</a-button>
    <template #content>
      <div class="extra-fields" @click.stop>
        <label v-for="item in items" :key="item.field.code">
          <span>{{ item.field.name }}<b v-if="item.field.required && canWrite(item)"> *</b></span>
          <FieldInput
            :item="item"
            :value="values[item.field.code]"
            :disabled="!canWrite(item)"
            style="width: 100%"
            @update:value="emit('change', item, $event)"
          />
        </label>
      </div>
    </template>
  </a-popover>
  <FieldInput
    v-else
    :item="items[0]"
    :value="values[items[0].field.code]"
    :disabled="!canWrite(items[0])"
    :aria-label="items[0].field.name"
    :aria-required="items[0].field.required && canWrite(items[0])"
    style="width: 100%"
    @update:value="emit('change', items[0], $event)"
  />
</template>
<script setup lang="ts">
  import type { Values, Visible } from './page-design';
  import FieldInput from './field-input.vue';
  const props = defineProps<{ items: Visible[]; grouped?: boolean; values: Values; creating: boolean; disabled: boolean }>();
  const emit = defineEmits<{ change: [item: Visible, next: string[]] }>();
  const canWrite = (item: Visible) => !props.disabled && (props.creating ? item.create : item.edit);
</script>
<style scoped>
  .extra-fields {
    display: grid;
    gap: 12px;
    width: min(320px, 75vw);
    max-height: 45vh;
    overflow: auto;
    padding: 4px;
  }
  label {
    display: grid;
    gap: 4px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  b {
    color: var(--di-danger);
  }
</style>
