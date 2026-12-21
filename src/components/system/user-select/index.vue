<!--  * 员工下拉选择框  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-select
    v-model:value="selectValue"
    :style="`width: ${width}`"
    :placeholder="props.placeholder"
    :show-search="true"
    :allow-clear="true"
    :size="size"
    @change="onChange"
  >
    <a-select-option v-for="item in userList" :key="item.id" :value="item.id">
      {{ item.realName }}{{ item.departmentName ? `（${item.departmentName}）` : '' }}
    </a-select-option>
  </a-select>
</template>
<script setup lang="ts">
  import type { SelectProps, SelectValue } from 'ant-design-vue/es/select';
  import { onMounted, ref, watch, type PropType } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';

  interface UserOptionItem {
    id: Id;
    realName: string;
    departmentName?: string;
  }

  const props = defineProps({
    // 后端人员主键以字符串返回，保留已有数字值和数组调用兼容。
    value: [String, Number, Array] as PropType<SelectValue>,
    placeholder: { type: String, default: '请选择' },
    width: { type: String, default: '100%' },
    size: { type: String as PropType<SelectProps['size']>, default: 'middle' },
    roleId: { type: [String, Number], default: null },
    disabledFlag: { type: [Number, Boolean], default: null },
  });

  const emit = defineEmits<{
    'update:value': [value: SelectValue];
    change: [value: SelectValue];
  }>();

  const userList = ref<UserOptionItem[]>([]);

  async function query() {
    try {
      const params: Record<string, unknown> = {};
      if (props.roleId) {
        params.roleId = props.roleId;
      }
      if (props.disabledFlag !== null && props.disabledFlag !== undefined) {
        params.disabledFlag = props.disabledFlag;
      }
      const resp = await userApi.queryAll(params);
      userList.value = resp.data || [];
    } catch (e) {
      errorReporter.captureError(e);
    }
  }

  onMounted(query);

  const selectValue = ref<SelectValue>(props.value);
  watch(
    () => props.value,
    (newValue) => {
      selectValue.value = newValue;
    }
  );

  function onChange(value: SelectValue) {
    emit('update:value', value);
    emit('change', value);
  }
</script>
