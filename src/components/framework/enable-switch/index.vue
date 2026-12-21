<template>
  <a-switch
    :checked="value === ENABLE_STATUS_ENUM.ENABLED.value"
    :checked-children="ENABLE_STATUS_ENUM.ENABLED.desc"
    :un-checked-children="ENABLE_STATUS_ENUM.DISABLED.desc"
    :loading="loading"
    :disabled="disabled || loading"
    @change="onChange"
  />
</template>

<script setup lang="ts">
  import { Modal } from 'ant-design-vue';
  import { ENABLE_STATUS_ENUM } from '/@/constants/common-const';

  const props = withDefaults(
    defineProps<{
      value: number;
      loading?: boolean;
      disabled?: boolean;
      confirmMessage?: string;
      /** 需要填写原因等附加信息时，由业务弹窗接管确认和提交。 */
      confirmChange?: (value: number) => void;
    }>(),
    {
      loading: false,
      disabled: false,
      confirmMessage: '',
    }
  );
  const emit = defineEmits<{ 'update:value': [value: number]; change: [value: number] }>();
  let confirming = false;

  function onChange(checked: boolean) {
    if (props.disabled || props.loading || confirming) return;
    const value = checked ? ENABLE_STATUS_ENUM.ENABLED.value : ENABLE_STATUS_ENUM.DISABLED.value;
    if (props.confirmChange) return props.confirmChange(value);
    confirming = true;
    Modal.confirm({
      title: '操作确认',
      content: props.confirmMessage || `确定${checked ? '启用' : '禁用'}？`,
      okText: '确定',
      cancelText: '取消',
      onOk() {
        confirming = false;
        if (props.disabled || props.loading) return;
        emit('update:value', value);
        emit('change', value);
      },
      onCancel() {
        confirming = false;
      },
    });
  }
</script>
