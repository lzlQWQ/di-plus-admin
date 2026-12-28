<template>
  <span class="required-controls">
    <span v-if="locked" class="system-rule"><LockOutlined />{{ field === 'code' ? '系统编码' : '系统必填' }}</span>
    <template v-else>
      <a-checkbox
        :checked="required"
        :disabled="hidden"
        :aria-label="label + '必填'"
        :title="hidden ? '请先显示字段' : undefined"
        @change="toggleRequired($event.target.checked)"
        >必填</a-checkbox
      >
      <a-checkbox
        :checked="required && (dynamic ? dynamic.serverValidate !== false : !appearance.clientOnlyFields?.includes(field))"
        :disabled="!required || hidden"
        :aria-label="label + '后端必填'"
        title="关闭后，网页仍要求填写，接口和导入不再额外校验此项"
        @change="toggleServerValidation($event.target.checked)"
        >后端必填</a-checkbox
      >
      <ValueRule v-if="kind && kind !== 'SINGLE'" :label="label" :kind="kind" :rule="dynamic ? dynamic.rule : appearance.valueRules?.[field]"
        :dynamic="!!dynamic" @change="setRule" />
    </template>
  </span>
</template>

<script setup lang="ts">
  import ValueRule from './value-rule.vue';
  import type { FieldRule } from './value-rule';
  import { computed } from 'vue';
  import { LockOutlined } from '@ant-design/icons-vue';
  import type { Appearance, Field } from './page-design';
  import { isRequired, setRequired, setServerValidation } from './required-fields';
  const props = defineProps<{ appearance: Appearance; field: string; label: string; locked?: boolean; dynamic?: Field; ruleKind?: FieldRule['kind'] }>();
  const kind = computed(() => props.dynamic?.kind === 'USER' ? undefined : props.dynamic?.kind === 'USERS' ? 'MULTI' : props.dynamic?.kind ?? props.ruleKind);
  function setRule(rule?: FieldRule) {
    if (props.locked) return;
    if (props.dynamic) return Object.assign(props.dynamic, { rule });
    const valueRules = { ...props.appearance.valueRules };
    if (rule) valueRules[props.field] = rule;
    else delete valueRules[props.field];
    Object.assign(props.appearance, { valueRules });
  }
  const required = computed(() => props.dynamic ? !!props.dynamic.required : isRequired(props.appearance, props.field));
  const hidden = computed(() => props.appearance.formHidden.includes(props.field));
  function toggleRequired(value: boolean) {
    if (props.locked || hidden.value) return;
    if (props.dynamic) Object.assign(props.dynamic, { required: value, serverValidate: true });
    else setRequired(props.appearance, props.field, value);
  }
  function toggleServerValidation(value: boolean) {
    if (props.locked || hidden.value || !required.value) return;
    if (props.dynamic) Object.assign(props.dynamic, { serverValidate: value });
    else setServerValidation(props.appearance, props.field, value);
  }
</script>

<style scoped>
  .required-controls {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .required-controls :deep(.ant-checkbox-wrapper) {
    margin: 0;
    white-space: nowrap;
  }
  .system-rule {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    color: var(--di-secondary);
  }
</style>
